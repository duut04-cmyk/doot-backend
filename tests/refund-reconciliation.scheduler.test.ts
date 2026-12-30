import { describe, expect, it, vi } from "vitest";
import { InMemoryScheduledJobLock } from "../src/modules/operations/scheduled-job.lock.js";
import type { IScheduledJobLock } from "../src/modules/operations/scheduled-job.lock.js";
import {
  RefundReconciliationScheduler,
  resolveRefundReconciliationConfig,
} from "../src/modules/payment/refund-reconciliation.scheduler.js";

function summary(overrides: Partial<Record<string, number>> = {}) {
  return {
    examined: 0,
    succeeded: 0,
    failed: 0,
    stillPending: 0,
    errors: 0,
    ...overrides,
  };
}

function buildScheduler(options?: {
  payments?: { reconcilePendingRefunds: ReturnType<typeof vi.fn> };
  lock?: IScheduledJobLock;
  config?: Record<string, unknown>;
}) {
  const payments = options?.payments ?? {
    reconcilePendingRefunds: vi.fn(async () => summary()),
  };
  const lock = options?.lock ?? new InMemoryScheduledJobLock();
  const scheduler = new RefundReconciliationScheduler(payments as never, lock, {
    enabled: true,
    intervalMs: 1000,
    batchSize: 7,
    retryBaseDelayMs: 1000,
    retryMaxDelayMs: 10_000,
    jobLeaseMs: 5000,
    ...options?.config,
  });
  return { scheduler, payments, lock };
}

describe("RefundReconciliationScheduler", () => {
  it("runs a bounded sweep with configured retry settings and releases the claim", async () => {
    const lock = new InMemoryScheduledJobLock();
    const payments = {
      reconcilePendingRefunds: vi.fn(async () =>
        summary({ examined: 2, succeeded: 1, errors: 1 }),
      ),
    };
    const { scheduler } = buildScheduler({ payments, lock });

    const result = await scheduler.runOnce("manual");

    expect(result).toEqual(summary({ examined: 2, succeeded: 1, errors: 1 }));
    expect(payments.reconcilePendingRefunds).toHaveBeenCalledWith({
      limit: 7,
      retryBaseDelayMs: 1000,
      retryMaxDelayMs: 10_000,
    });
    expect(scheduler.getStatus()).toMatchObject({
      enabled: true,
      running: false,
      lastSummary: summary({ examined: 2, succeeded: 1, errors: 1 }),
    });
    expect(scheduler.getStatus().lastCompletedAt).toBeInstanceOf(Date);
    expect(scheduler.getStatus().lastErrorAt).toBeNull();

    // Claim was released: another scheduler can run next.
    const other = buildScheduler({ payments, lock }).scheduler;
    expect(await other.runOnce("manual")).not.toBeNull();
  });

  it("skips when another instance holds the job claim", async () => {
    const lock = new InMemoryScheduledJobLock();
    const held = await lock.tryAcquire("refund-reconciliation");
    expect(held).not.toBeNull();
    const payments = { reconcilePendingRefunds: vi.fn(async () => summary()) };
    const { scheduler } = buildScheduler({ payments, lock });

    const result = await scheduler.runOnce("manual");

    expect(result).toBeNull();
    expect(payments.reconcilePendingRefunds).not.toHaveBeenCalled();
    await held!();
  });

  it("does not overlap sweeps inside the same instance", async () => {
    let unblock!: () => void;
    const gate = new Promise<void>((resolve) => {
      unblock = resolve;
    });
    const payments = {
      reconcilePendingRefunds: vi.fn(async () => {
        await gate;
        return summary({ examined: 1, stillPending: 1 });
      }),
    };
    const { scheduler } = buildScheduler({ payments });

    const first = scheduler.runOnce("manual");
    const second = await scheduler.runOnce("manual");
    expect(second).toBeNull();

    unblock();
    expect(await first).toEqual(summary({ examined: 1, stillPending: 1 }));
    expect(payments.reconcilePendingRefunds).toHaveBeenCalledTimes(1);
  });

  it("propagates sweep errors, records error state, and releases the claim", async () => {
    const lock = new InMemoryScheduledJobLock();
    const payments = {
      reconcilePendingRefunds: vi
        .fn()
        .mockRejectedValueOnce(new Error("database read failed"))
        .mockResolvedValueOnce(summary({ examined: 1, succeeded: 1 })),
    };
    const { scheduler } = buildScheduler({ payments, lock });

    await expect(scheduler.runOnce("manual")).rejects.toThrow("database read failed");
    expect(scheduler.getStatus().running).toBe(false);
    expect(scheduler.getStatus().lastErrorAt).toBeInstanceOf(Date);

    // Claim was released despite the error.
    expect(await scheduler.runOnce("manual")).toEqual(
      summary({ examined: 1, succeeded: 1 }),
    );
  });

  it("surfaces claim release errors", async () => {
    const lock: IScheduledJobLock = {
      tryAcquire: async () => async () => {
        throw new Error("release failed");
      },
    };
    const { scheduler } = buildScheduler({ lock });

    await expect(scheduler.runOnce("manual")).rejects.toThrow("release failed");
    expect(scheduler.getStatus().running).toBe(false);
  });

  it("starts on interval when enabled and stops cleanly", async () => {
    vi.useFakeTimers();
    try {
      const payments = {
        reconcilePendingRefunds: vi.fn(async () => summary()),
      };
      const { scheduler } = buildScheduler({
        payments,
        config: { intervalMs: 1000 },
      });

      scheduler.start();
      await vi.advanceTimersByTimeAsync(0);
      expect(payments.reconcilePendingRefunds).toHaveBeenCalledTimes(1);

      await vi.advanceTimersByTimeAsync(1000);
      expect(payments.reconcilePendingRefunds).toHaveBeenCalledTimes(2);

      scheduler.stop();
      await vi.advanceTimersByTimeAsync(5000);
      expect(payments.reconcilePendingRefunds).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not start when disabled", async () => {
    const payments = {
      reconcilePendingRefunds: vi.fn(async () => summary()),
    };
    const { scheduler } = buildScheduler({
      payments,
      config: { enabled: false },
    });

    scheduler.start();
    await Promise.resolve();
    expect(payments.reconcilePendingRefunds).not.toHaveBeenCalled();
    scheduler.stop();
  });

  it("resolves configuration and clamps max delay to at least base delay", () => {
    const config = resolveRefundReconciliationConfig({
      enabled: true,
      intervalMs: 5000,
      batchSize: 3,
      retryBaseDelayMs: 2000,
      retryMaxDelayMs: 500,
      jobLeaseMs: 9000,
    });
    expect(config).toEqual({
      enabled: true,
      intervalMs: 5000,
      batchSize: 3,
      retryBaseDelayMs: 2000,
      retryMaxDelayMs: 2000,
      jobLeaseMs: 9000,
    });
  });
});

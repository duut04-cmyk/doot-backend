import { env } from "../../config/env.js";
import { logger } from "../../config/logger.js";
import {
  DEFAULT_SCHEDULED_JOB_LEASE_MS,
  scheduledJobLock,
  type IScheduledJobLock,
} from "../operations/scheduled-job.lock.js";
import { paymentService, type PaymentService } from "./payment.service.js";

export type RefundReconciliationConfig = {
  enabled: boolean;
  intervalMs: number;
  batchSize: number;
  retryBaseDelayMs: number;
  retryMaxDelayMs: number;
  jobLeaseMs: number;
};

export type RefundReconciliationSummary = Awaited<
  ReturnType<PaymentService["reconcilePendingRefunds"]>
>;

export type RefundReconciliationStatus = {
  enabled: boolean;
  running: boolean;
  lastRunAt: Date | null;
  lastCompletedAt: Date | null;
  lastSummary: RefundReconciliationSummary | null;
  lastErrorAt: Date | null;
};

export function resolveRefundReconciliationConfig(
  overrides: Partial<RefundReconciliationConfig> = {},
): RefundReconciliationConfig {
  const retryBaseDelayMs =
    overrides.retryBaseDelayMs ?? env.REFUND_RECONCILIATION_RETRY_BASE_MS;
  const retryMaxDelayMs = Math.max(
    retryBaseDelayMs,
    overrides.retryMaxDelayMs ?? env.REFUND_RECONCILIATION_RETRY_MAX_MS,
  );
  return {
    enabled: overrides.enabled ?? env.REFUND_RECONCILIATION_ENABLED,
    intervalMs: overrides.intervalMs ?? env.REFUND_RECONCILIATION_INTERVAL_MS,
    batchSize: overrides.batchSize ?? env.REFUND_RECONCILIATION_BATCH_SIZE,
    retryBaseDelayMs,
    retryMaxDelayMs,
    jobLeaseMs:
      overrides.jobLeaseMs ??
      env.REFUND_RECONCILIATION_JOB_LEASE_MS ??
      DEFAULT_SCHEDULED_JOB_LEASE_MS,
  };
}

/**
 * Periodically reconciles due PENDING refunds against the payment gateway.
 * - One sweep per job scope across all instances via a DB lease claim.
 * - Bounded batches; per-refund exponential backoff lives in PaymentService.
 * - A failed refund never interrupts others, and ambiguous outcomes never
 *   become FAILED merely because reconciliation errored.
 */
export class RefundReconciliationScheduler {
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private lastRunAt: Date | null = null;
  private lastCompletedAt: Date | null = null;
  private lastSummary: RefundReconciliationSummary | null = null;
  private lastErrorAt: Date | null = null;
  private readonly config: RefundReconciliationConfig;

  constructor(
    private readonly payments: Pick<
      PaymentService,
      "reconcilePendingRefunds"
    > = paymentService,
    private readonly lock: IScheduledJobLock = scheduledJobLock,
    options: Partial<RefundReconciliationConfig> = {},
  ) {
    this.config = resolveRefundReconciliationConfig(options);
  }

  start(): void {
    if (!this.config.enabled) {
      logger.info({}, "refund_reconciliation.scheduler_disabled");
      return;
    }
    if (this.timer) {
      return;
    }

    logger.info(
      {
        intervalMs: this.config.intervalMs,
        batchSize: this.config.batchSize,
        retryBaseDelayMs: this.config.retryBaseDelayMs,
        retryMaxDelayMs: this.config.retryMaxDelayMs,
        jobLeaseMs: this.config.jobLeaseMs,
      },
      "refund_reconciliation.scheduler_started",
    );

    this.timer = setInterval(() => {
      this.trigger("interval");
    }, this.config.intervalMs);
    this.timer.unref();

    this.trigger("startup");
  }

  stop(): void {
    if (!this.timer) {
      return;
    }
    clearInterval(this.timer);
    this.timer = null;
    logger.info({}, "refund_reconciliation.scheduler_stopped");
  }

  getStatus(): RefundReconciliationStatus {
    return {
      enabled: this.config.enabled,
      running: this.running,
      lastRunAt: this.lastRunAt,
      lastCompletedAt: this.lastCompletedAt,
      lastSummary: this.lastSummary,
      lastErrorAt: this.lastErrorAt,
    };
  }

  private trigger(trigger: "startup" | "interval"): void {
    void this.runOnce(trigger).catch((error: unknown) => {
      this.lastErrorAt = new Date();
      logger.error(
        {
          trigger,
          err: error instanceof Error ? error.message : "unknown",
        },
        "refund_reconciliation.sweep_failed",
      );
    });
  }

  async runOnce(
    trigger: "startup" | "interval" | "manual" = "manual",
  ): Promise<RefundReconciliationSummary | null> {
    if (this.running) {
      logger.info({ trigger }, "refund_reconciliation.skipped_in_process");
      return null;
    }
    this.running = true;
    const startedAt = Date.now();
    this.lastRunAt = new Date();

    try {
      const release = await this.lock.tryAcquire(
        "refund-reconciliation",
        this.config.jobLeaseMs,
      );
      if (!release) {
        logger.info({ trigger }, "refund_reconciliation.skipped_locked");
        return null;
      }

      let summary: RefundReconciliationSummary | null = null;
      let sweepError: unknown = null;
      try {
        summary = await this.payments.reconcilePendingRefunds({
          limit: this.config.batchSize,
          retryBaseDelayMs: this.config.retryBaseDelayMs,
          retryMaxDelayMs: this.config.retryMaxDelayMs,
        });
      } catch (error) {
        sweepError = error;
      }

      let releaseError: unknown = null;
      try {
        await release();
      } catch (error) {
        releaseError = error;
        logger.error(
          {
            trigger,
            err: error instanceof Error ? error.message : "unknown",
          },
          "refund_reconciliation.claim_release_failed",
        );
      }

      if (sweepError !== null) {
        throw sweepError;
      }
      if (releaseError !== null) {
        throw releaseError;
      }

      const completedSummary = summary!;
      this.lastSummary = completedSummary;
      this.lastCompletedAt = new Date();
      logger.info(
        {
          trigger,
          durationMs: Date.now() - startedAt,
          batchSize: this.config.batchSize,
          ...completedSummary,
        },
        "refund_reconciliation.scheduler_sweep_completed",
      );
      return completedSummary;
    } catch (error) {
      this.lastErrorAt = new Date();
      throw error;
    } finally {
      this.running = false;
    }
  }
}

export const refundReconciliationScheduler = new RefundReconciliationScheduler();

import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { ErrorCodes } from "../src/core/errors/error-codes.js";
import { WaitlistReadinessService } from "../src/modules/waitlist/waitlist.readiness.js";

const CHECKED_AT = "2026-12-30T06:00:00.000Z";

const fullInternalSnapshot = {
  status: "ready",
  checkedAt: CHECKED_AT,
  launchMode: true,
  http: { live: true },
  database: {
    reachable: true,
    authSchemaReady: true,
    waitlistSchemaReady: true,
  },
  directEmailDelivery: { mode: "direct", provider: "resend" },
  workers: {
    campaign: {
      requestedEnabled: false,
      configured: true,
      enabled: false,
      started: false,
      ready: false,
      healthy: false,
      state: "disabled",
      reason: "disabled",
      lastCycleAt: null,
      lastCycleStatus: "never",
      maxAttempts: 5,
    },
  },
  queues: {
    confirmationEmail: {
      pendingCount: 3,
      failedCount: 1,
      staleSendingCount: 1,
      internalMarker: "worker-secret-internal",
    },
    campaignRecipients: { pendingCount: 0 },
  },
  blockingReasons: ["internal-blocker-marker"],
  warnings: ["internal-warning-marker"],
};

describe("public /ready endpoint disclosure boundary", () => {
  it("returns only a minimal readiness summary for a ready service", async () => {
    const readinessService = {
      getPublicReadiness: async () => ({ status: "ready", checkedAt: CHECKED_AT }),
      getSnapshot: async () => fullInternalSnapshot,
    };
    const app = createApp({
      exposeSwagger: false,
      waitlistReadinessService: readinessService as unknown as WaitlistReadinessService,
    });

    const response = await request(app).get("/ready");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      success: true,
      data: { status: "ready", checkedAt: CHECKED_AT },
    });
    const serialized = JSON.stringify(response.body);
    for (const forbidden of [
      "worker-secret-internal",
      "internal-blocker-marker",
      "internal-warning-marker",
      "blockingReasons",
      "queues",
      "directEmailDelivery",
      "database",
      "workers",
      "pendingCount",
    ]) {
      expect(serialized).not.toContain(forbidden);
    }
  });

  it("returns minimal 503 data without internals when not ready", async () => {
    const readinessService = {
      getPublicReadiness: async () => ({
        status: "not_ready",
        checkedAt: CHECKED_AT,
      }),
      getSnapshot: async () => ({
        ...fullInternalSnapshot,
        status: "not_ready",
      }),
    };
    const app = createApp({
      exposeSwagger: false,
      waitlistReadinessService: readinessService as unknown as WaitlistReadinessService,
    });

    const response = await request(app).get("/ready");

    expect(response.status).toBe(503);
    expect(response.body).toMatchObject({
      success: false,
      error: {
        code: ErrorCodes.SERVICE_UNAVAILABLE,
        message: "Service is not ready.",
      },
      data: { status: "not_ready", checkedAt: CHECKED_AT },
    });
    expect(JSON.stringify(response.body)).not.toContain("worker-secret-internal");
    expect(response.body.data).not.toHaveProperty("queues");
    expect(response.body.data).not.toHaveProperty("database");
  });

  it("fails closed without exposing error details when readiness throws", async () => {
    const readinessService = {
      getPublicReadiness: async () => {
        throw new Error("internal-database-connection-detail");
      },
      getSnapshot: async () => {
        throw new Error("internal-database-connection-detail");
      },
    };
    const app = createApp({
      exposeSwagger: false,
      waitlistReadinessService: readinessService as unknown as WaitlistReadinessService,
    });

    const response = await request(app).get("/ready");

    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe(ErrorCodes.SERVICE_UNAVAILABLE);
    expect(JSON.stringify(response.body)).not.toContain(
      "internal-database-connection-detail",
    );
  });

  it("caches the public summary briefly and returns only status/checkedAt", async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-12-30T06:00:00.000Z"));
      const service = new WaitlistReadinessService(
        {} as never,
        undefined,
        () => new Date("2026-12-30T06:00:00.000Z"),
        false,
      );
      const getSnapshotSpy = vi
        .spyOn(service, "getSnapshot")
        .mockResolvedValue(fullInternalSnapshot as never);

      const first = await service.getPublicReadiness();
      const second = await service.getPublicReadiness();
      expect(first).toEqual({ status: "ready", checkedAt: CHECKED_AT });
      expect(second).toEqual(first);
      expect(getSnapshotSpy).toHaveBeenCalledTimes(1);

      vi.setSystemTime(new Date("2026-12-30T06:00:11.000Z"));
      await service.getPublicReadiness();
      expect(getSnapshotSpy).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

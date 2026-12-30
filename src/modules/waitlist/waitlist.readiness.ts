import { env } from "../../config/env.js";
import {
  waitlistReadinessRepository,
  type IWaitlistReadinessRepository,
  type WaitlistConfirmationQueueSnapshot,
  type WaitlistQueueSnapshot,
} from "./waitlist.readiness.repository.js";
import type { WaitlistWorkerReadiness } from "./waitlist.worker-readiness.js";
import {
  WAITLIST_CONFIRMATION_EMAIL_APPROACHING_DEADLINE_MS,
  WAITLIST_CONFIRMATION_EMAIL_MAX_SAFE_RETRY_AGE_MS,
} from "./waitlist.confirmation-email.policy.js";
import { resolveWaitlistRegistrationCutoffAt } from "./waitlist.time.js";

export type WaitlistReadinessStatus = "ready" | "degraded" | "not_ready";

export type WaitlistReadinessSnapshot = {
  status: WaitlistReadinessStatus;
  checkedAt: string;
  launchMode: boolean;
  http: { live: true };
  database: {
    reachable: boolean;
    authSchemaReady: boolean;
    waitlistSchemaReady: boolean;
  };
  directEmailDelivery: {
    mode: "direct";
    provider: "resend";
  };
  workers: {
    campaign: WaitlistWorkerReadiness;
  };
  queues: {
    confirmationEmail: WaitlistConfirmationQueueSnapshot;
    campaignRecipients: WaitlistQueueSnapshot;
  };
  blockingReasons: string[];
  warnings: string[];
};

export type WaitlistWorkerReadinessSource = {
  getReadiness(): WaitlistWorkerReadiness;
};

const RETIRED_CAMPAIGN_WORKER_READINESS: WaitlistWorkerReadiness = {
  requestedEnabled: false,
  configured: true,
  enabled: false,
  started: false,
  ready: false,
  healthy: false,
  state: "disabled",
  reason: "disabled",
  lastCycleAt: null,
  lastSuccessfulCycleAt: null,
  lastFailedCycleAt: null,
  lastCycleStatus: "never",
  maxAttempts: 5,
};

export type PublicWaitlistReadinessSnapshot = {
  status: WaitlistReadinessStatus;
  checkedAt: string;
};

const PUBLIC_READINESS_CACHE_MS = 10_000;

export class WaitlistReadinessService {
  private publicReadinessCache: {
    expiresAtMs: number;
    value: PublicWaitlistReadinessSnapshot;
  } | null = null;

  constructor(
    private readonly repository: IWaitlistReadinessRepository = waitlistReadinessRepository,
    private readonly campaignWorker?: WaitlistWorkerReadinessSource,
    private readonly now: () => Date = () => new Date(),
    private readonly launchMode: boolean = Boolean(env.WAITLIST_LAUNCH_ENABLED),
    private readonly confirmationLeaseMs: number = 300_000,
    private readonly campaignLeaseMs: number = 300_000,
  ) {}

  /**
   * Minimal unauthenticated readiness summary for load balancers/probes.
   * Detailed schema, queue, provider, and worker diagnostics are exposed only
   * through the authenticated admin readiness endpoint.
   */
  async getPublicReadiness(): Promise<PublicWaitlistReadinessSnapshot> {
    const nowMs = Date.now();
    if (this.publicReadinessCache && nowMs < this.publicReadinessCache.expiresAtMs) {
      return this.publicReadinessCache.value;
    }
    const snapshot = await this.getSnapshot();
    const value: PublicWaitlistReadinessSnapshot = {
      status: snapshot.status,
      checkedAt: snapshot.checkedAt,
    };
    this.publicReadinessCache = {
      expiresAtMs: nowMs + PUBLIC_READINESS_CACHE_MS,
      value,
    };
    return value;
  }

  async getSnapshot(): Promise<WaitlistReadinessSnapshot> {
    const now = this.now();
    const workers = {
      campaign:
        this.campaignWorker?.getReadiness() ?? RETIRED_CAMPAIGN_WORKER_READINESS,
    };
    const database = await this.repository.getDatabaseSnapshot({
      now,
      confirmationStaleBefore: new Date(now.getTime() - this.confirmationLeaseMs),
      campaignStaleBefore: new Date(now.getTime() - this.campaignLeaseMs),
      confirmationMaxSafeSubmissionAt: new Date(
        now.getTime() - WAITLIST_CONFIRMATION_EMAIL_MAX_SAFE_RETRY_AGE_MS,
      ),
      confirmationApproachingDeadlineAt: new Date(
        now.getTime() -
          (WAITLIST_CONFIRMATION_EMAIL_MAX_SAFE_RETRY_AGE_MS -
            WAITLIST_CONFIRMATION_EMAIL_APPROACHING_DEADLINE_MS),
      ),
      confirmationCutoffAt: resolveWaitlistRegistrationCutoffAt(),
      confirmationWorkerReady: true,
    });

    const blockingReasons: string[] = [];
    const warnings: string[] = [];
    if (!database.reachable) {
      blockingReasons.push("database_unreachable");
    } else {
      if (!database.authSchemaReady) blockingReasons.push("auth_schema_not_ready");
      if (!database.waitlistSchemaReady) {
        blockingReasons.push("waitlist_schema_not_ready");
        for (const blocker of database.waitlistSchemaBlockers ?? []) {
          if (!blockingReasons.includes(blocker)) {
            blockingReasons.push(blocker);
          }
        }
      }
    }

    const databaseReady =
      database.reachable && database.authSchemaReady && database.waitlistSchemaReady;

    const status: WaitlistReadinessStatus = databaseReady ? "ready" : "not_ready";

    return {
      status,
      checkedAt: now.toISOString(),
      launchMode: this.launchMode,
      http: { live: true },
      directEmailDelivery: {
        mode: "direct",
        provider: "resend",
      },
      database: {
        reachable: database.reachable,
        authSchemaReady: database.authSchemaReady,
        waitlistSchemaReady: database.waitlistSchemaReady,
      },
      workers,
      queues: {
        confirmationEmail: database.confirmationEmail,
        campaignRecipients: database.campaignRecipients,
      },
      blockingReasons,
      warnings,
    };
  }
}

export const waitlistReadinessService = new WaitlistReadinessService();

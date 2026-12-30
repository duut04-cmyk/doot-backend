import type { Prisma } from "@prisma/client";
import { getPrismaClient } from "../../config/database.js";
import {
  findMissingAuthSchemaTables,
  type AuthSchemaQueryClient,
} from "../../config/development-database-guard.js";
import {
  WAITLIST_CONFIRMATION_EMAIL_AMBIGUOUS_ERROR_CODES,
  WAITLIST_CONFIRMATION_EMAIL_STALE_PRE_SUBMISSION_CODE,
} from "./waitlist.confirmation-email.failures.js";
import {
  WAITLIST_PHASE20B_SCHEMA_BLOCKERS,
  inspectWaitlistPhase20BSchema,
  type WaitlistSchemaBlocker,
  type WaitlistSchemaQueryClient,
} from "./waitlist.schema-readiness.js";

export type WaitlistQueueSnapshot = {
  pendingCount: number;
  oldestPendingAt: string | null;
  oldestPendingAgeSeconds: number | null;
  failedCount: number;
  staleSendingCount: number;
};

export type WaitlistConfirmationQueueSnapshot = WaitlistQueueSnapshot & {
  retryingCount: number;
  reconciliationRequiredCount: number;
  approachingIdempotencyDeadlineCount: number;
  expiredIdempotencyWindowCount: number;
  eligibleCount: number;
  ineligibleOrExpiredCount: number;
  scheduledNotDueCount: number;
  blockedByRolloutCount: number;
  blockedByWorkerCount: number;
  claimableCount: number;
  providerAcceptedCount: number;
  deliveredCount: number;
  deliveryDelayedCount: number;
  deliveryProblemCount: number;
  unmatchedDeliveryEventCount: number;
};

export type WaitlistReadinessRolloutContext = {
  active: boolean;
  allowlistIds: readonly string[];
  autoNewRegistrationsEnabled?: boolean;
  startsAt?: Date | null;
  endsAt?: Date | null;
  maxJobAgeMs?: number | null;
  maxJobs?: number | null;
  rolloutKey?: string | null;
};

export type WaitlistReadinessDatabaseSnapshot = {
  reachable: boolean;
  authSchemaReady: boolean;
  waitlistSchemaReady: boolean;
  waitlistSchemaBlockers: WaitlistSchemaBlocker[];
  confirmationEmail: WaitlistConfirmationQueueSnapshot;
  campaignRecipients: WaitlistQueueSnapshot;
};

export interface IWaitlistReadinessRepository {
  getDatabaseSnapshot(input: {
    now: Date;
    confirmationStaleBefore: Date;
    campaignStaleBefore: Date;
    confirmationMaxSafeSubmissionAt?: Date;
    confirmationApproachingDeadlineAt?: Date;
    confirmationCutoffAt?: Date;
    rollout?: WaitlistReadinessRolloutContext;
    confirmationWorkerReady?: boolean;
  }): Promise<WaitlistReadinessDatabaseSnapshot>;
}

function emptyQueueSnapshot(): WaitlistQueueSnapshot {
  return {
    pendingCount: 0,
    oldestPendingAt: null,
    oldestPendingAgeSeconds: null,
    failedCount: 0,
    staleSendingCount: 0,
  };
}

function emptyConfirmationQueueSnapshot(): WaitlistConfirmationQueueSnapshot {
  return {
    ...emptyQueueSnapshot(),
    retryingCount: 0,
    reconciliationRequiredCount: 0,
    approachingIdempotencyDeadlineCount: 0,
    expiredIdempotencyWindowCount: 0,
    eligibleCount: 0,
    ineligibleOrExpiredCount: 0,
    scheduledNotDueCount: 0,
    blockedByRolloutCount: 0,
    blockedByWorkerCount: 0,
    claimableCount: 0,
    providerAcceptedCount: 0,
    deliveredCount: 0,
    deliveryDelayedCount: 0,
    deliveryProblemCount: 0,
    unmatchedDeliveryEventCount: 0,
  };
}

function ageSeconds(now: Date, instant: Date | null): number | null {
  if (!instant) return null;
  return Math.max(0, Math.floor((now.getTime() - instant.getTime()) / 1000));
}

export class PrismaWaitlistReadinessRepository implements IWaitlistReadinessRepository {
  async getDatabaseSnapshot(input: {
    now: Date;
    confirmationStaleBefore: Date;
    campaignStaleBefore: Date;
    confirmationMaxSafeSubmissionAt?: Date;
    confirmationApproachingDeadlineAt?: Date;
    confirmationCutoffAt?: Date;
    rollout?: WaitlistReadinessRolloutContext;
    confirmationWorkerReady?: boolean;
  }): Promise<WaitlistReadinessDatabaseSnapshot> {
    let prisma: ReturnType<typeof getPrismaClient>;
    try {
      prisma = getPrismaClient();
      await prisma.$queryRaw`SELECT 1`;
    } catch {
      return {
        reachable: false,
        authSchemaReady: false,
        waitlistSchemaReady: false,
        waitlistSchemaBlockers: [],
        confirmationEmail: emptyConfirmationQueueSnapshot(),
        campaignRecipients: emptyQueueSnapshot(),
      };
    }

    const [authSchemaReady, waitlistSchema] = await Promise.all([
      findMissingAuthSchemaTables(prisma as unknown as AuthSchemaQueryClient)
        .then((missingAuthTables) => missingAuthTables.length === 0)
        .catch(() => false),
      inspectWaitlistPhase20BSchema(
        prisma as unknown as WaitlistSchemaQueryClient,
      ).catch(() => ({
        ready: false,
        blockers: [WAITLIST_PHASE20B_SCHEMA_BLOCKERS.schemaCheckFailed],
      })),
    ]);
    const waitlistSchemaBlockers = [...waitlistSchema.blockers];

    try {
      const maxSafeSubmissionAt = input.confirmationMaxSafeSubmissionAt ?? new Date(0);
      const approachingDeadlineAt =
        input.confirmationApproachingDeadlineAt ?? new Date(0);
      const cutoffAt = input.confirmationCutoffAt ?? new Date(0);
      const eligiblePendingWhere: Prisma.WaitlistRegistrationWhereInput = {
        confirmationEmailStatus: "PENDING",
        status: "REGISTERED",
        eligibilityStatus: "ELIGIBLE",
        registeredAt: { lte: cutoffAt },
        AND: [
          {
            OR: [
              { confirmationEmailFirstSubmittedAt: null },
              { confirmationEmailFirstSubmittedAt: { gt: maxSafeSubmissionAt } },
            ],
          },
          {
            OR: [
              {
                AND: [
                  { confirmationEmailFirstSubmittedAt: { not: null } },
                  { confirmationEmailPayloadFingerprint: { not: null } },
                ],
              },
              {
                AND: [
                  { confirmationEmailAttempts: 0 },
                  { confirmationEmailFirstSubmittedAt: null },
                  { confirmationEmailPayloadFingerprint: null },
                ],
              },
              {
                AND: [
                  {
                    confirmationEmailErrorCode:
                      WAITLIST_CONFIRMATION_EMAIL_STALE_PRE_SUBMISSION_CODE,
                  },
                  { confirmationEmailFirstSubmittedAt: null },
                  { confirmationEmailPayloadFingerprint: null },
                ],
              },
            ],
          },
        ],
      };
      const dueEligiblePendingWhere: Prisma.WaitlistRegistrationWhereInput = {
        AND: [
          eligiblePendingWhere,
          {
            OR: [
              { confirmationEmailNextAttemptAt: null },
              { confirmationEmailNextAttemptAt: { lte: input.now } },
            ],
          },
        ],
      };

      const [
        confirmationPendingCount,
        confirmationOldest,
        confirmationFailedCount,
        confirmationStaleCount,
        confirmationRetryingCount,
        confirmationReconciliationCount,
        confirmationApproachingCount,
        confirmationExpiredCount,
        confirmationAcceptedCount,
        confirmationDeliveredCount,
        confirmationDelayedCount,
        confirmationProblemCount,
        confirmationUnmatchedDeliveryEventCount,
        campaignPendingCount,
        campaignOldest,
        campaignFailedCount,
        campaignStaleCount,
        confirmationEligibleCount,
        confirmationDueEligibleCount,
      ] = await Promise.all([
        prisma.waitlistRegistration.count({
          where: { confirmationEmailStatus: "PENDING" },
        }),
        prisma.waitlistRegistration.findFirst({
          where: { confirmationEmailStatus: "PENDING" },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          select: { createdAt: true },
        }),
        prisma.waitlistRegistration.count({
          where: { confirmationEmailStatus: "FAILED" },
        }),
        prisma.waitlistRegistration.count({
          where: {
            confirmationEmailStatus: "SENDING",
            OR: [
              { confirmationEmailLastAttemptAt: null },
              {
                confirmationEmailLastAttemptAt: {
                  lte: input.confirmationStaleBefore,
                },
              },
            ],
          },
        }),
        prisma.waitlistRegistration.count({
          where: {
            confirmationEmailStatus: "PENDING",
            OR: [
              { confirmationEmailAttempts: { gt: 0 } },
              { confirmationEmailErrorCode: { not: null } },
            ],
          },
        }),
        prisma.waitlistRegistration.count({
          where: {
            confirmationEmailStatus: "FAILED",
            confirmationEmailErrorCode: {
              in: [...WAITLIST_CONFIRMATION_EMAIL_AMBIGUOUS_ERROR_CODES],
            },
          },
        }),
        prisma.waitlistRegistration.count({
          where: {
            confirmationEmailStatus: "PENDING",
            confirmationEmailFirstSubmittedAt: {
              gt: maxSafeSubmissionAt,
              lte: approachingDeadlineAt,
            },
          },
        }),
        prisma.waitlistRegistration.count({
          where: {
            confirmationEmailFirstSubmittedAt: { lte: maxSafeSubmissionAt },
            confirmationEmailStatus: { in: ["PENDING", "FAILED", "SENDING"] },
          },
        }),
        prisma.waitlistRegistration.count({
          where: { confirmationEmailStatus: "SENT" },
        }),
        prisma.waitlistRegistration.count({
          where: { confirmationEmailDeliveryStatus: "DELIVERED" },
        }),
        prisma.waitlistRegistration.count({
          where: { confirmationEmailDeliveryStatus: "DELIVERY_DELAYED" },
        }),
        prisma.waitlistRegistration.count({
          where: {
            confirmationEmailDeliveryStatus: {
              in: ["BOUNCED", "COMPLAINED", "SUPPRESSED", "FAILED"],
            },
          },
        }),
        prisma.waitlistConfirmationDeliveryEvent.count({
          where: {
            registrationId: null,
            providerEmailId: { not: null },
          },
        }),
        prisma.launchCampaignRecipient.count({
          where: { status: "PENDING" },
        }),
        prisma.launchCampaignRecipient.findFirst({
          where: { status: "PENDING" },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          select: { createdAt: true },
        }),
        prisma.launchCampaignRecipient.count({
          where: { status: "FAILED" },
        }),
        prisma.launchCampaignRecipient.count({
          where: {
            status: "SENDING",
            OR: [
              { lockedUntil: { lte: input.now } },
              { lockedUntil: null, lastAttemptAt: { lte: input.campaignStaleBefore } },
              { lockedUntil: null, lastAttemptAt: null },
            ],
          },
        }),
        prisma.waitlistRegistration.count({ where: eligiblePendingWhere }),
        prisma.waitlistRegistration.count({ where: dueEligiblePendingWhere }),
      ]);

      const confirmationOldestAt = confirmationOldest?.createdAt ?? null;
      const campaignOldestAt = campaignOldest?.createdAt ?? null;
      const confirmationBlockedByRolloutCount = 0;
      const confirmationBlockedByWorkerCount = 0;
      const confirmationClaimableCount = confirmationDueEligibleCount;
      return {
        reachable: true,
        authSchemaReady,
        waitlistSchemaReady: waitlistSchema.ready,
        waitlistSchemaBlockers,
        confirmationEmail: {
          pendingCount: confirmationPendingCount,
          oldestPendingAt: confirmationOldestAt?.toISOString() ?? null,
          oldestPendingAgeSeconds: ageSeconds(input.now, confirmationOldestAt),
          failedCount: confirmationFailedCount,
          staleSendingCount: confirmationStaleCount,
          retryingCount: confirmationRetryingCount,
          reconciliationRequiredCount: confirmationReconciliationCount,
          approachingIdempotencyDeadlineCount: confirmationApproachingCount,
          expiredIdempotencyWindowCount: confirmationExpiredCount,
          eligibleCount: confirmationEligibleCount,
          ineligibleOrExpiredCount: Math.max(
            0,
            confirmationPendingCount - confirmationEligibleCount,
          ),
          scheduledNotDueCount: Math.max(
            0,
            confirmationEligibleCount - confirmationDueEligibleCount,
          ),
          blockedByRolloutCount: confirmationBlockedByRolloutCount,
          blockedByWorkerCount: confirmationBlockedByWorkerCount,
          claimableCount: confirmationClaimableCount,
          providerAcceptedCount: confirmationAcceptedCount,
          deliveredCount: confirmationDeliveredCount,
          deliveryDelayedCount: confirmationDelayedCount,
          deliveryProblemCount: confirmationProblemCount,
          unmatchedDeliveryEventCount: confirmationUnmatchedDeliveryEventCount,
        },
        campaignRecipients: {
          pendingCount: campaignPendingCount,
          oldestPendingAt: campaignOldestAt?.toISOString() ?? null,
          oldestPendingAgeSeconds: ageSeconds(input.now, campaignOldestAt),
          failedCount: campaignFailedCount,
          staleSendingCount: campaignStaleCount,
        },
      };
    } catch {
      return {
        reachable: true,
        authSchemaReady,
        waitlistSchemaReady: false,
        waitlistSchemaBlockers:
          waitlistSchemaBlockers.length > 0
            ? waitlistSchemaBlockers
            : [WAITLIST_PHASE20B_SCHEMA_BLOCKERS.schemaCheckFailed],
        confirmationEmail: emptyConfirmationQueueSnapshot(),
        campaignRecipients: emptyQueueSnapshot(),
      };
    }
  }
}

export const waitlistReadinessRepository = new PrismaWaitlistReadinessRepository();

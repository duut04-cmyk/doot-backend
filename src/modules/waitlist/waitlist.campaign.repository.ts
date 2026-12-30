import { randomBytes } from "node:crypto";
import {
  Prisma,
  type LaunchCampaign,
  type LaunchCampaignRecipient,
} from "@prisma/client";
import { getPrismaClient } from "../../config/database.js";
import { WAITLIST_CAMPAIGN_ANNOUNCEMENT } from "./waitlist.constants.js";
import { buildWaitlistCampaignAudienceWhere } from "./waitlist.policy.js";
import { resolveWaitlistLaunchAt } from "./waitlist.time.js";

export const CAMPAIGN_RECIPIENT_STALE_CLAIM_ERROR_CODE =
  "CAMPAIGN_RECIPIENT_STALE_CLAIM";
export const CAMPAIGN_RECIPIENT_STALE_CLAIM_ERROR_MESSAGE =
  "Campaign recipient delivery claim expired.";

/** Generates an unpredictable 256-bit claim capability token per claim attempt. */
export function generateWaitlistCampaignClaimToken(): string {
  return randomBytes(32).toString("hex");
}

export type CampaignRecipientCounts = {
  recipientCount: number;
  pendingCount: number;
  sendingCount: number;
  sentCount: number;
  failedCount: number;
};

export type WaitlistCampaignListRecord = {
  campaign: LaunchCampaign;
  counts: CampaignRecipientCounts;
};

const recipientAdminSelect = {
  id: true,
  campaignId: true,
  waitlistRegistrationId: true,
  email: true,
  status: true,
  attempts: true,
  nextAttemptAt: true,
  lastAttemptAt: true,
  sentAt: true,
  failureCode: true,
  failureMessage: true,
  createdAt: true,
  updatedAt: true,
} as const;

export type WaitlistCampaignRecipientAdminRecord =
  Prisma.LaunchCampaignRecipientGetPayload<{
    select: typeof recipientAdminSelect;
  }>;

export type CampaignRecipientClaim = {
  id: string;
  campaignId: string;
  email: string;
  campaignName: string;
  campaignSubject: string;
  campaignBody: string;
  promotionStartsAt: Date;
  promotionEndsAt: Date;
  attemptNumber: number;
  claimToken: string;
};

export type CreateLaunchCampaignInput = {
  campaignKey: string;
  name: string;
  subject: string;
  body: string;
  createdByUserId: string;
  createdAt: Date;
};

export type CreateLaunchCampaignResult =
  | { outcome: "CREATED"; campaign: LaunchCampaign }
  | { outcome: "DUPLICATE_KEY"; campaign: LaunchCampaign | null };

export type StartLaunchCampaignResult =
  | {
      outcome: "STARTED";
      campaign: LaunchCampaign;
      recipientCount: number;
      createdCount: number;
    }
  | {
      outcome: "ALREADY_STARTED";
      campaign: LaunchCampaign;
      recipientCount: number;
    }
  | { outcome: "BEFORE_LAUNCH" }
  | { outcome: "NOT_FOUND" };

export type RetryFailedCampaignResult =
  | {
      outcome: "RETRIED" | "NO_FAILED";
      campaign: LaunchCampaign;
      requeuedCount: number;
      recipientCount: number;
    }
  | { outcome: "NOT_FOUND" };

export interface IWaitlistCampaignRepository {
  createCampaign(input: CreateLaunchCampaignInput): Promise<CreateLaunchCampaignResult>;
  findCampaignById(id: string): Promise<LaunchCampaign | null>;
  findCampaignByKey(campaignKey: string): Promise<LaunchCampaign | null>;
  listCampaigns(
    page: number,
    limit: number,
  ): Promise<{ items: WaitlistCampaignListRecord[]; total: number }>;
  getCampaignCounts(campaignId: string): Promise<CampaignRecipientCounts>;
  listCampaignRecipients(
    campaignId: string,
    page: number,
    limit: number,
  ): Promise<{ items: WaitlistCampaignRecipientAdminRecord[]; total: number }>;
  startCampaign(input: {
    campaignId: string;
    now: Date;
  }): Promise<StartLaunchCampaignResult>;
  retryFailedCampaignRecipients(input: {
    campaignId: string;
    now: Date;
  }): Promise<RetryFailedCampaignResult>;
  recoverStaleCampaignRecipients(input: {
    now: Date;
    staleBefore: Date;
    maxAttempts: number;
  }): Promise<{ requeued: number; failed: number }>;
  claimDueCampaignRecipients(input: {
    now: Date;
    leaseMs: number;
    limit: number;
  }): Promise<CampaignRecipientClaim[]>;
  markCampaignRecipientSent(input: {
    id: string;
    claimToken: string;
    sentAt: Date;
    providerMessageId: string | null;
  }): Promise<boolean>;
  markCampaignRecipientRetry(input: {
    id: string;
    claimToken: string;
    nextAttemptAt: Date;
    failureCode: string;
    failureMessage: string;
  }): Promise<boolean>;
  markCampaignRecipientFailed(input: {
    id: string;
    claimToken: string;
    failureCode: string;
    failureMessage: string;
  }): Promise<boolean>;
  reconcileCampaignStatuses(input: { now: Date }): Promise<{
    completed: number;
    completedWithFailures: number;
    running: number;
  }>;
}

function isUniqueConstraintError(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    return true;
  }
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code: unknown }).code === "P2002"
  );
}

export function emptyCampaignRecipientCounts(): CampaignRecipientCounts {
  return {
    recipientCount: 0,
    pendingCount: 0,
    sendingCount: 0,
    sentCount: 0,
    failedCount: 0,
  };
}

export function addCampaignRecipientStatusCount(
  counts: CampaignRecipientCounts,
  status: LaunchCampaignRecipient["status"],
  count: number,
): void {
  counts.recipientCount += count;
  switch (status) {
    case "PENDING":
      counts.pendingCount += count;
      break;
    case "SENDING":
      counts.sendingCount += count;
      break;
    case "SENT":
      counts.sentCount += count;
      break;
    case "FAILED":
      counts.failedCount += count;
      break;
  }
}

function countRowsByStatus(
  rows: Array<{
    campaignId: string;
    status: LaunchCampaignRecipient["status"];
    count: number;
  }>,
): Map<string, CampaignRecipientCounts> {
  const countsByCampaign = new Map<string, CampaignRecipientCounts>();
  for (const row of rows) {
    let counts = countsByCampaign.get(row.campaignId);
    if (!counts) {
      counts = emptyCampaignRecipientCounts();
      countsByCampaign.set(row.campaignId, counts);
    }
    addCampaignRecipientStatusCount(counts, row.status, row.count);
  }
  return countsByCampaign;
}

function campaignRecipientStaleWhere(input: {
  now: Date;
  staleBefore: Date;
  attempts?: { gte?: number; lt?: number };
}): Prisma.LaunchCampaignRecipientWhereInput {
  return {
    status: "SENDING",
    OR: [
      { lockedUntil: { lte: input.now } },
      { lockedUntil: null, lastAttemptAt: { lte: input.staleBefore } },
      { lockedUntil: null, lastAttemptAt: null },
    ],
    ...(input.attempts ? { attempts: input.attempts } : {}),
  };
}

function campaignRecipientClaimOwnershipWhere(
  id: string,
  claimToken: string,
): Prisma.LaunchCampaignRecipientWhereInput {
  return {
    id,
    status: "SENDING",
    claimToken,
  };
}

export class PrismaWaitlistCampaignRepository implements IWaitlistCampaignRepository {
  async createCampaign(
    input: CreateLaunchCampaignInput,
  ): Promise<CreateLaunchCampaignResult> {
    try {
      const campaign = await getPrismaClient().launchCampaign.create({
        data: {
          campaignKey: input.campaignKey,
          name: input.name,
          subject: input.subject,
          body: input.body,
          announcement: WAITLIST_CAMPAIGN_ANNOUNCEMENT,
          status: "QUEUED",
          createdByUserId: input.createdByUserId,
          createdAt: input.createdAt,
        },
      });
      return { outcome: "CREATED", campaign };
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        const existing = await getPrismaClient().launchCampaign.findUnique({
          where: { campaignKey: input.campaignKey },
        });
        return { outcome: "DUPLICATE_KEY", campaign: existing };
      }
      throw error;
    }
  }

  async findCampaignById(id: string): Promise<LaunchCampaign | null> {
    return getPrismaClient().launchCampaign.findUnique({ where: { id } });
  }

  async findCampaignByKey(campaignKey: string): Promise<LaunchCampaign | null> {
    return getPrismaClient().launchCampaign.findUnique({
      where: { campaignKey },
    });
  }

  async listCampaigns(
    page: number,
    limit: number,
  ): Promise<{ items: WaitlistCampaignListRecord[]; total: number }> {
    const prisma = getPrismaClient();
    const [total, campaigns] = await Promise.all([
      prisma.launchCampaign.count(),
      prisma.launchCampaign.findMany({
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    const ids = campaigns.map((campaign) => campaign.id);
    const grouped =
      ids.length > 0
        ? await prisma.launchCampaignRecipient.groupBy({
            by: ["campaignId", "status"],
            where: { campaignId: { in: ids } },
            _count: { _all: true },
          })
        : [];
    const countsByCampaign = countRowsByStatus(
      grouped.map((row) => ({
        campaignId: row.campaignId,
        status: row.status,
        count: row._count._all,
      })),
    );

    return {
      items: campaigns.map((campaign) => ({
        campaign,
        counts: countsByCampaign.get(campaign.id) ?? emptyCampaignRecipientCounts(),
      })),
      total,
    };
  }

  async getCampaignCounts(campaignId: string): Promise<CampaignRecipientCounts> {
    const grouped = await getPrismaClient().launchCampaignRecipient.groupBy({
      by: ["status"],
      where: { campaignId },
      _count: { _all: true },
    });
    const counts = emptyCampaignRecipientCounts();
    for (const row of grouped) {
      addCampaignRecipientStatusCount(counts, row.status, row._count._all);
    }
    return counts;
  }

  async listCampaignRecipients(
    campaignId: string,
    page: number,
    limit: number,
  ): Promise<{ items: WaitlistCampaignRecipientAdminRecord[]; total: number }> {
    const prisma = getPrismaClient();
    const where = { campaignId };
    const [total, items] = await Promise.all([
      prisma.launchCampaignRecipient.count({ where }),
      prisma.launchCampaignRecipient.findMany({
        where,
        select: recipientAdminSelect,
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);
    return { items, total };
  }

  async startCampaign(input: {
    campaignId: string;
    now: Date;
  }): Promise<StartLaunchCampaignResult> {
    const prisma = getPrismaClient();
    return prisma.$transaction(
      async (tx) => {
        const existing = await tx.launchCampaign.findUnique({
          where: { id: input.campaignId },
        });
        if (!existing) {
          return { outcome: "NOT_FOUND" as const };
        }

        if (input.now.getTime() < resolveWaitlistLaunchAt().getTime()) {
          return { outcome: "BEFORE_LAUNCH" as const };
        }

        const claimed = await tx.launchCampaign.updateMany({
          where: {
            id: input.campaignId,
            status: "QUEUED",
            startedAt: null,
          },
          data: {
            status: "RUNNING",
            startedAt: input.now,
            completedAt: null,
          },
        });

        if (claimed.count === 0) {
          const current = await tx.launchCampaign.findUniqueOrThrow({
            where: { id: input.campaignId },
          });
          const recipientCount = await tx.launchCampaignRecipient.count({
            where: { campaignId: input.campaignId },
          });
          return {
            outcome: "ALREADY_STARTED" as const,
            campaign: current,
            recipientCount,
          };
        }

        const audience = await tx.waitlistRegistration.findMany({
          where: buildWaitlistCampaignAudienceWhere(),
          select: { id: true, email: true },
          orderBy: { id: "asc" },
        });

        let createdCount = 0;
        if (audience.length > 0) {
          const created = await tx.launchCampaignRecipient.createMany({
            data: audience.map((registration) => ({
              campaignId: input.campaignId,
              waitlistRegistrationId: registration.id,
              email: registration.email,
              status: "PENDING",
              attempts: 0,
              nextAttemptAt: input.now,
            })),
            skipDuplicates: true,
          });
          createdCount = created.count;
        }

        const recipientCount = await tx.launchCampaignRecipient.count({
          where: { campaignId: input.campaignId },
        });
        let campaign = await tx.launchCampaign.findUniqueOrThrow({
          where: { id: input.campaignId },
        });
        if (recipientCount === 0) {
          campaign = await tx.launchCampaign.update({
            where: { id: input.campaignId },
            data: { status: "COMPLETED", completedAt: input.now },
          });
        }

        return {
          outcome: "STARTED" as const,
          campaign,
          recipientCount,
          createdCount,
        };
      },
      { maxWait: 10_000, timeout: 30_000 },
    );
  }

  async retryFailedCampaignRecipients(input: {
    campaignId: string;
    now: Date;
  }): Promise<RetryFailedCampaignResult> {
    const prisma = getPrismaClient();
    return prisma.$transaction(
      async (tx) => {
        const existing = await tx.launchCampaign.findUnique({
          where: { id: input.campaignId },
        });
        if (!existing) {
          return { outcome: "NOT_FOUND" as const };
        }

        const updated = await tx.launchCampaignRecipient.updateMany({
          where: {
            campaignId: input.campaignId,
            status: "FAILED",
          },
          data: {
            status: "PENDING",
            attempts: 0,
            nextAttemptAt: input.now,
            claimToken: null,
            lockedUntil: null,
            providerMessageId: null,
            // Preserve lastAttemptAt, failureCode, and failureMessage as the
            // last-attempt audit trail until the next attempt completes.
          },
        });

        let campaign = await tx.launchCampaign.findUniqueOrThrow({
          where: { id: input.campaignId },
        });
        if (updated.count > 0) {
          campaign = await tx.launchCampaign.update({
            where: { id: input.campaignId },
            data: { status: "RUNNING", completedAt: null },
          });
        }
        const recipientCount = await tx.launchCampaignRecipient.count({
          where: { campaignId: input.campaignId },
        });
        return {
          outcome: updated.count > 0 ? ("RETRIED" as const) : ("NO_FAILED" as const),
          campaign,
          requeuedCount: updated.count,
          recipientCount,
        };
      },
      { maxWait: 10_000, timeout: 30_000 },
    );
  }

  async recoverStaleCampaignRecipients(input: {
    now: Date;
    staleBefore: Date;
    maxAttempts: number;
  }): Promise<{ requeued: number; failed: number }> {
    const prisma = getPrismaClient();
    const failed = await prisma.launchCampaignRecipient.updateMany({
      where: campaignRecipientStaleWhere({
        now: input.now,
        staleBefore: input.staleBefore,
        attempts: { gte: input.maxAttempts },
      }),
      data: {
        status: "FAILED",
        nextAttemptAt: null,
        claimToken: null,
        lockedUntil: null,
        providerMessageId: null,
        failureCode: CAMPAIGN_RECIPIENT_STALE_CLAIM_ERROR_CODE,
        failureMessage: CAMPAIGN_RECIPIENT_STALE_CLAIM_ERROR_MESSAGE,
      },
    });
    const requeued = await prisma.launchCampaignRecipient.updateMany({
      where: campaignRecipientStaleWhere({
        now: input.now,
        staleBefore: input.staleBefore,
        attempts: { lt: input.maxAttempts },
      }),
      data: {
        status: "PENDING",
        nextAttemptAt: input.now,
        claimToken: null,
        lockedUntil: null,
        providerMessageId: null,
        failureCode: CAMPAIGN_RECIPIENT_STALE_CLAIM_ERROR_CODE,
        failureMessage: CAMPAIGN_RECIPIENT_STALE_CLAIM_ERROR_MESSAGE,
      },
    });
    return { requeued: requeued.count, failed: failed.count };
  }

  async claimDueCampaignRecipients(input: {
    now: Date;
    leaseMs: number;
    limit: number;
  }): Promise<CampaignRecipientClaim[]> {
    const prisma = getPrismaClient();
    const dueRows = await prisma.launchCampaignRecipient.findMany({
      where: {
        status: "PENDING",
        OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: input.now } }],
        campaign: { status: "RUNNING" },
      },
      orderBy: [{ nextAttemptAt: "asc" }, { createdAt: "asc" }, { id: "asc" }],
      take: input.limit,
      select: {
        id: true,
        campaignId: true,
        email: true,
        attempts: true,
        campaign: {
          select: {
            name: true,
            subject: true,
            body: true,
          },
        },
        registration: {
          select: {
            promotionStartsAt: true,
            promotionEndsAt: true,
          },
        },
      },
    });

    const claims: CampaignRecipientClaim[] = [];
    for (const row of dueRows) {
      const attemptNumber = row.attempts + 1;
      const claimToken = generateWaitlistCampaignClaimToken();
      const lockedUntil = new Date(input.now.getTime() + input.leaseMs);
      const updated = await prisma.launchCampaignRecipient.updateMany({
        where: {
          id: row.id,
          status: "PENDING",
          OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: input.now } }],
          campaign: { status: "RUNNING" },
        },
        data: {
          status: "SENDING",
          attempts: { increment: 1 },
          lastAttemptAt: input.now,
          nextAttemptAt: null,
          claimToken,
          lockedUntil,
        },
      });
      if (updated.count === 1) {
        claims.push({
          id: row.id,
          campaignId: row.campaignId,
          email: row.email,
          campaignName: row.campaign.name,
          campaignSubject: row.campaign.subject,
          campaignBody: row.campaign.body,
          promotionStartsAt: row.registration.promotionStartsAt,
          promotionEndsAt: row.registration.promotionEndsAt,
          attemptNumber,
          claimToken,
        });
      }
    }
    return claims;
  }

  async markCampaignRecipientSent(input: {
    id: string;
    claimToken: string;
    sentAt: Date;
    providerMessageId: string | null;
  }): Promise<boolean> {
    const updated = await getPrismaClient().launchCampaignRecipient.updateMany({
      where: campaignRecipientClaimOwnershipWhere(input.id, input.claimToken),
      data: {
        status: "SENT",
        sentAt: input.sentAt,
        providerMessageId: input.providerMessageId,
        nextAttemptAt: null,
        claimToken: null,
        lockedUntil: null,
        failureCode: null,
        failureMessage: null,
      },
    });
    return updated.count === 1;
  }

  async markCampaignRecipientRetry(input: {
    id: string;
    claimToken: string;
    nextAttemptAt: Date;
    failureCode: string;
    failureMessage: string;
  }): Promise<boolean> {
    const updated = await getPrismaClient().launchCampaignRecipient.updateMany({
      where: campaignRecipientClaimOwnershipWhere(input.id, input.claimToken),
      data: {
        status: "PENDING",
        nextAttemptAt: input.nextAttemptAt,
        claimToken: null,
        lockedUntil: null,
        providerMessageId: null,
        failureCode: input.failureCode,
        failureMessage: input.failureMessage,
      },
    });
    return updated.count === 1;
  }

  async markCampaignRecipientFailed(input: {
    id: string;
    claimToken: string;
    failureCode: string;
    failureMessage: string;
  }): Promise<boolean> {
    const updated = await getPrismaClient().launchCampaignRecipient.updateMany({
      where: campaignRecipientClaimOwnershipWhere(input.id, input.claimToken),
      data: {
        status: "FAILED",
        nextAttemptAt: null,
        claimToken: null,
        lockedUntil: null,
        providerMessageId: null,
        failureCode: input.failureCode,
        failureMessage: input.failureMessage,
      },
    });
    return updated.count === 1;
  }

  async reconcileCampaignStatuses(input: { now: Date }): Promise<{
    completed: number;
    completedWithFailures: number;
    running: number;
  }> {
    const prisma = getPrismaClient();
    const runningCampaigns = await prisma.launchCampaign.findMany({
      where: { status: "RUNNING", startedAt: { not: null } },
      select: { id: true },
    });
    const ids = runningCampaigns.map((campaign) => campaign.id);
    const grouped =
      ids.length > 0
        ? await prisma.launchCampaignRecipient.groupBy({
            by: ["campaignId", "status"],
            where: { campaignId: { in: ids } },
            _count: { _all: true },
          })
        : [];
    const countsByCampaign = countRowsByStatus(
      grouped.map((row) => ({
        campaignId: row.campaignId,
        status: row.status,
        count: row._count._all,
      })),
    );

    let completed = 0;
    let completedWithFailures = 0;
    let running = 0;

    for (const campaign of runningCampaigns) {
      const counts =
        countsByCampaign.get(campaign.id) ?? emptyCampaignRecipientCounts();
      if (counts.pendingCount > 0 || counts.sendingCount > 0) {
        await prisma.launchCampaign.updateMany({
          where: { id: campaign.id, status: "RUNNING" },
          data: { completedAt: null },
        });
        running += 1;
        continue;
      }

      if (counts.failedCount > 0) {
        const updated = await prisma.launchCampaign.updateMany({
          where: {
            id: campaign.id,
            status: "RUNNING",
            recipients: {
              none: { status: { in: ["PENDING", "SENDING"] } },
              some: { status: "FAILED" },
            },
          },
          data: {
            status: "COMPLETED_WITH_FAILURES",
            completedAt: input.now,
          },
        });
        if (updated.count === 1) {
          completedWithFailures += 1;
        } else {
          running += 1;
        }
        continue;
      }

      const updated = await prisma.launchCampaign.updateMany({
        where: {
          id: campaign.id,
          status: "RUNNING",
          recipients: {
            none: { status: { in: ["PENDING", "SENDING", "FAILED"] } },
          },
        },
        data: {
          status: "COMPLETED",
          completedAt: input.now,
        },
      });
      if (updated.count === 1) {
        completed += 1;
      } else {
        running += 1;
      }
    }

    return { completed, completedWithFailures, running };
  }
}

export const waitlistCampaignRepository = new PrismaWaitlistCampaignRepository();

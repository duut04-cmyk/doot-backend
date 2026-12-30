import {
  Prisma,
  type LaunchCampaign,
  type LaunchCampaignRecipient,
  type WaitlistRegistration,
} from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockState = vi.hoisted(() => ({
  client: null as unknown,
}));

vi.mock("../src/config/database.js", () => ({
  getPrismaClient: () => mockState.client,
}));

import {
  CAMPAIGN_RECIPIENT_STALE_CLAIM_ERROR_CODE,
  PrismaWaitlistCampaignRepository,
} from "../src/modules/waitlist/waitlist.campaign.repository.js";
import { makeWaitlistRegistrationRecord } from "./helpers/in-memory-waitlist-admin-repository.js";

function createFakePrisma(registrations: WaitlistRegistration[]) {
  const campaigns = new Map<string, LaunchCampaign>();
  const recipients = new Map<string, LaunchCampaignRecipient>();
  let campaignSequence = 0;
  let recipientSequence = 0;

  function matchesCampaignWhere(
    campaign: LaunchCampaign,
    where: Record<string, unknown>,
  ): boolean {
    for (const [key, value] of Object.entries(where)) {
      if (key === "recipients") {
        const filter = value as {
          none?: Record<string, unknown>;
          some?: Record<string, unknown>;
        };
        const campaignRecipients = [...recipients.values()].filter(
          (recipient) => recipient.campaignId === campaign.id,
        );
        if (filter.none) {
          if (campaignRecipients.some((r) => matchesRecipientWhere(r, filter.none!))) {
            return false;
          }
        }
        if (filter.some) {
          if (!campaignRecipients.some((r) => matchesRecipientWhere(r, filter.some!))) {
            return false;
          }
        }
        continue;
      }
      if (key === "startedAt") {
        if (value === null) {
          if (campaign.startedAt !== null) return false;
        } else if (typeof value === "object" && value !== null && "not" in value) {
          if (campaign.startedAt === null) return false;
        } else if (
          (campaign.startedAt?.getTime() ?? null) !== (value as Date).getTime()
        ) {
          return false;
        }
        continue;
      }
      if (key === "status") {
        if (typeof value === "object" && value !== null && "in" in value) {
          if (!(value as { in: string[] }).in.includes(campaign.status)) {
            return false;
          }
        } else if (campaign.status !== value) {
          return false;
        }
        continue;
      }
      if ((campaign as unknown as Record<string, unknown>)[key] !== value) {
        return false;
      }
    }
    return true;
  }

  function matchesRecipientWhere(
    recipient: LaunchCampaignRecipient,
    where: Record<string, unknown>,
  ): boolean {
    for (const [key, value] of Object.entries(where)) {
      if (key === "OR") {
        const branches = value as Array<Record<string, unknown>>;
        if (!branches.some((branch) => matchesRecipientWhere(recipient, branch))) {
          return false;
        }
        continue;
      }
      if (key === "campaign") {
        const campaign = campaigns.get(recipient.campaignId);
        if (
          !campaign ||
          !matchesCampaignWhere(campaign, value as Record<string, unknown>)
        ) {
          return false;
        }
        continue;
      }
      if (key === "status") {
        if (typeof value === "object" && value !== null && "in" in value) {
          if (!(value as { in: string[] }).in.includes(recipient.status)) {
            return false;
          }
        } else if (recipient.status !== value) {
          return false;
        }
        continue;
      }
      if (key === "campaignId") {
        if (typeof value === "object" && value !== null && "in" in value) {
          if (!(value as { in: string[] }).in.includes(recipient.campaignId)) {
            return false;
          }
        } else if (recipient.campaignId !== value) {
          return false;
        }
        continue;
      }
      if (key === "attempts") {
        const condition = value as { gte?: number; lt?: number; increment?: number };
        if (condition.gte !== undefined && recipient.attempts < condition.gte) {
          return false;
        }
        if (condition.lt !== undefined && recipient.attempts >= condition.lt) {
          return false;
        }
        continue;
      }
      for (const dateKey of [
        "nextAttemptAt",
        "lastAttemptAt",
        "lockedUntil",
      ] as const) {
        if (key !== dateKey) continue;
        const current = recipient[dateKey];
        if (value === null) {
          if (current !== null) return false;
        } else if (value instanceof Date) {
          if (!current || current.getTime() !== value.getTime()) return false;
        } else {
          const condition = value as { lte?: Date };
          if (condition.lte && current && current.getTime() > condition.lte.getTime()) {
            return false;
          }
          if (condition.lte && !current) {
            // null is treated as stale only via explicit OR branch.
            return false;
          }
        }
        break;
      }
      if (["nextAttemptAt", "lastAttemptAt", "lockedUntil"].includes(key)) {
        continue;
      }
      if ((recipient as unknown as Record<string, unknown>)[key] !== value) {
        return false;
      }
    }
    return true;
  }

  function applyCampaignData(campaign: LaunchCampaign, data: Record<string, unknown>) {
    for (const [key, value] of Object.entries(data)) {
      (campaign as unknown as Record<string, unknown>)[key] = value;
    }
  }

  function applyRecipientData(
    recipient: LaunchCampaignRecipient,
    data: Record<string, unknown>,
  ) {
    for (const [key, value] of Object.entries(data)) {
      if (
        key === "attempts" &&
        typeof value === "object" &&
        value !== null &&
        "increment" in value
      ) {
        recipient.attempts += (value as { increment: number }).increment;
      } else {
        (recipient as unknown as Record<string, unknown>)[key] = value;
      }
    }
  }

  const launchCampaign = {
    create: async (args: {
      data: Omit<LaunchCampaign, "id" | "updatedAt"> & { updatedAt?: Date };
    }) => {
      if (
        [...campaigns.values()].some(
          (campaign) => campaign.campaignKey === args.data.campaignKey,
        )
      ) {
        throw new Prisma.PrismaClientKnownRequestError("Unique", {
          code: "P2002",
          clientVersion: "test",
          meta: { target: ["campaignKey"] },
        });
      }
      campaignSequence += 1;
      const now = new Date("2027-01-14T10:00:00.000Z");
      const row: LaunchCampaign = {
        startedAt: null,
        completedAt: null,
        ...args.data,
        id: `00000000-0000-4000-8000-${String(campaignSequence).padStart(12, "0")}`,
        updatedAt: args.data.updatedAt ?? now,
      } as LaunchCampaign;
      campaigns.set(row.id, row);
      return row;
    },
    findUnique: async (args: { where: { id?: string; campaignKey?: string } }) =>
      args.where.id
        ? (campaigns.get(args.where.id) ?? null)
        : ([...campaigns.values()].find(
            (campaign) => campaign.campaignKey === args.where.campaignKey,
          ) ?? null),
    findUniqueOrThrow: async (args: { where: { id: string } }) => {
      const row = campaigns.get(args.where.id);
      if (!row) throw new Error("not found");
      return row;
    },
    findMany: async (args: {
      where?: Record<string, unknown>;
      select?: unknown;
      orderBy?: unknown;
      skip?: number;
      take?: number;
    }) =>
      [...campaigns.values()]
        .filter((campaign) =>
          args.where ? matchesCampaignWhere(campaign, args.where) : true,
        )
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .slice(args.skip ?? 0, (args.skip ?? 0) + (args.take ?? 1000)),
    count: async (args?: { where?: Record<string, unknown> }) =>
      [...campaigns.values()].filter((campaign) =>
        args?.where ? matchesCampaignWhere(campaign, args.where) : true,
      ).length,
    update: async (args: { where: { id: string }; data: Record<string, unknown> }) => {
      const row = campaigns.get(args.where.id);
      if (!row) throw new Error("not found");
      applyCampaignData(row, args.data);
      return row;
    },
    updateMany: async (args: {
      where: Record<string, unknown>;
      data: Record<string, unknown>;
    }) => {
      let count = 0;
      for (const campaign of campaigns.values()) {
        if (matchesCampaignWhere(campaign, args.where)) {
          applyCampaignData(campaign, args.data);
          count += 1;
        }
      }
      return { count };
    },
  };

  const launchCampaignRecipient = {
    createMany: async (args: {
      data: Array<
        Partial<LaunchCampaignRecipient> & {
          campaignId: string;
          waitlistRegistrationId: string;
          email: string;
        }
      >;
      skipDuplicates?: boolean;
    }) => {
      let count = 0;
      for (const input of args.data) {
        const duplicate = [...recipients.values()].some(
          (recipient) =>
            recipient.campaignId === input.campaignId &&
            recipient.waitlistRegistrationId === input.waitlistRegistrationId,
        );
        if (duplicate && args.skipDuplicates) continue;
        recipientSequence += 1;
        const now = new Date("2027-01-14T10:00:00.000Z");
        const row: LaunchCampaignRecipient = {
          id: `10000000-0000-4000-8000-${String(recipientSequence).padStart(12, "0")}`,
          campaignId: input.campaignId,
          waitlistRegistrationId: input.waitlistRegistrationId,
          email: input.email,
          status: input.status ?? "PENDING",
          attempts: input.attempts ?? 0,
          nextAttemptAt: input.nextAttemptAt ?? null,
          lastAttemptAt: null,
          sentAt: null,
          claimToken: null,
          lockedUntil: null,
          providerMessageId: null,
          failureCode: null,
          failureMessage: null,
          createdAt: input.createdAt ?? now,
          updatedAt: input.updatedAt ?? now,
        };
        recipients.set(row.id, row);
        count += 1;
      }
      return { count };
    },
    count: async (args: { where?: Record<string, unknown> }) =>
      [...recipients.values()].filter((recipient) =>
        args.where ? matchesRecipientWhere(recipient, args.where) : true,
      ).length,
    groupBy: async (args: {
      by: string[];
      where?: Record<string, unknown>;
      _count: { _all: true };
    }) => {
      const matching = [...recipients.values()].filter((recipient) =>
        args.where ? matchesRecipientWhere(recipient, args.where) : true,
      );
      const groups = new Map<
        string,
        { sample: LaunchCampaignRecipient; count: number }
      >();
      for (const recipient of matching) {
        const key = args.by
          .map((field) =>
            String((recipient as unknown as Record<string, unknown>)[field]),
          )
          .join(":");
        const existing = groups.get(key);
        if (existing) existing.count += 1;
        else groups.set(key, { sample: recipient, count: 1 });
      }
      return [...groups.values()].map(({ sample, count }) => {
        const row: Record<string, unknown> = { _count: { _all: count } };
        for (const field of args.by) {
          row[field] = (sample as unknown as Record<string, unknown>)[field];
        }
        return row;
      });
    },
    findMany: async (args: {
      where: Record<string, unknown>;
      orderBy?: unknown;
      take?: number;
      select?: {
        campaign?: { select: { name: true; subject: true; body: true } };
        registration?: {
          select: { promotionStartsAt: true; promotionEndsAt: true };
        };
      };
    }) => {
      const matches = [...recipients.values()]
        .filter((recipient) => matchesRecipientWhere(recipient, args.where))
        .sort((a, b) => {
          const aNext = a.nextAttemptAt?.getTime() ?? 0;
          const bNext = b.nextAttemptAt?.getTime() ?? 0;
          if (aNext !== bNext) return aNext - bNext;
          return a.createdAt.getTime() - b.createdAt.getTime();
        })
        .slice(0, args.take ?? 1000);
      return matches.map((recipient) => {
        if (args.select?.campaign) {
          const campaign = campaigns.get(recipient.campaignId)!;
          const registration = registrations.find(
            (item) => item.id === recipient.waitlistRegistrationId,
          );
          return {
            ...recipient,
            campaign: {
              name: campaign.name,
              subject: campaign.subject,
              body: campaign.body,
            },
            ...(args.select.registration
              ? {
                  registration: {
                    promotionStartsAt: registration?.promotionStartsAt,
                    promotionEndsAt: registration?.promotionEndsAt,
                  },
                }
              : {}),
          };
        }
        return recipient;
      });
    },
    updateMany: async (args: {
      where: Record<string, unknown>;
      data: Record<string, unknown>;
    }) => {
      let count = 0;
      for (const recipient of recipients.values()) {
        if (matchesRecipientWhere(recipient, args.where)) {
          applyRecipientData(recipient, args.data);
          count += 1;
        }
      }
      return { count };
    },
  };

  const waitlistRegistration = {
    findMany: async (args: { where: Record<string, unknown> }) =>
      registrations.filter((registration) => {
        const where = args.where;
        if (where.status && registration.status !== where.status) return false;
        if (
          where.eligibilityStatus &&
          registration.eligibilityStatus !== where.eligibilityStatus
        ) {
          return false;
        }
        const registeredWhere = where.registeredAt as { lte?: Date } | undefined;
        if (
          registeredWhere?.lte &&
          registration.registeredAt.getTime() > registeredWhere.lte.getTime()
        ) {
          return false;
        }
        return true;
      }),
  };

  const client = {
    $transaction: async <T>(
      fn: (tx: {
        launchCampaign: typeof launchCampaign;
        launchCampaignRecipient: typeof launchCampaignRecipient;
        waitlistRegistration: typeof waitlistRegistration;
      }) => Promise<T>,
    ): Promise<T> =>
      fn({
        launchCampaign,
        launchCampaignRecipient,
        waitlistRegistration,
      }),
    launchCampaign,
    launchCampaignRecipient,
    waitlistRegistration,
  };

  return { client, campaigns, recipients };
}

describe("PrismaWaitlistCampaignRepository", () => {
  let registrations: WaitlistRegistration[];
  let fake: ReturnType<typeof createFakePrisma>;
  let repository: PrismaWaitlistCampaignRepository;

  beforeEach(() => {
    registrations = [
      makeWaitlistRegistrationRecord({
        email: "eligible@example.com",
        status: "REGISTERED",
        eligibilityStatus: "ELIGIBLE",
      }),
      makeWaitlistRegistrationRecord({
        email: "unsubscribed@example.com",
        status: "UNSUBSCRIBED",
        eligibilityStatus: "ELIGIBLE",
      }),
    ];
    fake = createFakePrisma(registrations);
    mockState.client = fake.client;
    repository = new PrismaWaitlistCampaignRepository();
  });

  async function createAndStartCampaign(now = new Date("2027-01-14T10:00:00.000Z")) {
    const created = await repository.createCampaign({
      campaignKey: "campaign-key-1",
      name: "Launch",
      subject: "Doot launch",
      body: "Body",
      createdByUserId: "admin-1",
      createdAt: now,
    });
    if (created.outcome !== "CREATED") throw new Error("expected created");
    const started = await repository.startCampaign({
      campaignId: created.campaign.id,
      now,
    });
    return { campaignId: created.campaign.id, started };
  }

  it("creates campaigns with unique keys and snapshots the eligible audience transactionally", async () => {
    const now = new Date("2027-01-14T10:00:00.000Z");
    const created = await repository.createCampaign({
      campaignKey: "campaign-key-1",
      name: "Launch",
      subject: "Doot launch",
      body: "Body",
      createdByUserId: "admin-1",
      createdAt: now,
    });
    expect(created.outcome).toBe("CREATED");
    if (created.outcome !== "CREATED") return;

    const duplicate = await repository.createCampaign({
      campaignKey: "campaign-key-1",
      name: "Other",
      subject: "Other",
      body: "Other",
      createdByUserId: "admin-1",
      createdAt: now,
    });
    expect(duplicate.outcome).toBe("DUPLICATE_KEY");
    expect(duplicate.campaign?.id).toBe(created.campaign.id);

    const [firstStart, secondStart] = await Promise.all([
      repository.startCampaign({ campaignId: created.campaign.id, now }),
      repository.startCampaign({ campaignId: created.campaign.id, now }),
    ]);
    expect([firstStart.outcome, secondStart.outcome].sort()).toEqual([
      "ALREADY_STARTED",
      "STARTED",
    ]);
    expect(fake.recipients.size).toBe(1);
    expect([...fake.recipients.values()][0]?.email).toBe("eligible@example.com");
  });

  it("enforces the launch gate transactionally without mutation and allows exact launch", async () => {
    const launchAt = new Date("2027-01-12T18:30:00.000Z");
    const created = await repository.createCampaign({
      campaignKey: "launch-gate-key",
      name: "Launch Gate",
      subject: "Doot launch",
      body: "Body",
      createdByUserId: "admin-1",
      createdAt: launchAt,
    });
    if (created.outcome !== "CREATED") throw new Error("expected created");

    const before = await repository.startCampaign({
      campaignId: created.campaign.id,
      now: new Date(launchAt.getTime() - 1),
    });
    expect(before.outcome).toBe("BEFORE_LAUNCH");
    expect(fake.campaigns.get(created.campaign.id)).toMatchObject({
      status: "QUEUED",
      startedAt: null,
      completedAt: null,
    });
    expect(fake.recipients.size).toBe(0);

    const missing = await repository.startCampaign({
      campaignId: "missing",
      now: new Date(launchAt.getTime() - 1),
    });
    expect(missing.outcome).toBe("NOT_FOUND");

    const atLaunch = await repository.startCampaign({
      campaignId: created.campaign.id,
      now: launchAt,
    });
    expect(atLaunch.outcome).toBe("STARTED");
    expect(fake.recipients.size).toBe(1);
  });

  it("completes zero-recipient campaigns and retries only failed recipients", async () => {
    registrations.length = 0;
    const created = await repository.createCampaign({
      campaignKey: "empty-key",
      name: "Empty",
      subject: "Doot launch",
      body: "Body",
      createdByUserId: "admin-1",
      createdAt: new Date("2027-01-14T10:00:00.000Z"),
    });
    if (created.outcome !== "CREATED") throw new Error("expected created");
    const started = await repository.startCampaign({
      campaignId: created.campaign.id,
      now: new Date("2027-01-14T10:00:00.000Z"),
    });
    expect(started.outcome).toBe("STARTED");
    if (started.outcome === "STARTED") {
      expect(started.campaign.status).toBe("COMPLETED");
      expect(started.recipientCount).toBe(0);
    }

    registrations.push(
      makeWaitlistRegistrationRecord({
        email: "failed@example.com",
        status: "REGISTERED",
        eligibilityStatus: "ELIGIBLE",
      }),
      makeWaitlistRegistrationRecord({
        email: "sent@example.com",
        status: "REGISTERED",
        eligibilityStatus: "ELIGIBLE",
      }),
    );
    const campaignResult = await createAndStartCampaign();
    if (campaignResult.started.outcome !== "STARTED") {
      throw new Error("expected started");
    }
    const recipients = [...fake.recipients.values()].filter(
      (recipient) => recipient.campaignId === campaignResult.campaignId,
    );
    recipients[0]!.status = "FAILED";
    recipients[0]!.attempts = 5;
    recipients[0]!.failureCode = "EMAIL_DELIVERY_FAILED";
    recipients[1]!.status = "SENT";
    const startedRow = fake.campaigns.get(campaignResult.campaignId)!;
    startedRow.status = "COMPLETED_WITH_FAILURES";

    const retried = await repository.retryFailedCampaignRecipients({
      campaignId: campaignResult.campaignId,
      now: new Date("2027-01-14T11:00:00.000Z"),
    });
    expect(retried).toMatchObject({
      outcome: "RETRIED",
      requeuedCount: 1,
      recipientCount: 2,
    });
    expect(recipients[0]).toMatchObject({
      status: "PENDING",
      attempts: 0,
      failureCode: "EMAIL_DELIVERY_FAILED",
    });
    expect(recipients[1]?.status).toBe("SENT");
    expect(fake.recipients.size).toBe(2);
  });

  it("claims with unique tokens, rejects old tokens, and recovers stale claims safely", async () => {
    const now = new Date("2027-01-14T10:00:00.000Z");
    registrations.push(
      makeWaitlistRegistrationRecord({
        email: "second@example.com",
        status: "REGISTERED",
        eligibilityStatus: "ELIGIBLE",
      }),
    );
    const { campaignId } = await createAndStartCampaign(now);

    const claims = await repository.claimDueCampaignRecipients({
      now,
      leaseMs: 300_000,
      limit: 10,
    });
    expect(claims).toHaveLength(2);
    expect(claims[0]?.claimToken).toMatch(/^[0-9a-f]{64}$/);
    expect(claims[0]?.claimToken).not.toBe(claims[1]?.claimToken);
    const secondClaim = await repository.claimDueCampaignRecipients({
      now,
      leaseMs: 300_000,
      limit: 10,
    });
    expect(secondClaim).toEqual([]);

    const firstRow = fake.recipients.get(claims[0]!.id)!;
    expect(firstRow).toMatchObject({
      status: "SENDING",
      attempts: 1,
      claimToken: claims[0]!.claimToken,
      lockedUntil: new Date(now.getTime() + 300_000),
    });

    await expect(
      repository.markCampaignRecipientSent({
        id: firstRow.id,
        claimToken: "wrong-token",
        sentAt: now,
        providerMessageId: "wrong",
      }),
    ).resolves.toBe(false);
    await expect(
      repository.markCampaignRecipientRetry({
        id: firstRow.id,
        claimToken: claims[0]!.claimToken,
        nextAttemptAt: new Date(now.getTime() + 60_000),
        failureCode: "TEMP",
        failureMessage: "Retry later",
      }),
    ).resolves.toBe(true);
    expect(firstRow).toMatchObject({
      status: "PENDING",
      claimToken: null,
      lockedUntil: null,
    });

    const retryClaims = await repository.claimDueCampaignRecipients({
      now: new Date(now.getTime() + 60_000),
      leaseMs: 300_000,
      limit: 10,
    });
    expect(retryClaims).toHaveLength(1);
    const newToken = retryClaims[0]!.claimToken;
    expect(newToken).not.toBe(claims[0]!.claimToken);
    await expect(
      repository.markCampaignRecipientFailed({
        id: firstRow.id,
        claimToken: claims[0]!.claimToken,
        failureCode: "OLD",
        failureMessage: "Old",
      }),
    ).resolves.toBe(false);
    expect(firstRow.status).toBe("SENDING");
    expect(firstRow.claimToken).toBe(newToken);

    const secondRow = fake.recipients.get(claims[1]!.id)!;
    secondRow.status = "SENDING";
    secondRow.attempts = 3;
    secondRow.lockedUntil = new Date(now.getTime() - 1_000);
    secondRow.claimToken = "stale-exhausted";
    firstRow.lockedUntil = new Date(now.getTime() - 1_000);

    const recoveryNow = new Date(now.getTime() + 61_000);
    const [recoveryA, recoveryB] = await Promise.all([
      repository.recoverStaleCampaignRecipients({
        now: recoveryNow,
        staleBefore: new Date(recoveryNow.getTime() - 60_000),
        maxAttempts: 3,
      }),
      repository.recoverStaleCampaignRecipients({
        now: recoveryNow,
        staleBefore: new Date(recoveryNow.getTime() - 60_000),
        maxAttempts: 3,
      }),
    ]);
    expect(recoveryA.requeued + recoveryB.requeued).toBe(1);
    expect(recoveryA.failed + recoveryB.failed).toBe(1);
    expect(secondRow).toMatchObject({
      status: "FAILED",
      claimToken: null,
      lockedUntil: null,
      failureCode: CAMPAIGN_RECIPIENT_STALE_CLAIM_ERROR_CODE,
    });
    expect(fake.campaigns.get(campaignId)).toBeTruthy();
  });

  it("reconciles campaign statuses from recipient counts", async () => {
    const now = new Date("2027-01-14T10:00:00.000Z");
    registrations.push(
      makeWaitlistRegistrationRecord({
        email: "second@example.com",
        status: "REGISTERED",
        eligibilityStatus: "ELIGIBLE",
      }),
    );
    const { campaignId } = await createAndStartCampaign(now);
    const claims = await repository.claimDueCampaignRecipients({
      now,
      leaseMs: 300_000,
      limit: 10,
    });
    await repository.markCampaignRecipientSent({
      id: claims[0]!.id,
      claimToken: claims[0]!.claimToken,
      sentAt: now,
      providerMessageId: "msg-1",
    });
    await repository.markCampaignRecipientFailed({
      id: claims[1]!.id,
      claimToken: claims[1]!.claimToken,
      failureCode: "EMAIL_DELIVERY_FAILED",
      failureMessage: "Failed",
    });

    const reconciled = await repository.reconcileCampaignStatuses({
      now: new Date(now.getTime() + 1_000),
    });
    expect(reconciled).toEqual({
      completed: 0,
      completedWithFailures: 1,
      running: 0,
    });
    expect(fake.campaigns.get(campaignId)).toMatchObject({
      status: "COMPLETED_WITH_FAILURES",
    });
    const counts = await repository.getCampaignCounts(campaignId);
    expect(counts).toEqual({
      recipientCount: 2,
      pendingCount: 0,
      sendingCount: 0,
      sentCount: 1,
      failedCount: 1,
    });
    const list = await repository.listCampaigns(1, 10);
    expect(list.total).toBe(1);
    expect(list.items[0]?.counts.sentCount).toBe(1);
  });
});

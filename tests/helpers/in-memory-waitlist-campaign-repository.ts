import { randomUUID } from "node:crypto";
import type {
  LaunchCampaign,
  LaunchCampaignRecipient,
  WaitlistRegistration,
} from "@prisma/client";
import { WAITLIST_CAMPAIGN_ANNOUNCEMENT } from "../../src/modules/waitlist/waitlist.constants.js";
import { resolveWaitlistLaunchAt } from "../../src/modules/waitlist/waitlist.time.js";
import {
  addCampaignRecipientStatusCount,
  CAMPAIGN_RECIPIENT_STALE_CLAIM_ERROR_CODE,
  CAMPAIGN_RECIPIENT_STALE_CLAIM_ERROR_MESSAGE,
  emptyCampaignRecipientCounts,
  generateWaitlistCampaignClaimToken,
  type CampaignRecipientClaim,
  type CampaignRecipientCounts,
  type CreateLaunchCampaignInput,
  type CreateLaunchCampaignResult,
  type IWaitlistCampaignRepository,
  type RetryFailedCampaignResult,
  type StartLaunchCampaignResult,
  type WaitlistCampaignListRecord,
  type WaitlistCampaignRecipientAdminRecord,
} from "../../src/modules/waitlist/waitlist.campaign.repository.js";
import { isWaitlistCampaignAudienceRegistration } from "../../src/modules/waitlist/waitlist.policy.js";

function toAdminRecipient(
  recipient: LaunchCampaignRecipient,
): WaitlistCampaignRecipientAdminRecord {
  return {
    id: recipient.id,
    campaignId: recipient.campaignId,
    waitlistRegistrationId: recipient.waitlistRegistrationId,
    email: recipient.email,
    status: recipient.status,
    attempts: recipient.attempts,
    nextAttemptAt: recipient.nextAttemptAt,
    lastAttemptAt: recipient.lastAttemptAt,
    sentAt: recipient.sentAt,
    failureCode: recipient.failureCode,
    failureMessage: recipient.failureMessage,
    createdAt: recipient.createdAt,
    updatedAt: recipient.updatedAt,
  };
}

export class InMemoryWaitlistCampaignRepository implements IWaitlistCampaignRepository {
  campaigns = new Map<string, LaunchCampaign>();
  recipients = new Map<string, LaunchCampaignRecipient>();

  constructor(private readonly registrations: WaitlistRegistration[] = []) {}

  async createCampaign(
    input: CreateLaunchCampaignInput,
  ): Promise<CreateLaunchCampaignResult> {
    const existing = [...this.campaigns.values()].find(
      (campaign) => campaign.campaignKey === input.campaignKey,
    );
    if (existing) {
      return { outcome: "DUPLICATE_KEY", campaign: existing };
    }
    const campaign: LaunchCampaign = {
      id: randomUUID(),
      campaignKey: input.campaignKey,
      name: input.name,
      subject: input.subject,
      body: input.body,
      announcement: WAITLIST_CAMPAIGN_ANNOUNCEMENT,
      status: "QUEUED",
      createdByUserId: input.createdByUserId,
      createdAt: input.createdAt,
      startedAt: null,
      completedAt: null,
      updatedAt: input.createdAt,
    };
    this.campaigns.set(campaign.id, campaign);
    return { outcome: "CREATED", campaign };
  }

  async findCampaignById(id: string): Promise<LaunchCampaign | null> {
    return this.campaigns.get(id) ?? null;
  }

  async findCampaignByKey(campaignKey: string): Promise<LaunchCampaign | null> {
    return (
      [...this.campaigns.values()].find(
        (campaign) => campaign.campaignKey === campaignKey,
      ) ?? null
    );
  }

  async listCampaigns(
    page: number,
    limit: number,
  ): Promise<{ items: WaitlistCampaignListRecord[]; total: number }> {
    const sorted = [...this.campaigns.values()].sort((a, b) => {
      const diff = b.createdAt.getTime() - a.createdAt.getTime();
      if (diff !== 0) return diff;
      return b.id.localeCompare(a.id);
    });
    return {
      items: sorted
        .slice((page - 1) * limit, (page - 1) * limit + limit)
        .map((campaign) => ({
          campaign,
          counts: this.countsForCampaignSync(campaign.id),
        })),
      total: sorted.length,
    };
  }

  async getCampaignCounts(campaignId: string): Promise<CampaignRecipientCounts> {
    return this.countsForCampaignSync(campaignId);
  }

  async listCampaignRecipients(
    campaignId: string,
    page: number,
    limit: number,
  ): Promise<{ items: WaitlistCampaignRecipientAdminRecord[]; total: number }> {
    const filtered = [...this.recipients.values()]
      .filter((recipient) => recipient.campaignId === campaignId)
      .sort((a, b) => {
        const diff = a.createdAt.getTime() - b.createdAt.getTime();
        if (diff !== 0) return diff;
        return a.id.localeCompare(b.id);
      });
    return {
      items: filtered
        .slice((page - 1) * limit, (page - 1) * limit + limit)
        .map(toAdminRecipient),
      total: filtered.length,
    };
  }

  async startCampaign(input: {
    campaignId: string;
    now: Date;
  }): Promise<StartLaunchCampaignResult> {
    const campaign = this.campaigns.get(input.campaignId);
    if (!campaign) {
      return { outcome: "NOT_FOUND" };
    }
    if (input.now.getTime() < resolveWaitlistLaunchAt().getTime()) {
      return { outcome: "BEFORE_LAUNCH" };
    }
    if (campaign.status !== "QUEUED" || campaign.startedAt !== null) {
      return {
        outcome: "ALREADY_STARTED",
        campaign,
        recipientCount: this.countsForCampaignSync(campaign.id).recipientCount,
      };
    }

    campaign.status = "RUNNING";
    campaign.startedAt = input.now;
    campaign.completedAt = null;
    campaign.updatedAt = input.now;

    const existingKeys = new Set(
      [...this.recipients.values()].map(
        (recipient) => `${recipient.campaignId}:${recipient.waitlistRegistrationId}`,
      ),
    );
    let createdCount = 0;
    for (const registration of this.registrations) {
      if (!isWaitlistCampaignAudienceRegistration(registration)) {
        continue;
      }
      const key = `${campaign.id}:${registration.id}`;
      if (existingKeys.has(key)) {
        continue;
      }
      existingKeys.add(key);
      const recipient: LaunchCampaignRecipient = {
        id: randomUUID(),
        campaignId: campaign.id,
        waitlistRegistrationId: registration.id,
        email: registration.email,
        status: "PENDING",
        attempts: 0,
        nextAttemptAt: input.now,
        lastAttemptAt: null,
        sentAt: null,
        claimToken: null,
        lockedUntil: null,
        providerMessageId: null,
        failureCode: null,
        failureMessage: null,
        createdAt: input.now,
        updatedAt: input.now,
      };
      this.recipients.set(recipient.id, recipient);
      createdCount += 1;
    }

    const recipientCount = this.countsForCampaignSync(campaign.id).recipientCount;
    if (recipientCount === 0) {
      campaign.status = "COMPLETED";
      campaign.completedAt = input.now;
    }
    return {
      outcome: "STARTED",
      campaign,
      recipientCount,
      createdCount,
    };
  }

  async retryFailedCampaignRecipients(input: {
    campaignId: string;
    now: Date;
  }): Promise<RetryFailedCampaignResult> {
    const campaign = this.campaigns.get(input.campaignId);
    if (!campaign) {
      return { outcome: "NOT_FOUND" };
    }

    let requeuedCount = 0;
    for (const recipient of this.recipients.values()) {
      if (recipient.campaignId === input.campaignId && recipient.status === "FAILED") {
        recipient.status = "PENDING";
        recipient.attempts = 0;
        recipient.nextAttemptAt = input.now;
        recipient.claimToken = null;
        recipient.lockedUntil = null;
        recipient.providerMessageId = null;
        recipient.updatedAt = input.now;
        requeuedCount += 1;
      }
    }

    if (requeuedCount > 0) {
      campaign.status = "RUNNING";
      campaign.completedAt = null;
      campaign.updatedAt = input.now;
    }
    return {
      outcome: requeuedCount > 0 ? "RETRIED" : "NO_FAILED",
      campaign,
      requeuedCount,
      recipientCount: this.countsForCampaignSync(campaign.id).recipientCount,
    };
  }

  async recoverStaleCampaignRecipients(input: {
    now: Date;
    staleBefore: Date;
    maxAttempts: number;
  }): Promise<{ requeued: number; failed: number }> {
    let requeued = 0;
    let failed = 0;
    for (const recipient of this.recipients.values()) {
      if (recipient.status !== "SENDING") {
        continue;
      }
      const isStale = recipient.lockedUntil
        ? recipient.lockedUntil.getTime() <= input.now.getTime()
        : !recipient.lastAttemptAt ||
          recipient.lastAttemptAt.getTime() <= input.staleBefore.getTime();
      if (!isStale) {
        continue;
      }
      if (recipient.attempts >= input.maxAttempts) {
        recipient.status = "FAILED";
        recipient.nextAttemptAt = null;
        recipient.claimToken = null;
        recipient.lockedUntil = null;
        recipient.providerMessageId = null;
        recipient.failureCode = CAMPAIGN_RECIPIENT_STALE_CLAIM_ERROR_CODE;
        recipient.failureMessage = CAMPAIGN_RECIPIENT_STALE_CLAIM_ERROR_MESSAGE;
        recipient.updatedAt = input.now;
        failed += 1;
      } else {
        recipient.status = "PENDING";
        recipient.nextAttemptAt = input.now;
        recipient.claimToken = null;
        recipient.lockedUntil = null;
        recipient.providerMessageId = null;
        recipient.failureCode = CAMPAIGN_RECIPIENT_STALE_CLAIM_ERROR_CODE;
        recipient.failureMessage = CAMPAIGN_RECIPIENT_STALE_CLAIM_ERROR_MESSAGE;
        recipient.updatedAt = input.now;
        requeued += 1;
      }
    }
    return { requeued, failed };
  }

  async claimDueCampaignRecipients(input: {
    now: Date;
    leaseMs: number;
    limit: number;
  }): Promise<CampaignRecipientClaim[]> {
    const due = [...this.recipients.values()]
      .filter((recipient) => {
        if (recipient.status !== "PENDING") return false;
        const campaign = this.campaigns.get(recipient.campaignId);
        if (!campaign || campaign.status !== "RUNNING") return false;
        return (
          recipient.nextAttemptAt === null ||
          recipient.nextAttemptAt.getTime() <= input.now.getTime()
        );
      })
      .sort((a, b) => {
        const aNext = a.nextAttemptAt?.getTime() ?? 0;
        const bNext = b.nextAttemptAt?.getTime() ?? 0;
        if (aNext !== bNext) return aNext - bNext;
        const createdDiff = a.createdAt.getTime() - b.createdAt.getTime();
        if (createdDiff !== 0) return createdDiff;
        return a.id.localeCompare(b.id);
      })
      .slice(0, input.limit);

    const claims: CampaignRecipientClaim[] = [];
    for (const recipient of due) {
      const campaign = this.campaigns.get(recipient.campaignId);
      if (!campaign || campaign.status !== "RUNNING") continue;
      const claimToken = generateWaitlistCampaignClaimToken();
      recipient.status = "SENDING";
      recipient.attempts += 1;
      recipient.lastAttemptAt = input.now;
      recipient.nextAttemptAt = null;
      recipient.claimToken = claimToken;
      recipient.lockedUntil = new Date(input.now.getTime() + input.leaseMs);
      recipient.updatedAt = input.now;
      const registration = this.registrations.find(
        (item) => item.id === recipient.waitlistRegistrationId,
      );
      const promotionStartsAt = registration?.promotionStartsAt ?? new Date(input.now);
      const promotionEndsAt = registration?.promotionEndsAt ?? new Date(input.now);
      claims.push({
        id: recipient.id,
        campaignId: recipient.campaignId,
        email: recipient.email,
        campaignName: campaign.name,
        campaignSubject: campaign.subject,
        campaignBody: campaign.body,
        promotionStartsAt,
        promotionEndsAt,
        attemptNumber: recipient.attempts,
        claimToken,
      });
    }
    return claims;
  }

  async markCampaignRecipientSent(input: {
    id: string;
    claimToken: string;
    sentAt: Date;
    providerMessageId: string | null;
  }): Promise<boolean> {
    const recipient = this.ownedClaim(input.id, input.claimToken);
    if (!recipient) return false;
    recipient.status = "SENT";
    recipient.sentAt = input.sentAt;
    recipient.providerMessageId = input.providerMessageId;
    recipient.nextAttemptAt = null;
    recipient.claimToken = null;
    recipient.lockedUntil = null;
    recipient.failureCode = null;
    recipient.failureMessage = null;
    recipient.updatedAt = input.sentAt;
    return true;
  }

  async markCampaignRecipientRetry(input: {
    id: string;
    claimToken: string;
    nextAttemptAt: Date;
    failureCode: string;
    failureMessage: string;
  }): Promise<boolean> {
    const recipient = this.ownedClaim(input.id, input.claimToken);
    if (!recipient) return false;
    recipient.status = "PENDING";
    recipient.nextAttemptAt = input.nextAttemptAt;
    recipient.claimToken = null;
    recipient.lockedUntil = null;
    recipient.providerMessageId = null;
    recipient.failureCode = input.failureCode;
    recipient.failureMessage = input.failureMessage;
    recipient.updatedAt = new Date();
    return true;
  }

  async markCampaignRecipientFailed(input: {
    id: string;
    claimToken: string;
    failureCode: string;
    failureMessage: string;
  }): Promise<boolean> {
    const recipient = this.ownedClaim(input.id, input.claimToken);
    if (!recipient) return false;
    recipient.status = "FAILED";
    recipient.nextAttemptAt = null;
    recipient.claimToken = null;
    recipient.lockedUntil = null;
    recipient.providerMessageId = null;
    recipient.failureCode = input.failureCode;
    recipient.failureMessage = input.failureMessage;
    recipient.updatedAt = new Date();
    return true;
  }

  async reconcileCampaignStatuses(input: { now: Date }): Promise<{
    completed: number;
    completedWithFailures: number;
    running: number;
  }> {
    let completed = 0;
    let completedWithFailures = 0;
    let running = 0;
    for (const campaign of this.campaigns.values()) {
      if (campaign.status !== "RUNNING" || campaign.startedAt === null) {
        continue;
      }
      const counts = this.countsForCampaignSync(campaign.id);
      if (counts.pendingCount > 0 || counts.sendingCount > 0) {
        campaign.completedAt = null;
        running += 1;
        continue;
      }
      if (counts.failedCount > 0) {
        campaign.status = "COMPLETED_WITH_FAILURES";
        campaign.completedAt = input.now;
        campaign.updatedAt = input.now;
        completedWithFailures += 1;
      } else {
        campaign.status = "COMPLETED";
        campaign.completedAt = input.now;
        campaign.updatedAt = input.now;
        completed += 1;
      }
    }
    return { completed, completedWithFailures, running };
  }

  private countsForCampaignSync(campaignId: string): CampaignRecipientCounts {
    const counts = emptyCampaignRecipientCounts();
    for (const recipient of this.recipients.values()) {
      if (recipient.campaignId === campaignId) {
        addCampaignRecipientStatusCount(counts, recipient.status, 1);
      }
    }
    return counts;
  }

  private ownedClaim(id: string, claimToken: string): LaunchCampaignRecipient | null {
    const recipient = this.recipients.get(id);
    if (
      !recipient ||
      recipient.status !== "SENDING" ||
      recipient.claimToken !== claimToken
    ) {
      return null;
    }
    return recipient;
  }
}

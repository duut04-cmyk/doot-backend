import { randomUUID } from "node:crypto";
import type { LaunchCampaign } from "@prisma/client";
import { logger } from "../../config/logger.js";
import { AppError } from "../../core/errors/app-error.js";
import { ErrorCodes } from "../../core/errors/error-codes.js";
import type {
  CreateLaunchCampaignBody,
  WaitlistPaginationQuery,
} from "./waitlist.admin.schema.js";
import {
  waitlistCampaignRepository,
  type CampaignRecipientCounts,
  type IWaitlistCampaignRepository,
  type WaitlistCampaignRecipientAdminRecord,
} from "./waitlist.campaign.repository.js";
import { resolveWaitlistLaunchAt } from "./waitlist.time.js";
import {
  emailService,
  type WaitlistCampaignEmailSender,
} from "../../infrastructure/email/email.service.js";
import { emailDomain } from "../auth/auth.crypto.js";

export type WaitlistCampaignSummaryDto = {
  id: string;
  name: string;
  subject: string;
  status: LaunchCampaign["status"];
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
  recipientCount: number;
  pendingCount: number;
  sendingCount: number;
  sentCount: number;
  failedCount: number;
};

export type WaitlistCampaignDetailDto = WaitlistCampaignSummaryDto & {
  body: string;
};

export type WaitlistCampaignRecipientDto = {
  id: string;
  waitlistRegistrationId: string;
  email: string;
  status: WaitlistCampaignRecipientAdminRecord["status"];
  attempts: number;
  nextAttemptAt: string | null;
  lastAttemptAt: string | null;
  sentAt: string | null;
  failureCode: string | null;
  failureMessage: string | null;
};

function emptyCounts(): CampaignRecipientCounts {
  return {
    recipientCount: 0,
    pendingCount: 0,
    sendingCount: 0,
    sentCount: 0,
    failedCount: 0,
  };
}

function toCampaignSummaryDto(
  campaign: LaunchCampaign,
  counts: CampaignRecipientCounts,
): WaitlistCampaignSummaryDto {
  return {
    id: campaign.id,
    name: campaign.name,
    subject: campaign.subject,
    status: campaign.status,
    createdAt: campaign.createdAt.toISOString(),
    startedAt: campaign.startedAt?.toISOString() ?? null,
    completedAt: campaign.completedAt?.toISOString() ?? null,
    recipientCount: counts.recipientCount,
    pendingCount: counts.pendingCount,
    sendingCount: counts.sendingCount,
    sentCount: counts.sentCount,
    failedCount: counts.failedCount,
  };
}

function toCampaignDetailDto(
  campaign: LaunchCampaign,
  counts: CampaignRecipientCounts,
): WaitlistCampaignDetailDto {
  return {
    ...toCampaignSummaryDto(campaign, counts),
    body: campaign.body,
  };
}

function toRecipientDto(
  recipient: WaitlistCampaignRecipientAdminRecord,
): WaitlistCampaignRecipientDto {
  return {
    id: recipient.id,
    waitlistRegistrationId: recipient.waitlistRegistrationId,
    email: recipient.email,
    status: recipient.status,
    attempts: recipient.attempts,
    nextAttemptAt: recipient.nextAttemptAt?.toISOString() ?? null,
    lastAttemptAt: recipient.lastAttemptAt?.toISOString() ?? null,
    sentAt: recipient.sentAt?.toISOString() ?? null,
    failureCode: recipient.failureCode,
    failureMessage: recipient.failureMessage,
  };
}

function matchesCampaignPayload(
  campaign: LaunchCampaign,
  input: CreateLaunchCampaignBody,
): boolean {
  return (
    campaign.name === input.name &&
    campaign.subject === input.subject &&
    campaign.body === input.body
  );
}

const CAMPAIGN_DELIVERY_MAX_ATTEMPTS = 5;
const CAMPAIGN_DELIVERY_LEASE_MS = 300_000;
const CAMPAIGN_DELIVERY_BATCH_SIZE = 25;
const CAMPAIGN_DELIVERY_MAX_BATCHES = 200;
export const WAITLIST_CAMPAIGN_EMAIL_SEND_FAILED_CODE =
  "WAITLIST_CAMPAIGN_EMAIL_SEND_FAILED";
export const WAITLIST_CAMPAIGN_EMAIL_SAFE_ERROR_MESSAGE =
  "Campaign announcement email delivery failed; an administrator can retry failed recipients.";

export class WaitlistCampaignService {
  constructor(
    private readonly repository: IWaitlistCampaignRepository = waitlistCampaignRepository,
    private readonly now: () => Date = () => new Date(),
    private readonly emailSender: WaitlistCampaignEmailSender = emailService,
  ) {}

  private async processDueCampaignRecipients(): Promise<void> {
    const now = this.now();
    await this.repository.recoverStaleCampaignRecipients({
      now,
      staleBefore: new Date(now.getTime() - CAMPAIGN_DELIVERY_LEASE_MS),
      maxAttempts: CAMPAIGN_DELIVERY_MAX_ATTEMPTS,
    });
    for (let batch = 0; batch < CAMPAIGN_DELIVERY_MAX_BATCHES; batch += 1) {
      const claims = await this.repository.claimDueCampaignRecipients({
        now: this.now(),
        leaseMs: CAMPAIGN_DELIVERY_LEASE_MS,
        limit: CAMPAIGN_DELIVERY_BATCH_SIZE,
      });
      if (claims.length === 0) break;
      for (const claim of claims) {
        try {
          const sent = await this.emailSender.sendWaitlistCampaignEmail({
            to: claim.email,
            campaignId: claim.campaignId,
            recipientId: claim.id,
            campaignName: claim.campaignName,
            subject: claim.campaignSubject,
            body: claim.campaignBody,
            promotionStartsAt: claim.promotionStartsAt,
            promotionEndsAt: claim.promotionEndsAt,
          });
          const updated = await this.repository.markCampaignRecipientSent({
            id: claim.id,
            claimToken: claim.claimToken,
            sentAt: this.now(),
            providerMessageId: sent.providerMessageId ?? null,
          });
          if (!updated) {
            logger.warn(
              { campaignId: claim.campaignId, recipientId: claim.id },
              "waitlist_campaign_recipient_completion_lost_claim",
            );
          }
        } catch (error) {
          logger.warn(
            {
              campaignId: claim.campaignId,
              recipientId: claim.id,
              attemptNumber: claim.attemptNumber,
              emailDomain: emailDomain(claim.email),
              err: error instanceof Error ? error.name : "unknown",
            },
            "waitlist_campaign_recipient_send_failed",
          );
          const failureCode =
            error instanceof AppError && error.code === ErrorCodes.EMAIL_DELIVERY_FAILED
              ? ErrorCodes.EMAIL_DELIVERY_FAILED
              : WAITLIST_CAMPAIGN_EMAIL_SEND_FAILED_CODE;
          try {
            await this.repository.markCampaignRecipientFailed({
              id: claim.id,
              claimToken: claim.claimToken,
              failureCode,
              failureMessage: WAITLIST_CAMPAIGN_EMAIL_SAFE_ERROR_MESSAGE,
            });
          } catch (updateError) {
            logger.error(
              {
                campaignId: claim.campaignId,
                recipientId: claim.id,
                err: updateError instanceof Error ? updateError.message : "unknown",
              },
              "waitlist_campaign_recipient_failure_update_failed",
            );
          }
        }
      }
    }
    await this.repository.reconcileCampaignStatuses({ now: this.now() });
  }

  async createCampaign(input: {
    adminUserId: string;
    body: CreateLaunchCampaignBody;
    idempotencyKey?: string;
  }): Promise<{ success: true; data: WaitlistCampaignDetailDto }> {
    const body: CreateLaunchCampaignBody = {
      name: input.body.name.trim(),
      subject: input.body.subject.trim(),
      body: input.body.body.trim(),
    };
    const createdCampaignKey = input.idempotencyKey
      ? `idem:${input.adminUserId}:${input.idempotencyKey}`
      : `campaign:${randomUUID()}`;
    const createdAt = this.now();

    if (input.idempotencyKey) {
      const existing = await this.repository.findCampaignByKey(createdCampaignKey);
      if (existing) {
        if (!matchesCampaignPayload(existing, body)) {
          throw new AppError(
            "Idempotency key was reused with a different request payload.",
            {
              statusCode: 409,
              code: ErrorCodes.IDEMPOTENCY_CONFLICT,
            },
          );
        }
        const counts = await this.repository.getCampaignCounts(existing.id);
        return {
          success: true,
          data: toCampaignDetailDto(existing, counts),
        };
      }
    }

    const created = await this.repository.createCampaign({
      campaignKey: createdCampaignKey,
      name: body.name,
      subject: body.subject,
      body: body.body,
      createdByUserId: input.adminUserId,
      createdAt,
    });

    if (created.outcome === "DUPLICATE_KEY") {
      if (!created.campaign || !matchesCampaignPayload(created.campaign, body)) {
        throw new AppError(
          "Idempotency key was reused with a different request payload.",
          {
            statusCode: 409,
            code: ErrorCodes.IDEMPOTENCY_CONFLICT,
          },
        );
      }
      const counts = await this.repository.getCampaignCounts(created.campaign.id);
      return {
        success: true,
        data: toCampaignDetailDto(created.campaign, counts),
      };
    }

    logger.info(
      {
        campaignId: created.campaign.id,
        adminUserId: input.adminUserId,
        status: created.campaign.status,
      },
      "waitlist_campaign_created",
    );

    return {
      success: true,
      data: toCampaignDetailDto(created.campaign, emptyCounts()),
    };
  }

  async startCampaign(campaignId: string): Promise<{
    success: true;
    data: {
      id: string;
      status: LaunchCampaign["status"];
      recipientCount: number;
      startedAt: string | null;
      alreadyStarted: boolean;
    };
  }> {
    const now = this.now();
    const existing = await this.repository.findCampaignById(campaignId);
    if (!existing) {
      throw new AppError("Campaign not found.", {
        statusCode: 404,
        code: ErrorCodes.WAITLIST_CAMPAIGN_NOT_FOUND,
      });
    }
    if (now.getTime() < resolveWaitlistLaunchAt().getTime()) {
      throw this.campaignNotYetLaunchedError();
    }

    const result = await this.repository.startCampaign({
      campaignId,
      now,
    });
    if (result.outcome === "NOT_FOUND") {
      throw new AppError("Campaign not found.", {
        statusCode: 404,
        code: ErrorCodes.WAITLIST_CAMPAIGN_NOT_FOUND,
      });
    }
    if (result.outcome === "BEFORE_LAUNCH") {
      throw this.campaignNotYetLaunchedError();
    }

    if (result.recipientCount > 0) {
      await this.processDueCampaignRecipients();
    }
    const refreshed = await this.repository.findCampaignById(campaignId);

    logger.info(
      {
        campaignId: result.campaign.id,
        status: refreshed?.status ?? result.campaign.status,
        recipientCount: result.recipientCount,
        alreadyStarted: result.outcome === "ALREADY_STARTED",
      },
      "waitlist_campaign_started",
    );

    return {
      success: true,
      data: {
        id: result.campaign.id,
        status: refreshed?.status ?? result.campaign.status,
        recipientCount: result.recipientCount,
        startedAt:
          refreshed?.startedAt?.toISOString() ??
          result.campaign.startedAt?.toISOString() ??
          null,
        alreadyStarted: result.outcome === "ALREADY_STARTED",
      },
    };
  }

  private campaignNotYetLaunchedError(): AppError {
    return new AppError(
      "Launch campaigns cannot be started before January 13, 2027, 00:00:00 IST.",
      {
        statusCode: 409,
        code: ErrorCodes.WAITLIST_CAMPAIGN_NOT_YET_LAUNCHED,
      },
    );
  }

  async listCampaigns(query: WaitlistPaginationQuery): Promise<{
    success: true;
    data: {
      items: WaitlistCampaignSummaryDto[];
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    };
  }> {
    const result = await this.repository.listCampaigns(query.page, query.limit);
    return {
      success: true,
      data: {
        items: result.items.map((item) =>
          toCampaignSummaryDto(item.campaign, item.counts),
        ),
        page: query.page,
        limit: query.limit,
        total: result.total,
        totalPages: Math.max(1, Math.ceil(result.total / query.limit)),
      },
    };
  }

  async getCampaign(
    campaignId: string,
    query: WaitlistPaginationQuery,
  ): Promise<{
    success: true;
    data: {
      campaign: WaitlistCampaignDetailDto;
      recipients: {
        items: WaitlistCampaignRecipientDto[];
        page: number;
        limit: number;
        total: number;
        totalPages: number;
      };
    };
  }> {
    const campaign = await this.repository.findCampaignById(campaignId);
    if (!campaign) {
      throw new AppError("Campaign not found.", {
        statusCode: 404,
        code: ErrorCodes.WAITLIST_CAMPAIGN_NOT_FOUND,
      });
    }
    const [counts, recipients] = await Promise.all([
      this.repository.getCampaignCounts(campaignId),
      this.repository.listCampaignRecipients(campaignId, query.page, query.limit),
    ]);

    return {
      success: true,
      data: {
        campaign: toCampaignDetailDto(campaign, counts),
        recipients: {
          items: recipients.items.map(toRecipientDto),
          page: query.page,
          limit: query.limit,
          total: recipients.total,
          totalPages: Math.max(1, Math.ceil(recipients.total / query.limit)),
        },
      },
    };
  }

  async retryFailedCampaignRecipients(campaignId: string): Promise<{
    success: true;
    data: {
      id: string;
      status: LaunchCampaign["status"];
      recipientCount: number;
      requeuedCount: number;
    };
  }> {
    const result = await this.repository.retryFailedCampaignRecipients({
      campaignId,
      now: this.now(),
    });
    if (result.outcome === "NOT_FOUND") {
      throw new AppError("Campaign not found.", {
        statusCode: 404,
        code: ErrorCodes.WAITLIST_CAMPAIGN_NOT_FOUND,
      });
    }

    if (result.requeuedCount > 0) {
      await this.processDueCampaignRecipients();
    }
    const refreshed = await this.repository.findCampaignById(campaignId);
    logger.info(
      {
        campaignId: result.campaign.id,
        status: refreshed?.status ?? result.campaign.status,
        requeuedCount: result.requeuedCount,
      },
      "waitlist_campaign_failed_recipients_retried",
    );

    return {
      success: true,
      data: {
        id: result.campaign.id,
        status: refreshed?.status ?? result.campaign.status,
        recipientCount: result.recipientCount,
        requeuedCount: result.requeuedCount,
      },
    };
  }
}

export const waitlistCampaignService = new WaitlistCampaignService();

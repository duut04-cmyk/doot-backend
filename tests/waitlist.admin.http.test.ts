import express, { type Express } from "express";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { ErrorCodes } from "../src/core/errors/error-codes.js";
import { createAuthenticateMiddleware } from "../src/core/middleware/authenticate.js";
import { errorHandlerMiddleware } from "../src/core/middleware/error-handler.js";
import { requestIdMiddleware } from "../src/core/middleware/request-id.js";
import { generateAccessToken } from "../src/modules/auth/auth.crypto.js";
import { WaitlistAdminController } from "../src/modules/waitlist/waitlist.admin.controller.js";
import { createWaitlistAdminRouter } from "../src/modules/waitlist/waitlist.admin.routes.js";
import { WaitlistAdminService } from "../src/modules/waitlist/waitlist.admin.service.js";
import { WaitlistCampaignController } from "../src/modules/waitlist/waitlist.campaign.controller.js";
import { WaitlistCampaignService } from "../src/modules/waitlist/waitlist.campaign.service.js";
import type { WaitlistReadinessService } from "../src/modules/waitlist/waitlist.readiness.js";
import { WaitlistSettingsService } from "../src/modules/waitlist/waitlist.settings.service.js";
import { InMemoryAuthRepository } from "./helpers/in-memory-auth-repository.js";
import {
  InMemoryWaitlistAdminRepository,
  makeWaitlistRegistrationRecord,
} from "./helpers/in-memory-waitlist-admin-repository.js";
import { InMemoryWaitlistCampaignRepository } from "./helpers/in-memory-waitlist-campaign-repository.js";
import { InMemoryRuntimeSettingsRepository } from "./helpers/in-memory-runtime-settings-repository.js";

describe("Admin waitlist APIs", () => {
  let authRepo: InMemoryAuthRepository;
  let adminRepo: InMemoryWaitlistAdminRepository;
  let settingsRepo: InMemoryRuntimeSettingsRepository;
  let adminToken: string;
  let customerToken: string;
  let app: Express;
  let readinessSnapshot: Awaited<ReturnType<WaitlistReadinessService["getSnapshot"]>>;

  beforeEach(async () => {
    authRepo = new InMemoryAuthRepository();
    adminRepo = new InMemoryWaitlistAdminRepository();
    settingsRepo = new InMemoryRuntimeSettingsRepository();

    const admin = await authRepo.createUser({
      name: "Admin",
      email: "waitlist-admin@example.com",
      passwordHash: "hash",
      emailVerified: true,
    });
    admin.role = "ADMIN";
    adminToken = generateAccessToken(admin.id);

    const customer = await authRepo.createUser({
      name: "Customer",
      email: "waitlist-customer@example.com",
      passwordHash: "hash",
      emailVerified: true,
    });
    customer.role = "CUSTOMER";
    customerToken = generateAccessToken(customer.id);

    const snapshotNow = new Date("2027-01-14T12:00:00.000Z");
    const adminService = new WaitlistAdminService(adminRepo, () => snapshotNow);
    readinessSnapshot = {
      status: "ready",
      checkedAt: "2027-01-14T12:00:00.000Z",
      launchMode: false,
      http: { live: true },
      database: {
        reachable: true,
        authSchemaReady: true,
        waitlistSchemaReady: true,
      },
      directEmailDelivery: {
        mode: "direct",
        provider: "resend",
      },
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
          pendingCount: 1,
          oldestPendingAt: "2027-01-14T10:00:00.000Z",
          oldestPendingAgeSeconds: 7200,
          failedCount: 0,
          staleSendingCount: 0,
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
        },
        campaignRecipients: {
          pendingCount: 0,
          oldestPendingAt: null,
          oldestPendingAgeSeconds: null,
          failedCount: 0,
          staleSendingCount: 0,
        },
      },
      blockingReasons: [],
      warnings: ["campaign_worker_disabled_optional"],
    };
    const readinessService = {
      getSnapshot: async () => readinessSnapshot,
    } as unknown as WaitlistReadinessService;
    const campaignRepo = new InMemoryWaitlistCampaignRepository(
      adminRepo.registrations,
    );
    const campaignService = new WaitlistCampaignService(
      campaignRepo,
      () => snapshotNow,
    );

    app = express();
    app.use(express.json());
    app.use(requestIdMiddleware);
    app.use(
      "/api/v1/admin/waitlist",
      createWaitlistAdminRouter({
        adminController: new WaitlistAdminController(
          adminService,
          readinessService,
          new WaitlistSettingsService(settingsRepo),
        ),
        campaignController: new WaitlistCampaignController(campaignService),
        authenticateMiddleware: createAuthenticateMiddleware(authRepo),
      }),
    );
    app.use(errorHandlerMiddleware);
  });

  function seedRecords() {
    const newest = makeWaitlistRegistrationRecord({
      name: "Alice Newest",
      email: "alice@example.com",
      registeredAt: new Date("2026-12-20T10:00:00.000Z"),
      status: "REGISTERED",
      eligibilityStatus: "ELIGIBLE",
      confirmationEmailStatus: "SENT",
      confirmationEmailAttempts: 1,
      confirmationEmailSentAt: new Date("2026-12-20T10:01:00.000Z"),
    });
    const middle = makeWaitlistRegistrationRecord({
      name: "Carol Middle",
      email: "carol@sample.org",
      registeredAt: new Date("2026-12-10T10:00:00.000Z"),
      status: "REGISTERED",
      eligibilityStatus: "ELIGIBLE",
      confirmationEmailStatus: "PENDING",
      confirmationEmailAttempts: 0,
      confirmationEmailNextAttemptAt: new Date("2026-12-10T10:00:00.000Z"),
    });
    const oldest = makeWaitlistRegistrationRecord({
      name: "Bob Oldest",
      email: "bob@example.com",
      registeredAt: new Date("2026-12-01T10:00:00.000Z"),
      status: "UNSUBSCRIBED",
      eligibilityStatus: "INELIGIBLE",
      confirmationEmailStatus: "FAILED",
      confirmationEmailAttempts: 5,
      confirmationEmailErrorCode: "EMAIL_DELIVERY_FAILED",
      confirmationEmailErrorMessage: "Delivery failed",
    });
    adminRepo.registrations.push(newest, middle, oldest);
    return { newest, middle, oldest };
  }

  it("rejects unauthenticated and non-admin requests while allowing ADMIN", async () => {
    const noAuthList = await request(app).get("/api/v1/admin/waitlist");
    expect(noAuthList.status).toBe(401);
    expect(noAuthList.body.error.code).toBe(ErrorCodes.UNAUTHORIZED);

    const noAuthSettings = await request(app).get("/api/v1/admin/waitlist/settings");
    expect(noAuthSettings.status).toBe(401);
    const customerSettings = await request(app)
      .get("/api/v1/admin/waitlist/settings")
      .set("Authorization", `Bearer ${customerToken}`);
    expect(customerSettings.status).toBe(403);
    const customerSettingsPatch = await request(app)
      .patch("/api/v1/admin/waitlist/settings")
      .set("Authorization", `Bearer ${customerToken}`)
      .send({ registrationEnabled: false });
    expect(customerSettingsPatch.status).toBe(403);
    const adminSettings = await request(app)
      .get("/api/v1/admin/waitlist/settings")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(adminSettings.status).toBe(200);
    expect(adminSettings.body.data).toMatchObject({
      registrationEnabled: true,
      confirmationEmailsEnabled: true,
    });

    const customerList = await request(app)
      .get("/api/v1/admin/waitlist")
      .set("Authorization", `Bearer ${customerToken}`);
    expect(customerList.status).toBe(403);
    expect(customerList.body.error.code).toBe(ErrorCodes.FORBIDDEN);

    const customerStats = await request(app)
      .get("/api/v1/admin/waitlist/stats")
      .set("Authorization", `Bearer ${customerToken}`);
    expect(customerStats.status).toBe(403);

    const recoveryId = "00000000-0000-4000-8000-000000000123";
    const noAuthRecovery = await request(app).post(
      `/api/v1/admin/waitlist/${recoveryId}/recover-confirmation-email`,
    );
    expect(noAuthRecovery.status).toBe(401);
    const customerRecovery = await request(app)
      .post(`/api/v1/admin/waitlist/${recoveryId}/recover-confirmation-email`)
      .set("Authorization", `Bearer ${customerToken}`);
    expect(customerRecovery.status).toBe(403);
    const adminRecoveryNotFound = await request(app)
      .post(`/api/v1/admin/waitlist/${recoveryId}/recover-confirmation-email`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(adminRecoveryNotFound.status).toBe(404);
    expect(adminRecoveryNotFound.body.error.code).toBe(
      ErrorCodes.WAITLIST_REGISTRATION_NOT_FOUND,
    );

    const noAuthCampaign = await request(app).post("/api/v1/admin/waitlist/campaigns");
    expect(noAuthCampaign.status).toBe(401);

    const customerCampaign = await request(app)
      .get("/api/v1/admin/waitlist/campaigns")
      .set("Authorization", `Bearer ${customerToken}`);
    expect(customerCampaign.status).toBe(403);

    const adminList = await request(app)
      .get("/api/v1/admin/waitlist")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(adminList.status).toBe(200);
    expect(adminList.body.success).toBe(true);

    const adminCampaignList = await request(app)
      .get("/api/v1/admin/waitlist/campaigns")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(adminCampaignList.status).toBe(200);
    expect(adminCampaignList.body.data.items).toEqual([]);
  });

  it("lists registrations newest-first with bounded pagination and restricted fields", async () => {
    const { newest, oldest } = seedRecords();

    const page1 = await request(app)
      .get("/api/v1/admin/waitlist?page=1&limit=2")
      .set("Authorization", `Bearer ${adminToken}`);

    expect(page1.status).toBe(200);
    expect(page1.body.data).toMatchObject({
      page: 1,
      limit: 2,
      total: 3,
      totalPages: 2,
    });
    expect(page1.body.data.items).toHaveLength(2);
    expect(page1.body.data.items[0]).toMatchObject({
      id: newest.id,
      name: "Alice Newest",
      email: "alice@example.com",
      registeredAt: "2026-12-20T10:00:00.000Z",
      status: "REGISTERED",
      eligibilityStatus: "ELIGIBLE",
      confirmationEmailStatus: "SENT",
      confirmationEmailDisplayState: "SENT",
      confirmationEmailAutoRolloutEligible: false,
      confirmationEmailAttempts: 1,
      confirmationEmailSentAt: "2026-12-20T10:01:00.000Z",
    });
    expect(Object.keys(page1.body.data.items[0]).sort()).toEqual(
      [
        "confirmationEmailAttempts",
        "confirmationEmailAutoRolloutEligible",
        "confirmationEmailDeliveryStatus",
        "confirmationEmailDisplayState",
        "confirmationEmailSentAt",
        "confirmationEmailStatus",
        "eligibilityStatus",
        "email",
        "id",
        "name",
        "registeredAt",
        "status",
      ].sort(),
    );

    const page2 = await request(app)
      .get("/api/v1/admin/waitlist?page=2&limit=2")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(page2.body.data.items).toHaveLength(1);
    expect(page2.body.data.items[0].id).toBe(oldest.id);

    const tooLarge = await request(app)
      .get("/api/v1/admin/waitlist?limit=101")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(tooLarge.status).toBe(400);
    expect(tooLarge.body.error.code).toBe(ErrorCodes.VALIDATION_ERROR);
  });

  it("supports search and status, eligibility, confirmation, and date-range filters", async () => {
    const { newest, middle, oldest } = seedRecords();

    const searchEmail = await request(app)
      .get("/api/v1/admin/waitlist?search=SAMPLE.ORG")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(searchEmail.status).toBe(200);
    expect(searchEmail.body.data.items.map((item: { id: string }) => item.id)).toEqual([
      middle.id,
    ]);

    const searchName = await request(app)
      .get("/api/v1/admin/waitlist?search=bob")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(searchName.body.data.items.map((item: { id: string }) => item.id)).toEqual([
      oldest.id,
    ]);

    const status = await request(app)
      .get("/api/v1/admin/waitlist?status=UNSUBSCRIBED")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(status.body.data.items.map((item: { id: string }) => item.id)).toEqual([
      oldest.id,
    ]);

    const eligibility = await request(app)
      .get("/api/v1/admin/waitlist?eligibilityStatus=ELIGIBLE")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(eligibility.body.data.total).toBe(2);

    const confirmation = await request(app)
      .get("/api/v1/admin/waitlist?confirmationEmailStatus=FAILED")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(confirmation.body.data.items.map((item: { id: string }) => item.id)).toEqual(
      [oldest.id],
    );

    const range = await request(app)
      .get(
        `/api/v1/admin/waitlist?from=${encodeURIComponent("2026-12-10T10:00:00.000Z")}&to=${encodeURIComponent("2026-12-20T10:00:00.000Z")}`,
      )
      .set("Authorization", `Bearer ${adminToken}`);
    expect(range.body.data.total).toBe(2);
    expect(range.body.data.items.map((item: { id: string }) => item.id)).toEqual([
      newest.id,
      middle.id,
    ]);

    const invalidRange = await request(app)
      .get(
        `/api/v1/admin/waitlist?from=${encodeURIComponent("2026-12-21T10:00:00.000Z")}&to=${encodeURIComponent("2026-12-20T10:00:00.000Z")}`,
      )
      .set("Authorization", `Bearer ${adminToken}`);
    expect(invalidRange.status).toBe(400);

    const invalidEnum = await request(app)
      .get("/api/v1/admin/waitlist?status=DELETED")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(invalidEnum.status).toBe(400);
  });

  it("returns safe registration detail and safe not-found errors", async () => {
    const record = makeWaitlistRegistrationRecord({
      name: "Detail User",
      email: "detail@example.com",
      source: "LANDING_PAGE",
      status: "REGISTERED",
      eligibilityStatus: "ELIGIBLE",
      confirmationEmailStatus: "FAILED",
      confirmationEmailAttempts: 3,
      confirmationEmailLastAttemptAt: new Date("2026-12-20T11:00:00.000Z"),
      confirmationEmailErrorCode: "EMAIL_DELIVERY_FAILED",
      confirmationEmailErrorMessage: "Safe last error",
      confirmationEmailClaimToken: "secret-claim-token-must-not-leak",
      confirmationEmailProviderMessageId: "internal-provider-id",
    });
    adminRepo.registrations.push(record);

    const response = await request(app)
      .get(`/api/v1/admin/waitlist/${record.id}`)
      .set("Authorization", `Bearer ${adminToken}`);

    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      id: record.id,
      name: "Detail User",
      email: "detail@example.com",
      source: "LANDING_PAGE",
      registeredAt: "2026-12-15T10:00:00.000Z",
      status: "REGISTERED",
      eligibilityStatus: "ELIGIBLE",
      promotionStartsAt: "2027-01-12T18:30:00.000Z",
      promotionEndsAt: "2027-04-12T18:30:00.000Z",
      promotionPolicyStatus: "CURRENT_POLICY",
      confirmationEmailStatus: "FAILED",
      confirmationEmailDisplayState: "FAILED",
      confirmationEmailAutoRolloutEligible: false,
      confirmationEmailFailureClassification: "RETRYABLE",
      confirmationEmailAttempts: 3,
      confirmationEmailMaxAttempts: 5,
      confirmationEmailLastAttemptAt: "2026-12-20T11:00:00.000Z",
      confirmationEmailSentAt: null,
      confirmationEmailNextAttemptAt: null,
      confirmationEmailProviderMessageId: "internal-provider-id",
      confirmationEmailErrorCode: "EMAIL_DELIVERY_FAILED",
      confirmationEmailErrorMessage: "Safe last error",
    });
    expect(JSON.stringify(response.body)).not.toContain("secret-claim-token");

    const missing = await request(app)
      .get("/api/v1/admin/waitlist/00000000-0000-4000-8000-000000000000")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe(ErrorCodes.WAITLIST_REGISTRATION_NOT_FOUND);

    const invalid = await request(app)
      .get("/api/v1/admin/waitlist/not-a-uuid")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(invalid.status).toBe(400);
  });

  it("returns ADMIN-protected direct-delivery and independent campaign readiness without sensitive internals", async () => {
    const noAuth = await request(app).get("/api/v1/admin/waitlist/worker-readiness");
    expect(noAuth.status).toBe(401);

    const customer = await request(app)
      .get("/api/v1/admin/waitlist/worker-readiness")
      .set("Authorization", `Bearer ${customerToken}`);
    expect(customer.status).toBe(403);

    const response = await request(app)
      .get("/api/v1/admin/waitlist/worker-readiness")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ success: true, data: readinessSnapshot });
    expect(response.body.data.directEmailDelivery).toEqual({
      mode: "direct",
      provider: "resend",
    });
    expect(response.body.data.workers.campaign.state).toBe("disabled");
    expect(response.body.data.workers).not.toHaveProperty("confirmationEmail");
    expect(response.body.data.blockingReasons).toEqual([]);
    expect(JSON.stringify(response.body)).not.toContain("claimToken");
    expect(JSON.stringify(response.body)).not.toContain("providerMessageId");
    expect(JSON.stringify(response.body)).not.toContain("example.com");
  });

  it("lists unmatched webhook events for ADMIN only with safe identifying fields", async () => {
    const unmatchedId = "00000000-0000-4000-8000-000000000123";
    adminRepo.unmatchedDeliveryEvents = [
      {
        id: unmatchedId,
        eventType: "email.delivered",
        providerEmailId: "provider_unmatched_safe",
        occurredAt: new Date("2027-01-15T10:00:00.000Z"),
        receivedAt: new Date("2027-01-15T10:00:01.000Z"),
      },
    ];
    const noAuth = await request(app).get(
      "/api/v1/admin/waitlist/webhook-events/unmatched",
    );
    expect(noAuth.status).toBe(401);
    const customer = await request(app)
      .get("/api/v1/admin/waitlist/webhook-events/unmatched")
      .set("Authorization", `Bearer ${customerToken}`);
    expect(customer.status).toBe(403);
    const response = await request(app)
      .get("/api/v1/admin/waitlist/webhook-events/unmatched?page=1&limit=10")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      success: true,
      data: {
        items: [
          {
            id: unmatchedId,
            eventType: "email.delivered",
            providerEmailId: "provider_unmatched_safe",
            occurredAt: "2027-01-15T10:00:00.000Z",
            receivedAt: "2027-01-15T10:00:01.000Z",
          },
        ],
        page: 1,
        limit: 10,
        total: 1,
        totalPages: 1,
      },
    });
    const tooLarge = await request(app)
      .get("/api/v1/admin/waitlist/webhook-events/unmatched?limit=101")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(tooLarge.status).toBe(400);
  });

  it("returns explicit reconciliation state for ambiguous delivery failures", async () => {
    const record = makeWaitlistRegistrationRecord({
      email: "reconciliation@example.com",
      confirmationEmailStatus: "FAILED",
      confirmationEmailAttempts: 1,
      confirmationEmailErrorCode: "EMAIL_DELIVERY_TIMEOUT_AMBIGUOUS",
      confirmationEmailErrorMessage: "Timed out; reconciliation required.",
      confirmationEmailProviderMessageId: "provider_msg_safe",
    });
    adminRepo.registrations.push(record);

    const detail = await request(app)
      .get(`/api/v1/admin/waitlist/${record.id}`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(detail.status).toBe(200);
    expect(detail.body.data).toMatchObject({
      confirmationEmailStatus: "FAILED",
      confirmationEmailDisplayState: "RECONCILIATION_REQUIRED",
      confirmationEmailFailureClassification: "AMBIGUOUS",
      confirmationEmailProviderMessageId: "provider_msg_safe",
    });

    const list = await request(app)
      .get("/api/v1/admin/waitlist")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(list.body.data.items[0]).toMatchObject({
      confirmationEmailStatus: "FAILED",
      confirmationEmailDisplayState: "RECONCILIATION_REQUIRED",
    });
  });

  it("returns historical stored promotion windows with an explicit non-current classification", async () => {
    const record = makeWaitlistRegistrationRecord({
      name: "Historical User",
      email: "historical@example.com",
      source: "WAITLIST_PAGE",
      status: "REGISTERED",
      eligibilityStatus: "ELIGIBLE",
      registeredAt: new Date("2026-12-15T10:00:00.000Z"),
      promotionStartsAt: new Date("2026-12-31T18:30:00.000Z"),
      promotionEndsAt: new Date("2027-03-31T18:30:00.000Z"),
    });
    adminRepo.registrations.push(record);

    const response = await request(app)
      .get(`/api/v1/admin/waitlist/${record.id}`)
      .set("Authorization", `Bearer ${adminToken}`);

    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      id: record.id,
      promotionStartsAt: "2026-12-31T18:30:00.000Z",
      promotionEndsAt: "2027-03-31T18:30:00.000Z",
      promotionPolicyStatus: "HISTORICAL_STORED",
    });
  });

  it("returns consistent point-in-time aggregate statistics", async () => {
    adminRepo.registrations.push(
      makeWaitlistRegistrationRecord({
        email: "eligible-sent@example.com",
        registeredAt: new Date("2026-12-15T10:00:00.000Z"),
        status: "REGISTERED",
        eligibilityStatus: "ELIGIBLE",
        confirmationEmailStatus: "SENT",
      }),
      makeWaitlistRegistrationRecord({
        email: "eligible-pending@example.com",
        registeredAt: new Date("2026-12-16T10:00:00.000Z"),
        status: "REGISTERED",
        eligibilityStatus: "ELIGIBLE",
        confirmationEmailStatus: "PENDING",
      }),
      makeWaitlistRegistrationRecord({
        email: "eligible-sending@example.com",
        registeredAt: new Date("2026-12-17T10:00:00.000Z"),
        status: "REGISTERED",
        eligibilityStatus: "ELIGIBLE",
        confirmationEmailStatus: "SENDING",
      }),
      makeWaitlistRegistrationRecord({
        email: "unsubscribed-failed@example.com",
        registeredAt: new Date("2026-12-18T10:00:00.000Z"),
        status: "UNSUBSCRIBED",
        eligibilityStatus: "ELIGIBLE",
        confirmationEmailStatus: "FAILED",
      }),
      makeWaitlistRegistrationRecord({
        email: "ineligible-failed@example.com",
        registeredAt: new Date("2026-12-19T10:00:00.000Z"),
        status: "REGISTERED",
        eligibilityStatus: "INELIGIBLE",
        confirmationEmailStatus: "FAILED",
      }),
      makeWaitlistRegistrationRecord({
        email: "after-cutoff@example.com",
        registeredAt: new Date("2027-01-12T18:29:59.001Z"),
        status: "REGISTERED",
        eligibilityStatus: "ELIGIBLE",
        confirmationEmailStatus: "PENDING",
      }),
    );

    const response = await request(app)
      .get("/api/v1/admin/waitlist/stats")
      .set("Authorization", `Bearer ${adminToken}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      success: true,
      data: {
        totalRegistrations: 6,
        eligibleRegistrations: 5,
        ineligibleRegistrations: 1,
        afterCutoffRegistrations: 1,
        unsubscribedRegistrations: 1,
        confirmationEmailPending: 2,
        confirmationEmailSending: 1,
        confirmationEmailSent: 1,
        confirmationEmailFailed: 2,
        snapshotAt: "2027-01-14T12:00:00.000Z",
      },
    });
    const data = response.body.data;
    expect(
      data.confirmationEmailPending +
        data.confirmationEmailSending +
        data.confirmationEmailSent +
        data.confirmationEmailFailed,
    ).toBe(data.totalRegistrations);
  });

  it("deletes a registration for ADMIN and rejects invalid, missing, or campaign-linked deletions", async () => {
    const { newest, middle } = seedRecords();

    const noAuth = await request(app).delete(`/api/v1/admin/waitlist/${newest.id}`);
    expect(noAuth.status).toBe(401);

    const customer = await request(app)
      .delete(`/api/v1/admin/waitlist/${newest.id}`)
      .set("Authorization", `Bearer ${customerToken}`);
    expect(customer.status).toBe(403);

    const invalid = await request(app)
      .delete("/api/v1/admin/waitlist/not-a-uuid")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(invalid.status).toBe(400);

    const linked = await request(app)
      .delete(`/api/v1/admin/waitlist/${middle.id}`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(linked.status).toBe(200);

    adminRepo.campaignLinkedRegistrationIds.add(newest.id);
    const blocked = await request(app)
      .delete(`/api/v1/admin/waitlist/${newest.id}`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe(
      ErrorCodes.WAITLIST_REGISTRATION_HAS_CAMPAIGN_RECIPIENTS,
    );
    expect(blocked.body.error.message).toMatch(/launch campaign/i);
    expect(adminRepo.registrations.some((record) => record.id === newest.id)).toBe(
      true,
    );

    const missing = await request(app)
      .delete("/api/v1/admin/waitlist/00000000-0000-4000-8000-000000000000")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe(ErrorCodes.WAITLIST_REGISTRATION_NOT_FOUND);
  });

  it("persists authenticated admin operational settings and rejects stale or unknown payloads", async () => {
    const admin = await authRepo.findUserByEmail("waitlist-admin@example.com");
    expect(admin).not.toBeNull();

    const patched = await request(app)
      .patch("/api/v1/admin/waitlist/settings")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        registrationEnabled: false,
        confirmationEmailsEnabled: false,
        expectedVersions: { registrationEnabled: 0, confirmationEmailsEnabled: 0 },
      });
    expect(patched.status).toBe(200);
    expect(patched.body.success).toBe(true);
    expect(patched.body.data).toMatchObject({
      registrationEnabled: false,
      confirmationEmailsEnabled: false,
      versions: { registrationEnabled: 1, confirmationEmailsEnabled: 1 },
      audit: { outcome: "updated" },
    });
    expect(patched.body.data.states.registrationEnabled).toMatchObject({
      value: false,
      source: "database",
      version: 1,
      restartRequired: false,
    });
    expect(settingsRepo.auditLogs).toHaveLength(1);
    expect(settingsRepo.auditLogs[0]).toMatchObject({
      adminUserId: admin!.id,
      action: "PLATFORM_RUNTIME_SETTING_UPDATED",
      resourceType: "PLATFORM_RUNTIME_SETTING",
    });

    const readBack = await request(app)
      .get("/api/v1/admin/waitlist/settings")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(readBack.status).toBe(200);
    expect(readBack.body.data).toMatchObject({
      registrationEnabled: false,
      confirmationEmailsEnabled: false,
    });

    const stale = await request(app)
      .patch("/api/v1/admin/waitlist/settings")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        registrationEnabled: true,
        expectedVersions: { registrationEnabled: 0 },
      });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe(ErrorCodes.CONFLICT);

    const unknownField = await request(app)
      .patch("/api/v1/admin/waitlist/settings")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ registrationEnabled: true, secret: "must-not-pass" });
    expect(unknownField.status).toBe(400);

    const empty = await request(app)
      .patch("/api/v1/admin/waitlist/settings")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({});
    expect(empty.status).toBe(400);

    const persisted = await request(app)
      .get("/api/v1/admin/waitlist/settings")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(persisted.body.data).toMatchObject({
      registrationEnabled: false,
      confirmationEmailsEnabled: false,
    });
  });
});

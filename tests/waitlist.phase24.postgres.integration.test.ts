/**
 * PostgreSQL integration tests for the Phase 24 waitlist architecture:
 * - persisted admin operational settings (registration / confirmation email toggles)
 * - direct registration persistence and admin-disabled confirmation email state
 * - immediate admin-triggered campaign delivery without a background worker
 *
 * Requires TEST_DATABASE_URL -> doot_pg_concurrency_test on localhost only.
 */
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { tryPostgresConcurrencyTestDatabaseUrl } from "./helpers/postgres-concurrency-test-database.js";

const rawTestDatabaseUrl = process.env.TEST_DATABASE_URL;
const validatedTestDatabaseUrl =
  tryPostgresConcurrencyTestDatabaseUrl(rawTestDatabaseUrl);
if (validatedTestDatabaseUrl) {
  process.env.DATABASE_URL = validatedTestDatabaseUrl;
  process.env.DIRECT_URL = validatedTestDatabaseUrl;
  process.env.NODE_ENV = "test";
}

const describePg = validatedTestDatabaseUrl ? describe : describe.skip;

describePg("Phase 24 waitlist architecture (PostgreSQL integration)", () => {
  const TEST_DATABASE_URL = validatedTestDatabaseUrl!;
  let prisma: PrismaClient;
  let disconnectDatabase: typeof import("../src/config/database.js").disconnectDatabase;
  let CampaignServiceClass: typeof import("../src/modules/waitlist/waitlist.campaign.service.js").WaitlistCampaignService;
  let campaignRepository: InstanceType<
    typeof import("../src/modules/waitlist/waitlist.campaign.repository.js").PrismaWaitlistCampaignRepository
  >;
  let SettingsServiceClass: typeof import("../src/modules/waitlist/waitlist.settings.service.js").WaitlistSettingsService;
  let settingsService: InstanceType<
    typeof import("../src/modules/waitlist/waitlist.settings.service.js").WaitlistSettingsService
  >;
  let WaitlistServiceClass: typeof import("../src/modules/waitlist/waitlist.service.js").WaitlistService;
  let adminRepository: InstanceType<
    typeof import("../src/modules/waitlist/waitlist.admin.repository.js").PrismaWaitlistAdminRepository
  >;
  let registrationRepository: InstanceType<
    typeof import("../src/modules/waitlist/waitlist.registration.repository.js").PrismaWaitlistRegistrationRepository
  >;
  let AdminServiceClass: typeof import("../src/modules/waitlist/waitlist.admin.service.js").WaitlistAdminService;
  let DirectDeliveryClass: typeof import("../src/modules/waitlist/waitlist.direct-email.service.js").WaitlistDirectConfirmationEmailDelivery;
  let settingsKeys: readonly import("@prisma/client").PlatformRuntimeSettingKey[];
  const createdCampaignIds: string[] = [];
  const createdRegistrationEmails: string[] = [];
  const createdUserIds: string[] = [];

  beforeAll(async () => {
    const databaseMod = await import("../src/config/database.js");
    disconnectDatabase = databaseMod.disconnectDatabase;
    await disconnectDatabase();

    prisma = new PrismaClient({
      datasources: { db: { url: TEST_DATABASE_URL } },
    });
    await prisma.$connect();

    const campaignRepoMod =
      await import("../src/modules/waitlist/waitlist.campaign.repository.js");
    campaignRepository = new campaignRepoMod.PrismaWaitlistCampaignRepository();
    const campaignServiceMod =
      await import("../src/modules/waitlist/waitlist.campaign.service.js");
    CampaignServiceClass = campaignServiceMod.WaitlistCampaignService;

    const runtimeRepoMod =
      await import("../src/modules/runtime-settings/runtime-settings.repository.js");
    const settingsMod =
      await import("../src/modules/waitlist/waitlist.settings.service.js");
    SettingsServiceClass = settingsMod.WaitlistSettingsService;
    settingsKeys = settingsMod.WAITLIST_OPERATIONAL_SETTING_KEYS;
    settingsService = new SettingsServiceClass(
      new runtimeRepoMod.PrismaRuntimeSettingsRepository(),
    );

    const registrationRepoMod =
      await import("../src/modules/waitlist/waitlist.registration.repository.js");
    registrationRepository =
      new registrationRepoMod.PrismaWaitlistRegistrationRepository();
    const waitlistServiceMod =
      await import("../src/modules/waitlist/waitlist.service.js");
    WaitlistServiceClass = waitlistServiceMod.WaitlistService;
    const adminRepoMod =
      await import("../src/modules/waitlist/waitlist.admin.repository.js");
    adminRepository = new adminRepoMod.PrismaWaitlistAdminRepository();
    const adminServiceMod =
      await import("../src/modules/waitlist/waitlist.admin.service.js");
    AdminServiceClass = adminServiceMod.WaitlistAdminService;
    const directDeliveryMod =
      await import("../src/modules/waitlist/waitlist.direct-email.service.js");
    DirectDeliveryClass = directDeliveryMod.WaitlistDirectConfirmationEmailDelivery;
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.$disconnect();
    }
    await disconnectDatabase?.();
  });

  beforeEach(async () => {
    if (!prisma) return;
    await prisma.platformRuntimeSetting.deleteMany({
      where: { key: { in: [...settingsKeys] } },
    });
  });

  afterEach(async () => {
    if (!prisma) return;
    const campaignIds = createdCampaignIds.splice(0);
    const emails = createdRegistrationEmails.splice(0);
    const userIds = createdUserIds.splice(0);
    if (campaignIds.length > 0) {
      await prisma.launchCampaign.deleteMany({ where: { id: { in: campaignIds } } });
    }
    if (userIds.length > 0) {
      await prisma.adminAuditLog.deleteMany({
        where: { adminUserId: { in: userIds } },
      });
    }
    await prisma.platformRuntimeSetting.deleteMany({
      where: { key: { in: [...settingsKeys] } },
    });
    if (emails.length > 0) {
      await prisma.waitlistRegistration.deleteMany({
        where: { email: { in: emails } },
      });
    }
    if (userIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
  });

  async function seedEligibleRegistration(suffix: string) {
    const email = `pg-phase24-${suffix}-${randomUUID()}@doot.test`;
    createdRegistrationEmails.push(email);
    return prisma.waitlistRegistration.create({
      data: {
        email,
        name: "PG Phase 24 Recipient",
        eligibilityStatus: "ELIGIBLE",
        registeredAt: new Date("2026-12-20T00:00:00.000Z"),
        promotionStartsAt: new Date("2027-01-01T00:00:00.000Z"),
        promotionEndsAt: new Date("2027-04-12T18:29:59.000Z"),
        confirmationEmailStatus: "PENDING",
        confirmationEmailNextAttemptAt: new Date("2026-12-20T00:00:00.000Z"),
      },
    });
  }

  async function seedAdmin() {
    const admin = await prisma.user.create({
      data: {
        name: "PG Phase 24 Admin",
        email: `pg-phase24-admin-${randomUUID()}@doot.test`,
        role: "ADMIN",
      },
    });
    createdUserIds.push(admin.id);
    return admin;
  }

  async function seedCampaignAndAdmin() {
    const admin = await seedAdmin();
    const suffix = randomUUID();
    const created = await campaignRepository.createCampaign({
      campaignKey: `pg-phase24-campaign-${suffix}`,
      name: "PG Phase 24 Campaign",
      subject: "Doot launches January 13, 2027",
      body: "PG integration campaign body",
      createdByUserId: admin.id,
      createdAt: new Date("2027-01-14T10:00:00.000Z"),
    });
    if (created.outcome !== "CREATED") throw new Error("expected created campaign");
    createdCampaignIds.push(created.campaign.id);
    return created.campaign.id;
  }

  it("rejects concurrent starts before launch without changing state", async () => {
    await seedEligibleRegistration("before-launch");
    const campaignId = await seedCampaignAndAdmin();
    const beforeLaunch = new Date("2027-01-12T18:29:59.000Z");

    const results = await Promise.all([
      campaignRepository.startCampaign({ campaignId, now: beforeLaunch }),
      campaignRepository.startCampaign({ campaignId, now: beforeLaunch }),
    ]);
    expect(results.map((result) => result.outcome)).toEqual([
      "BEFORE_LAUNCH",
      "BEFORE_LAUNCH",
    ]);
    const campaign = await prisma.launchCampaign.findUniqueOrThrow({
      where: { id: campaignId },
    });
    expect(campaign).toMatchObject({ status: "QUEUED", startedAt: null });
    expect(await prisma.launchCampaignRecipient.count({ where: { campaignId } })).toBe(
      0,
    );
  });

  it("snapshots and delivers immediately with exactly one send per recipient under concurrent start", async () => {
    const first = await seedEligibleRegistration("concurrent-one");
    const second = await seedEligibleRegistration("concurrent-two");
    const campaignId = await seedCampaignAndAdmin();
    const launchAt = new Date("2027-01-14T10:00:00.000Z");
    const send = vi.fn(async () => ({
      providerMessageId: `pg-campaign-${randomUUID()}`,
    }));
    const service = new CampaignServiceClass(campaignRepository, () => launchAt, {
      sendWaitlistCampaignEmail: send,
    });

    const results = await Promise.all([
      service.startCampaign(campaignId),
      service.startCampaign(campaignId),
    ]);

    expect(results.map((result) => result.data.alreadyStarted).sort()).toEqual([
      false,
      true,
    ]);
    expect(results.every((result) => result.data.recipientCount === 2)).toBe(true);
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls.map(([input]) => input.to).sort()).toEqual(
      [first.email, second.email].sort(),
    );

    const campaign = await prisma.launchCampaign.findUniqueOrThrow({
      where: { id: campaignId },
    });
    expect(campaign).toMatchObject({ status: "COMPLETED", startedAt: launchAt });
    expect(campaign.completedAt).not.toBeNull();

    const recipients = await prisma.launchCampaignRecipient.findMany({
      where: { campaignId },
      orderBy: { id: "asc" },
    });
    expect(recipients).toHaveLength(2);
    expect(recipients.every((row) => row.status === "SENT" && row.attempts === 1)).toBe(
      true,
    );
    expect(new Set(recipients.map((row) => row.waitlistRegistrationId)).size).toBe(2);

    const replay = await service.startCampaign(campaignId);
    expect(replay.data).toMatchObject({
      id: campaignId,
      status: "COMPLETED",
      recipientCount: 2,
      alreadyStarted: true,
    });
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("persists failed campaign recipients and retries them immediately without resending sent recipients", async () => {
    await seedEligibleRegistration("retry");
    const campaignId = await seedCampaignAndAdmin();
    const now = new Date("2027-01-14T10:00:00.000Z");
    const send = vi
      .fn()
      .mockRejectedValueOnce(new Error("provider down"))
      .mockResolvedValueOnce({ providerMessageId: "pg-retry-provider-msg" });
    const service = new CampaignServiceClass(campaignRepository, () => now, {
      sendWaitlistCampaignEmail: send,
    });

    const started = await service.startCampaign(campaignId);
    expect(started.data).toMatchObject({
      id: campaignId,
      status: "COMPLETED_WITH_FAILURES",
      recipientCount: 1,
    });
    const failed = await prisma.launchCampaignRecipient.findFirstOrThrow({
      where: { campaignId },
    });
    expect(failed).toMatchObject({
      status: "FAILED",
      attempts: 1,
      failureCode: "WAITLIST_CAMPAIGN_EMAIL_SEND_FAILED",
    });
    expect(failed.providerMessageId).toBeNull();

    const retried = await service.retryFailedCampaignRecipients(campaignId);
    expect(retried.data).toMatchObject({
      id: campaignId,
      status: "COMPLETED",
      recipientCount: 1,
      requeuedCount: 1,
    });
    expect(send).toHaveBeenCalledTimes(2);
    const sent = await prisma.launchCampaignRecipient.findUniqueOrThrow({
      where: { id: failed.id },
    });
    expect(sent).toMatchObject({
      status: "SENT",
      attempts: 1,
      providerMessageId: "pg-retry-provider-msg",
      failureCode: null,
      failureMessage: null,
    });
  });

  it("completes a zero-recipient campaign immediately", async () => {
    await prisma.waitlistRegistration.deleteMany({
      where: {
        status: "REGISTERED",
        eligibilityStatus: "ELIGIBLE",
        email: { startsWith: "pg-phase24-" },
      },
    });
    const campaignId = await seedCampaignAndAdmin();
    const send = vi.fn();
    const launchAt = new Date("2027-01-14T10:00:00.000Z");
    const service = new CampaignServiceClass(campaignRepository, () => launchAt, {
      sendWaitlistCampaignEmail: send,
    });

    const started = await service.startCampaign(campaignId);
    expect(started.data).toMatchObject({
      id: campaignId,
      status: "COMPLETED",
      recipientCount: 0,
      alreadyStarted: false,
    });
    expect(send).not.toHaveBeenCalled();
    const campaign = await prisma.launchCampaign.findUniqueOrThrow({
      where: { id: campaignId },
    });
    expect(campaign).toMatchObject({ status: "COMPLETED", startedAt: launchAt });
  });

  it("persists admin waitlist settings, rejects stale versions, and writes an audit entry", async () => {
    const admin = await seedAdmin();
    expect(await settingsService.getSettings()).toEqual({
      registrationEnabled: true,
      confirmationEmailsEnabled: true,
    });

    const updated = await settingsService.patchSettings({
      adminUserId: admin.id,
      requestId: `pg-req-${randomUUID()}`,
      body: { registrationEnabled: false, confirmationEmailsEnabled: false },
    });
    expect(updated.states.registrationEnabled).toMatchObject({
      value: false,
      source: "database",
      version: 1,
    });
    expect(updated.states.confirmationEmailsEnabled).toMatchObject({
      value: false,
      source: "database",
      version: 1,
    });
    expect(updated.audit.outcome).toBe("updated");
    expect(updated.audit.changes).toHaveLength(2);

    const rows = await prisma.platformRuntimeSetting.findMany({
      where: { key: { in: [...settingsKeys] } },
      orderBy: { key: "asc" },
    });
    expect(rows).toHaveLength(2);
    expect(rows.every((row) => row.intValue === 0 && row.version === 1)).toBe(true);
    expect(rows.every((row) => row.updatedByUserId === admin.id)).toBe(true);

    const audits = await prisma.adminAuditLog.findMany({
      where: { adminUserId: admin.id, resourceType: "PLATFORM_RUNTIME_SETTING" },
    });
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({
      action: "PLATFORM_RUNTIME_SETTING_UPDATED",
      resourceId: "00000000-0000-4000-8000-0000000000a0",
    });

    await expect(
      settingsService.patchSettings({
        adminUserId: admin.id,
        requestId: `pg-req-${randomUUID()}`,
        body: {
          registrationEnabled: true,
          expectedVersions: { registrationEnabled: 0 },
        },
      }),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect((await settingsService.getSettings()).registrationEnabled).toBe(false);

    const reopened = await settingsService.patchSettings({
      adminUserId: admin.id,
      requestId: `pg-req-${randomUUID()}`,
      body: {
        registrationEnabled: true,
        expectedVersions: { registrationEnabled: 1 },
      },
    });
    expect(reopened.states.registrationEnabled).toMatchObject({
      value: true,
      version: 2,
    });
    expect(reopened.states.confirmationEmailsEnabled).toMatchObject({
      value: false,
      version: 1,
    });
    expect(
      await prisma.platformRuntimeSetting.findUniqueOrThrow({
        where: { key: "WAITLIST_REGISTRATION_ENABLED" },
      }),
    ).toMatchObject({ intValue: 1, version: 2 });
  });

  it("applies persisted admin controls to public registration: closed rejects, email-disabled saves without sending", async () => {
    const admin = await seedAdmin();
    const now = new Date("2026-12-15T10:00:00.000Z");
    const send = vi.fn(async () => ({ providerMessageId: "must-not-send" }));
    const directDelivery = { deliverForRegistration: send };

    await settingsService.patchSettings({
      adminUserId: admin.id,
      requestId: `pg-req-${randomUUID()}`,
      body: { registrationEnabled: false },
    });
    const closedService = new WaitlistServiceClass(
      registrationRepository,
      () => now,
      settingsService,
      directDelivery,
    );
    const closedEmail = `pg-phase24-closed-${randomUUID()}@doot.test`;
    createdRegistrationEmails.push(closedEmail);
    await expect(
      closedService.register({ name: "Closed User", email: closedEmail }),
    ).rejects.toMatchObject({
      statusCode: 410,
      code: "WAITLIST_REGISTRATION_CLOSED",
    });
    expect(
      await prisma.waitlistRegistration.findUnique({ where: { email: closedEmail } }),
    ).toBeNull();
    expect(send).not.toHaveBeenCalled();

    await settingsService.patchSettings({
      adminUserId: admin.id,
      requestId: `pg-req-${randomUUID()}`,
      body: {
        registrationEnabled: true,
        confirmationEmailsEnabled: false,
        expectedVersions: { registrationEnabled: 1, confirmationEmailsEnabled: 0 },
      },
    });
    const emailDisabledService = new WaitlistServiceClass(
      registrationRepository,
      () => now,
      settingsService,
      directDelivery,
    );
    const pausedEmail = `pg-phase24-paused-${randomUUID()}@doot.test`;
    createdRegistrationEmails.push(pausedEmail);
    const result = await emailDisabledService.register({
      name: "Paused Email User",
      email: pausedEmail,
    });
    expect(result.data).toEqual({
      status: "REGISTERED",
      confirmationEmail: "NOT_SENT",
    });
    expect(send).not.toHaveBeenCalled();
    const row = await prisma.waitlistRegistration.findUniqueOrThrow({
      where: { email: pausedEmail },
    });
    expect(row).toMatchObject({
      status: "REGISTERED",
      confirmationEmailStatus: "FAILED",
      confirmationEmailAttempts: 0,
      confirmationEmailErrorCode: "WAITLIST_CONFIRMATION_EMAIL_ADMIN_DISABLED",
    });
    expect(row.confirmationEmailFirstSubmittedAt).toBeNull();
    expect(row.confirmationEmailPayloadFingerprint).toBeNull();

    const retryReset = await adminRepository.retryFailedConfirmationEmail(
      row.id,
      new Date("2026-12-15T10:05:00.000Z"),
    );
    expect(retryReset.outcome).toBe("RETRIED");
    const resetRow = await prisma.waitlistRegistration.findUniqueOrThrow({
      where: { id: row.id },
    });
    expect(resetRow).toMatchObject({
      confirmationEmailStatus: "PENDING",
      confirmationEmailAttempts: 0,
      confirmationEmailErrorCode: null,
      confirmationEmailErrorMessage: null,
    });
  });

  it("allows only one concurrent recovery attempt for a stale pre-submission claim and sends once", async () => {
    const seeded = await seedEligibleRegistration("recovery-concurrent");
    const staleAt = new Date("2026-12-15T09:00:00.000Z");
    const now = new Date("2026-12-15T10:00:00.000Z");
    await prisma.waitlistRegistration.update({
      where: { id: seeded.id },
      data: {
        confirmationEmailStatus: "SENDING",
        confirmationEmailAttempts: 1,
        confirmationEmailLastAttemptAt: staleAt,
        confirmationEmailClaimToken: "stale-pre-submission-claim",
        confirmationEmailErrorCode: "WAITLIST_CONFIRMATION_EMAIL_CLAIM_PENDING",
        confirmationEmailFirstSubmittedAt: null,
        confirmationEmailPayloadFingerprint: null,
        updatedAt: staleAt,
      },
    });
    const admin = await seedAdmin();
    const send = vi.fn(async () => ({ providerMessageId: "pg-recovery-msg-1" }));
    const delivery = new DirectDeliveryClass(
      registrationRepository,
      { sendWaitlistConfirmationEmail: send },
      () => now,
    );
    const service = new AdminServiceClass(adminRepository, () => now, delivery);

    const results = await Promise.allSettled([
      service.recoverConfirmationEmail(seeded.id, admin.id),
      service.recoverConfirmationEmail(seeded.id, admin.id),
    ]);
    const fulfilled = results.filter(
      (
        result,
      ): result is PromiseFulfilledResult<
        Awaited<ReturnType<typeof service.recoverConfirmationEmail>>
      > => result.status === "fulfilled",
    );
    const rejected = results.filter(
      (result): result is PromiseRejectedResult => result.status === "rejected",
    );
    expect(fulfilled).toHaveLength(1);
    expect(fulfilled[0]!.value.data).toMatchObject({
      confirmationEmailStatus: "SENT",
      recoveryOutcome: "DELIVERY_ATTEMPTED",
    });
    expect(rejected).toHaveLength(1);
    expect(rejected[0]!.reason).toMatchObject({
      statusCode: 409,
      code: "WAITLIST_CONFIRMATION_EMAIL_RECOVERY_IN_PROGRESS",
    });
    expect(send).toHaveBeenCalledTimes(1);

    const row = await prisma.waitlistRegistration.findUniqueOrThrow({
      where: { id: seeded.id },
    });
    expect(row).toMatchObject({
      confirmationEmailStatus: "SENT",
      confirmationEmailAttempts: 2,
      confirmationEmailProviderMessageId: "pg-recovery-msg-1",
      confirmationEmailClaimToken: null,
    });
  });

  it("marks a stale post-submission SENDING row ambiguous once under concurrent recovery without sending", async () => {
    const seeded = await seedEligibleRegistration("recovery-ambiguous");
    const staleAt = new Date("2026-12-15T09:00:00.000Z");
    const now = new Date("2026-12-15T10:00:00.000Z");
    await prisma.waitlistRegistration.update({
      where: { id: seeded.id },
      data: {
        confirmationEmailStatus: "SENDING",
        confirmationEmailAttempts: 1,
        confirmationEmailLastAttemptAt: staleAt,
        confirmationEmailClaimToken: "stale-post-submission-claim",
        confirmationEmailErrorCode:
          "WAITLIST_CONFIRMATION_EMAIL_SUBMISSION_IN_PROGRESS",
        confirmationEmailFirstSubmittedAt: staleAt,
        confirmationEmailPayloadFingerprint: "f".repeat(64),
        updatedAt: staleAt,
      },
    });
    const admin = await seedAdmin();
    const send = vi.fn(async () => ({ providerMessageId: "must-not-send" }));
    const delivery = new DirectDeliveryClass(
      registrationRepository,
      { sendWaitlistConfirmationEmail: send },
      () => now,
    );
    const service = new AdminServiceClass(adminRepository, () => now, delivery);

    const results = await Promise.allSettled([
      service.recoverConfirmationEmail(seeded.id, admin.id),
      service.recoverConfirmationEmail(seeded.id, admin.id),
    ]);
    const fulfilled = results.filter(
      (
        result,
      ): result is PromiseFulfilledResult<
        Awaited<ReturnType<typeof service.recoverConfirmationEmail>>
      > => result.status === "fulfilled",
    );
    const rejected = results.filter(
      (result): result is PromiseRejectedResult => result.status === "rejected",
    );
    expect(fulfilled).toHaveLength(1);
    expect(fulfilled[0]!.value.data).toMatchObject({
      confirmationEmailStatus: "FAILED",
      confirmationEmailErrorCode: "EMAIL_DELIVERY_INTERRUPTED_AMBIGUOUS",
      recoveryOutcome: "AMBIGUOUS_MARKED",
      requeuedCount: 0,
    });
    expect(rejected).toHaveLength(1);
    expect(rejected[0]!.reason).toMatchObject({
      statusCode: 409,
      code: "WAITLIST_CONFIRMATION_EMAIL_RECOVERY_NOT_AVAILABLE",
    });
    expect(send).not.toHaveBeenCalled();

    const row = await prisma.waitlistRegistration.findUniqueOrThrow({
      where: { id: seeded.id },
    });
    expect(row).toMatchObject({
      confirmationEmailStatus: "FAILED",
      confirmationEmailErrorCode: "EMAIL_DELIVERY_INTERRUPTED_AMBIGUOUS",
      confirmationEmailClaimToken: null,
      confirmationEmailProviderMessageId: null,
    });
  });
});

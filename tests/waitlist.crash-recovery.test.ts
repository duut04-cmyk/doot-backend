import { describe, expect, it, vi } from "vitest";
import { ErrorCodes } from "../src/core/errors/error-codes.js";
import { WaitlistDirectConfirmationEmailDelivery } from "../src/modules/waitlist/waitlist.direct-email.service.js";
import { WaitlistAdminService } from "../src/modules/waitlist/waitlist.admin.service.js";
import { WaitlistService } from "../src/modules/waitlist/waitlist.service.js";
import { WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES } from "../src/modules/waitlist/waitlist.confirmation-email.failures.js";
import { buildWaitlistConfirmationFallbackFingerprint } from "../src/modules/waitlist/waitlist.confirmation-email.policy.js";
import {
  WAITLIST_CONFIRMATION_EMAIL_STALE_RECOVERY_MS,
  WAITLIST_CONFIRMATION_EMAIL_MAX_SAFE_RETRY_AGE_MS,
} from "../src/modules/waitlist/waitlist.confirmation-email.policy.js";
import {
  WAITLIST_PROMOTION_ENDS_AT_ISO,
  WAITLIST_PROMOTION_STARTS_AT_ISO,
} from "../src/modules/waitlist/waitlist.constants.js";
import {
  InMemoryWaitlistAdminRepository,
  makeWaitlistRegistrationRecord,
} from "./helpers/in-memory-waitlist-admin-repository.js";
import { InMemoryWaitlistRegistrationRepository } from "./helpers/in-memory-waitlist-registration-repository.js";

const NOW = new Date("2026-12-15T10:00:00.000Z");
const STALE = new Date(
  NOW.getTime() - WAITLIST_CONFIRMATION_EMAIL_STALE_RECOVERY_MS - 60_000,
);

function setup(
  senderResult: { providerMessageId: string | null } = {
    providerMessageId: "provider-recovery-msg-1",
  },
) {
  const registrationRepository = new InMemoryWaitlistRegistrationRepository();
  const adminRepository = new InMemoryWaitlistAdminRepository();
  const sendMock = vi.fn(async () => senderResult);
  const sender = { sendWaitlistConfirmationEmail: sendMock };
  const delivery = new WaitlistDirectConfirmationEmailDelivery(
    registrationRepository,
    sender,
    () => NOW,
  );
  const adminService = new WaitlistAdminService(adminRepository, () => NOW, delivery);
  const waitlistService = new WaitlistService(
    registrationRepository,
    () => NOW,
    undefined,
    delivery,
  );
  function seed(overrides: Parameters<typeof makeWaitlistRegistrationRecord>[0] = {}) {
    const record = makeWaitlistRegistrationRecord({
      registeredAt: new Date("2026-12-15T09:00:00.000Z"),
      promotionStartsAt: new Date(WAITLIST_PROMOTION_STARTS_AT_ISO),
      promotionEndsAt: new Date(WAITLIST_PROMOTION_ENDS_AT_ISO),
      ...overrides,
    });
    registrationRepository.registrations.set(record.email, record);
    adminRepository.registrations.push(record);
    return record;
  }
  return {
    registrationRepository,
    adminRepository,
    sendMock,
    delivery,
    adminService,
    waitlistService,
    seed,
  };
}

describe("Phase 27 direct confirmation crash recovery", () => {
  it("recovers a registration committed before any send attempt (crash window 1) exactly once", async () => {
    const { adminService, sendMock, seed } = setup();
    const record = seed({
      confirmationEmailStatus: "PENDING",
      confirmationEmailAttempts: 0,
      confirmationEmailNextAttemptAt: new Date("2026-12-15T09:00:00.000Z"),
      confirmationEmailErrorCode: null,
      confirmationEmailFirstSubmittedAt: null,
      confirmationEmailPayloadFingerprint: null,
      updatedAt: STALE,
    });

    const before = await adminService.getRegistration(record.id);
    expect(before.data.confirmationEmailCanRecover).toBe(true);
    expect(before.data.confirmationEmailCanRetry).toBe(false);
    expect(before.data.confirmationEmailDisplayState).toBe("PENDING");

    const recovered = await adminService.recoverConfirmationEmail(record.id, "admin-1");
    expect(recovered.data).toMatchObject({
      id: record.id,
      confirmationEmailStatus: "SENT",
      confirmationEmailAttempts: 1,
      confirmationEmailErrorCode: null,
      recoveryOutcome: "DELIVERY_ATTEMPTED",
      requeuedCount: 1,
    });
    expect(sendMock).toHaveBeenCalledTimes(1);
    expect(record.confirmationEmailProviderMessageId).toBe("provider-recovery-msg-1");

    await expect(
      adminService.recoverConfirmationEmail(record.id, "admin-1"),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: ErrorCodes.WAITLIST_CONFIRMATION_EMAIL_RECOVERY_NOT_AVAILABLE,
    });
    expect(sendMock).toHaveBeenCalledTimes(1);
  });

  it("refuses recovery while a recent PENDING or SENDING attempt may still be active", async () => {
    const pending = setup();
    const pendingRecord = pending.seed({
      confirmationEmailStatus: "PENDING",
      confirmationEmailAttempts: 0,
      updatedAt: new Date(NOW.getTime() - 30_000),
    });
    await expect(
      pending.adminService.recoverConfirmationEmail(pendingRecord.id, "admin-1"),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: ErrorCodes.WAITLIST_CONFIRMATION_EMAIL_RECOVERY_IN_PROGRESS,
    });
    expect(pending.sendMock).not.toHaveBeenCalled();

    const sending = setup();
    const sendingRecord = sending.seed({
      confirmationEmailStatus: "SENDING",
      confirmationEmailAttempts: 1,
      confirmationEmailClaimToken: "claim-token",
      confirmationEmailLastAttemptAt: new Date(NOW.getTime() - 30_000),
      confirmationEmailErrorCode: "WAITLIST_CONFIRMATION_EMAIL_CLAIM_PENDING",
    });
    await expect(
      sending.adminService.recoverConfirmationEmail(sendingRecord.id, "admin-1"),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: ErrorCodes.WAITLIST_CONFIRMATION_EMAIL_RECOVERY_IN_PROGRESS,
    });
    expect(sending.sendMock).not.toHaveBeenCalled();
  });

  it("resets a stale pre-submission SENDING claim without calling the provider during recovery, then delivers once", async () => {
    const { adminService, sendMock, seed } = setup();
    const record = seed({
      confirmationEmailStatus: "SENDING",
      confirmationEmailAttempts: 1,
      confirmationEmailClaimToken: "stale-claim-token",
      confirmationEmailLastAttemptAt: STALE,
      confirmationEmailErrorCode: "WAITLIST_CONFIRMATION_EMAIL_CLAIM_PENDING",
      confirmationEmailFirstSubmittedAt: null,
      confirmationEmailPayloadFingerprint: null,
      updatedAt: STALE,
    });

    const recovered = await adminService.recoverConfirmationEmail(record.id, "admin-1");
    expect(recovered.data).toMatchObject({
      id: record.id,
      confirmationEmailStatus: "SENT",
      confirmationEmailAttempts: 2,
      confirmationEmailErrorCode: null,
      recoveryOutcome: "DELIVERY_ATTEMPTED",
    });
    expect(sendMock).toHaveBeenCalledTimes(1);
  });

  it("marks a stale post-submission SENDING row ambiguous without resending, and requires reconciliation", async () => {
    const { adminService, sendMock, seed } = setup();
    const record = seed({
      confirmationEmailStatus: "SENDING",
      confirmationEmailAttempts: 1,
      confirmationEmailClaimToken: "stale-claim-token",
      confirmationEmailLastAttemptAt: STALE,
      confirmationEmailErrorCode: "WAITLIST_CONFIRMATION_EMAIL_SUBMISSION_IN_PROGRESS",
      confirmationEmailFirstSubmittedAt: STALE,
      confirmationEmailPayloadFingerprint: "a".repeat(64),
      updatedAt: STALE,
    });

    const marked = await adminService.recoverConfirmationEmail(record.id, "admin-1");
    expect(marked.data).toMatchObject({
      id: record.id,
      confirmationEmailStatus: "FAILED",
      confirmationEmailErrorCode:
        WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.INTERRUPTED_AMBIGUOUS,
      recoveryOutcome: "AMBIGUOUS_MARKED",
      requeuedCount: 0,
    });
    expect(sendMock).not.toHaveBeenCalled();
    expect(record.confirmationEmailClaimToken).toBeNull();

    const detail = await adminService.getRegistration(record.id);
    expect(detail.data.confirmationEmailCanRetry).toBe(false);
    expect(detail.data.confirmationEmailCanRecover).toBe(false);
    expect(detail.data.confirmationEmailDisplayState).toBe("RECONCILIATION_REQUIRED");

    await expect(adminService.retryConfirmationEmail(record.id)).rejects.toMatchObject({
      statusCode: 409,
      code: ErrorCodes.WAITLIST_CONFIRMATION_EMAIL_RECONCILIATION_REQUIRED,
    });
    expect(sendMock).not.toHaveBeenCalled();

    const resolved = await adminService.resolveReconciliation(record.id, "admin-1", {
      action: "CONFIRM_PROVIDER_ACCEPTED",
      reason: "Provider dashboard confirms the message was accepted.",
      providerMessageId: "provider-confirmed-msg-9",
    });
    expect(resolved.data.registration).toMatchObject({
      id: record.id,
      confirmationEmailStatus: "SENT",
      confirmationEmailProviderMessageId: "provider-confirmed-msg-9",
    });
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("allows retry only after reconciliation confirms the provider did not accept an ambiguous interrupted attempt", async () => {
    const { adminService, sendMock, seed } = setup();
    const registrationId = "00000000-0000-4000-8000-000000000777";
    const record = seed({
      id: registrationId,
      name: "Recovery Retry User",
      email: "recovery-retry@example.com",
      confirmationEmailStatus: "SENDING",
      confirmationEmailAttempts: 1,
      confirmationEmailClaimToken: "stale-claim",
      confirmationEmailLastAttemptAt: STALE,
      confirmationEmailErrorCode: "WAITLIST_CONFIRMATION_EMAIL_SUBMISSION_IN_PROGRESS",
      confirmationEmailFirstSubmittedAt: new Date(NOW.getTime() - 60_000),
      confirmationEmailPayloadFingerprint: buildWaitlistConfirmationFallbackFingerprint(
        {
          registrationId,
          to: "recovery-retry@example.com",
          recipientName: "Recovery Retry User",
          eligibilityStatus: "ELIGIBLE",
          promotionStartsAt: new Date(WAITLIST_PROMOTION_STARTS_AT_ISO),
          promotionEndsAt: new Date(WAITLIST_PROMOTION_ENDS_AT_ISO),
        },
      ),
      updatedAt: STALE,
    });
    await adminService.recoverConfirmationEmail(record.id, "admin-1");
    await expect(
      adminService.resolveReconciliation(record.id, "admin-1", {
        action: "CONFIRM_PROVIDER_ACCEPTED",
        reason: "No provider message ID available.",
      }),
    ).rejects.toMatchObject({
      statusCode: 400,
      code: ErrorCodes.WAITLIST_CONFIRMATION_EMAIL_RECONCILIATION_EVIDENCE_REQUIRED,
    });

    await adminService.resolveReconciliation(record.id, "admin-1", {
      action: "CONFIRM_NOT_ACCEPTED",
      reason: "Provider dashboard and logs confirm no message was accepted.",
    });
    expect(record.confirmationEmailErrorCode).toBe(
      WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.NOT_ACCEPTED_CONFIRMED,
    );

    const retried = await adminService.retryConfirmationEmail(record.id);
    expect(retried.data).toMatchObject({
      confirmationEmailStatus: "SENT",
      requeuedCount: 1,
    });
    expect(sendMock).toHaveBeenCalledTimes(1);
  });

  it("persists ambiguity when provider accepted but SENT persistence failed, preserving provider message ID", async () => {
    const { registrationRepository, seed, delivery, adminService, sendMock } = setup();
    const record = seed({
      confirmationEmailStatus: "PENDING",
      confirmationEmailAttempts: 0,
      confirmationEmailNextAttemptAt: new Date("2026-12-15T09:00:00.000Z"),
    });
    const originalMarkSent =
      registrationRepository.markConfirmationEmailSent.bind(registrationRepository);
    registrationRepository.markConfirmationEmailSent = async (input) => {
      if (input.id === record.id) {
        throw new Error("simulated SENT persistence failure");
      }
      return originalMarkSent(input);
    };

    const outcome = await delivery.deliverForRegistration(record);
    expect(outcome).toBe("RECONCILIATION_REQUIRED");
    expect(sendMock).toHaveBeenCalledTimes(1);
    expect(record).toMatchObject({
      confirmationEmailStatus: "FAILED",
      confirmationEmailErrorCode:
        WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.ACCEPTED_PERSISTENCE_FAILED,
      confirmationEmailProviderMessageId: "provider-recovery-msg-1",
    });

    const detail = await adminService.getRegistration(record.id);
    expect(detail.data.confirmationEmailDisplayState).toBe("RECONCILIATION_REQUIRED");
    expect(detail.data.confirmationEmailCanRetry).toBe(false);
    expect(detail.data.confirmationEmailProviderMessageId).toBe(
      "provider-recovery-msg-1",
    );

    const resolved = await adminService.resolveReconciliation(record.id, "admin-1", {
      action: "CONFIRM_PROVIDER_ACCEPTED",
      reason: "Provider acceptance was observed before persistence failed.",
    });
    expect(resolved.data.registration.confirmationEmailStatus).toBe("SENT");
    expect(sendMock).toHaveBeenCalledTimes(1);
  });

  it("marks stale SENDING ambiguous when SENT persistence and failure fallback both fail", async () => {
    const { registrationRepository, seed, delivery, adminService, sendMock } = setup();
    const record = seed({
      confirmationEmailStatus: "PENDING",
      confirmationEmailAttempts: 0,
      confirmationEmailNextAttemptAt: new Date("2026-12-15T09:00:00.000Z"),
    });
    registrationRepository.markConfirmationEmailSent = async () => {
      throw new Error("simulated database outage on SENT");
    };
    registrationRepository.markConfirmationEmailFailed = async () => {
      throw new Error("simulated database outage on FAILED fallback");
    };

    const directOutcome = await delivery.deliverForRegistration(record);
    expect(directOutcome).toBe("RECONCILIATION_REQUIRED");
    expect(record.confirmationEmailStatus).toBe("SENDING");
    expect(record.confirmationEmailErrorCode).toBe(
      "WAITLIST_CONFIRMATION_EMAIL_SUBMISSION_IN_PROGRESS",
    );
    expect(record.confirmationEmailProviderMessageId).toBeNull();

    record.confirmationEmailLastAttemptAt = STALE;
    record.updatedAt = STALE;
    const marked = await adminService.recoverConfirmationEmail(record.id, "admin-1");
    expect(marked.data).toMatchObject({
      confirmationEmailStatus: "FAILED",
      confirmationEmailErrorCode:
        WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.INTERRUPTED_AMBIGUOUS,
      recoveryOutcome: "AMBIGUOUS_MARKED",
      requeuedCount: 0,
    });
    expect(sendMock).toHaveBeenCalledTimes(1);
  });

  it("keeps SENT rows immutable when the client never received the response, and duplicate registration sends nothing", async () => {
    const { waitlistService, adminService, sendMock, seed, delivery } = setup();
    const record = seed({
      email: "delivered@example.com",
      name: "Delivered User",
      confirmationEmailStatus: "PENDING",
      confirmationEmailAttempts: 0,
      confirmationEmailNextAttemptAt: null,
    });

    // Complete delivery first, representing a response lost after DB commit.
    const direct = await delivery.deliverForRegistration(record);
    expect(direct).toBe("ACCEPTED");
    expect(sendMock).toHaveBeenCalledTimes(1);
    expect(record.confirmationEmailStatus).toBe("SENT");

    const duplicate = await waitlistService.register({
      name: "Delivered User",
      email: "delivered@example.com",
    });
    expect(duplicate.data).toEqual({
      status: "ALREADY_REGISTERED",
      confirmationEmail: "NOT_SENT",
    });
    expect(sendMock).toHaveBeenCalledTimes(1);

    await expect(
      adminService.recoverConfirmationEmail(record.id, "admin-1"),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: ErrorCodes.WAITLIST_CONFIRMATION_EMAIL_RECOVERY_NOT_AVAILABLE,
    });
    expect(sendMock).toHaveBeenCalledTimes(1);
  });

  it("blocks concurrent recovery attempts so only one provider attempt is made", async () => {
    const { adminService, sendMock, seed } = setup();
    const record = seed({
      confirmationEmailStatus: "PENDING",
      confirmationEmailAttempts: 0,
      confirmationEmailNextAttemptAt: new Date("2026-12-15T09:00:00.000Z"),
      updatedAt: STALE,
    });

    const results = await Promise.allSettled([
      adminService.recoverConfirmationEmail(record.id, "admin-1"),
      adminService.recoverConfirmationEmail(record.id, "admin-2"),
    ]);
    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0]).toMatchObject({
      reason: {
        statusCode: 409,
        code: ErrorCodes.WAITLIST_CONFIRMATION_EMAIL_RECOVERY_IN_PROGRESS,
      },
    });
    expect(sendMock).toHaveBeenCalledTimes(1);
  });

  it("marks legacy PENDING rows with attempts but no submission identity for owner review instead of sending", async () => {
    const { adminService, sendMock, seed } = setup();
    const record = seed({
      confirmationEmailStatus: "PENDING",
      confirmationEmailAttempts: 1,
      confirmationEmailFirstSubmittedAt: null,
      confirmationEmailPayloadFingerprint: null,
      updatedAt: STALE,
    });
    const result = await adminService.recoverConfirmationEmail(record.id, "admin-1");
    expect(result.data).toMatchObject({
      confirmationEmailStatus: "FAILED",
      confirmationEmailErrorCode:
        WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.LEGACY_REVIEW_REQUIRED,
      recoveryOutcome: "ACTION_REQUIRED_MARKED",
      requeuedCount: 0,
    });
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("marks PENDING rows whose safe retry window expired for owner review", async () => {
    const { adminService, sendMock, seed } = setup();
    const old = new Date(
      NOW.getTime() - WAITLIST_CONFIRMATION_EMAIL_MAX_SAFE_RETRY_AGE_MS - 60_000,
    );
    const record = seed({
      confirmationEmailStatus: "PENDING",
      confirmationEmailAttempts: 0,
      confirmationEmailFirstSubmittedAt: old,
      confirmationEmailPayloadFingerprint: "c".repeat(64),
      updatedAt: STALE,
    });
    const result = await adminService.recoverConfirmationEmail(record.id, "admin-1");
    expect(result.data).toMatchObject({
      confirmationEmailStatus: "FAILED",
      confirmationEmailErrorCode:
        WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.IDEMPOTENCY_WINDOW_EXPIRED,
      recoveryOutcome: "ACTION_REQUIRED_MARKED",
    });
    expect(sendMock).not.toHaveBeenCalled();
  });
});

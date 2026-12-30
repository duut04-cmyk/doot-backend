import { describe, expect, it, vi } from "vitest";
import { WaitlistAdminService } from "../src/modules/waitlist/waitlist.admin.service.js";
import {
  InMemoryWaitlistAdminRepository,
  makeWaitlistRegistrationRecord,
} from "./helpers/in-memory-waitlist-admin-repository.js";

const NOW = new Date("2027-01-14T10:00:00.000Z");

describe("Phase 24 admin confirmation-email retry", () => {
  it("permits and immediately delivers an admin-disabled failed confirmation email", async () => {
    const repository = new InMemoryWaitlistAdminRepository();
    const record = makeWaitlistRegistrationRecord({
      confirmationEmailStatus: "FAILED",
      confirmationEmailAttempts: 0,
      confirmationEmailErrorCode: "WAITLIST_CONFIRMATION_EMAIL_ADMIN_DISABLED",
      confirmationEmailErrorMessage: "Admin disabled confirmation emails.",
      confirmationEmailFirstSubmittedAt: null,
      confirmationEmailPayloadFingerprint: null,
    });
    repository.registrations.push(record);
    const deliverForRegistrationId = vi.fn(async (registrationId: string) => {
      const target = repository.registrations.find(
        (item) => item.id === registrationId,
      );
      if (target) {
        target.confirmationEmailStatus = "SENT";
        target.confirmationEmailAttempts = 1;
        target.confirmationEmailSentAt = NOW;
        target.confirmationEmailErrorCode = null;
        target.confirmationEmailErrorMessage = null;
      }
      return "ACCEPTED" as const;
    });
    const service = new WaitlistAdminService(repository, () => NOW, {
      deliverForRegistrationId,
    });

    const detail = await service.getRegistration(record.id);
    expect(detail.data.confirmationEmailCanRetry).toBe(true);
    expect(detail.data.confirmationEmailMaxAttempts).toBe(5);

    const result = await service.retryConfirmationEmail(record.id);
    expect(deliverForRegistrationId).toHaveBeenCalledTimes(1);
    expect(deliverForRegistrationId).toHaveBeenCalledWith(record.id);
    expect(result.data).toMatchObject({
      id: record.id,
      confirmationEmailStatus: "SENT",
      confirmationEmailAttempts: 1,
      requeuedCount: 1,
    });
  });

  it("does not deliver when a failed email requires reconciliation or is not failed", async () => {
    const repository = new InMemoryWaitlistAdminRepository();
    const ambiguous = makeWaitlistRegistrationRecord({
      confirmationEmailStatus: "FAILED",
      confirmationEmailErrorCode: "EMAIL_DELIVERY_TIMEOUT_AMBIGUOUS",
    });
    const sent = makeWaitlistRegistrationRecord({
      confirmationEmailStatus: "SENT",
      confirmationEmailAttempts: 1,
    });
    repository.registrations.push(ambiguous, sent);
    const deliverForRegistrationId = vi.fn(async () => "ACCEPTED" as const);
    const service = new WaitlistAdminService(repository, () => NOW, {
      deliverForRegistrationId,
    });

    const ambiguousDetail = await service.getRegistration(ambiguous.id);
    expect(ambiguousDetail.data.confirmationEmailCanRetry).toBe(false);
    await expect(service.retryConfirmationEmail(ambiguous.id)).rejects.toMatchObject({
      statusCode: 409,
      code: "WAITLIST_CONFIRMATION_EMAIL_RECONCILIATION_REQUIRED",
    });
    await expect(service.retryConfirmationEmail(sent.id)).rejects.toMatchObject({
      statusCode: 409,
      code: "WAITLIST_CONFIRMATION_EMAIL_NOT_FAILED",
    });
    expect(deliverForRegistrationId).not.toHaveBeenCalled();
  });
});

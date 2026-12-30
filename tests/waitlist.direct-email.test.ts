import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { EmailDeliveryError } from "../src/infrastructure/email/email-delivery.error.js";
import type { WaitlistConfirmationEmailSender } from "../src/infrastructure/email/email.service.js";
import {
  WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES,
  isWaitlistConfirmationEmailAmbiguousErrorCode,
} from "../src/modules/waitlist/waitlist.confirmation-email.failures.js";
import {
  WAITLIST_PROMOTION_ENDS_AT_ISO,
  WAITLIST_PROMOTION_STARTS_AT_ISO,
} from "../src/modules/waitlist/waitlist.constants.js";
import { WaitlistAdminService } from "../src/modules/waitlist/waitlist.admin.service.js";
import { WaitlistController } from "../src/modules/waitlist/waitlist.controller.js";
import { WaitlistDirectConfirmationEmailDelivery } from "../src/modules/waitlist/waitlist.direct-email.service.js";
import { WaitlistService } from "../src/modules/waitlist/waitlist.service.js";
import { InMemoryWaitlistAdminRepository } from "./helpers/in-memory-waitlist-admin-repository.js";
import { InMemoryWaitlistRegistrationRepository } from "./helpers/in-memory-waitlist-registration-repository.js";

const NOW = new Date("2026-12-15T10:00:00.000Z");

type SendWaitlistConfirmationEmailInput = Parameters<
  WaitlistConfirmationEmailSender["sendWaitlistConfirmationEmail"]
>[0];

function makeSender(
  send: (
    input: SendWaitlistConfirmationEmailInput,
  ) => Promise<{ providerMessageId: string | null }> = async () => ({
    providerMessageId: "provider-direct-msg-123",
  }),
) {
  const sendMock = vi.fn(send);
  const sender: WaitlistConfirmationEmailSender = {
    sendWaitlistConfirmationEmail: sendMock,
  };
  return { sender, sendMock };
}

function makeHarness(
  options: {
    repository?: InMemoryWaitlistRegistrationRepository;
    send?: (
      input: SendWaitlistConfirmationEmailInput,
    ) => Promise<{ providerMessageId: string | null }>;
    now?: () => Date;
  } = {},
) {
  const repository = options.repository ?? new InMemoryWaitlistRegistrationRepository();
  const now = options.now ?? (() => NOW);
  const { sender, sendMock } = makeSender(options.send);
  const delivery = new WaitlistDirectConfirmationEmailDelivery(repository, sender, now);
  const service = new WaitlistService(repository, now, undefined, delivery);
  const app = createApp({
    waitlistController: new WaitlistController(service),
    exposeSwagger: false,
  });
  return { repository, sender, sendMock, delivery, service, app };
}

function postRegistration(
  app: ReturnType<typeof createApp>,
  email = "direct@example.com",
  name = "Direct User",
) {
  return request(app).post("/api/v1/waitlist").send({ name, email });
}

async function register(
  service: WaitlistService,
  email = "direct@example.com",
  name = "Direct User",
) {
  return service.register({ name, email, source: "WAITLIST_PAGE" });
}

describe("Phase 23C direct synchronous confirmation email delivery", () => {
  it("1. persists a valid registration and sends the confirmation email directly", async () => {
    const { app, repository, sendMock } = makeHarness();

    const response = await postRegistration(app);

    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      success: true,
      data: {
        status: "REGISTERED",
        confirmationEmail: "ACCEPTED",
      },
      message:
        "You're on the waitlist. Your confirmation email has been accepted for sending.",
    });
    expect(repository.registrations.size).toBe(1);
    const registration = repository.registrations.get("direct@example.com")!;
    expect(registration).toMatchObject({
      status: "REGISTERED",
      eligibilityStatus: "ELIGIBLE",
      confirmationEmailStatus: "SENT",
      confirmationEmailAttempts: 1,
      confirmationEmailProviderMessageId: "provider-direct-msg-123",
      confirmationEmailSentAt: NOW,
      confirmationEmailLastAttemptAt: NOW,
      confirmationEmailNextAttemptAt: null,
      confirmationEmailErrorCode: null,
      confirmationEmailErrorMessage: null,
    });
    expect(registration.confirmationEmailFirstSubmittedAt).toEqual(NOW);
    expect(registration.confirmationEmailPayloadFingerprint).toMatch(/^[0-9a-f]{64}$/);
    expect(sendMock).toHaveBeenCalledTimes(1);
    expect(sendMock).toHaveBeenCalledWith({
      to: "direct@example.com",
      recipientName: "Direct User",
      registrationId: registration.id,
      eligibilityStatus: "ELIGIBLE",
      promotionStartsAt: new Date(WAITLIST_PROMOTION_STARTS_AT_ISO),
      promotionEndsAt: new Date(WAITLIST_PROMOTION_ENDS_AT_ISO),
    });
  });

  it("2. calls the email sender only after registration persistence commits", async () => {
    const events: string[] = [];
    class OrderedRepository extends InMemoryWaitlistRegistrationRepository {
      override async createRegistration(
        input: Parameters<
          InMemoryWaitlistRegistrationRepository["createRegistration"]
        >[0],
      ) {
        const result = await super.createRegistration(input);
        events.push("registration_committed");
        return result;
      }
    }
    const repository = new OrderedRepository();
    const { app } = makeHarness({
      repository,
      send: async () => {
        events.push("provider_called");
        return { providerMessageId: "provider-ordered-1" };
      },
    });

    const response = await postRegistration(app, "ordered@example.com");

    expect(response.status).toBe(201);
    expect(events).toEqual(["registration_committed", "provider_called"]);
  });

  it("3. accepts a valid provider message ID and persists SENT with the provider ID", async () => {
    const { app, repository } = makeHarness({
      send: async () => ({ providerMessageId: "  provider_trimmed_123  " }),
    });

    const response = await postRegistration(app, "valid-id@example.com");

    expect(response.status).toBe(201);
    expect(response.body.data.confirmationEmail).toBe("ACCEPTED");
    expect(repository.registrations.get("valid-id@example.com")).toMatchObject({
      confirmationEmailStatus: "SENT",
      confirmationEmailAttempts: 1,
      confirmationEmailProviderMessageId: "provider_trimmed_123",
      confirmationEmailSentAt: NOW,
      confirmationEmailErrorCode: null,
    });
  });

  it("4. reports a definitive provider failure separately from successful registration", async () => {
    const { app, repository } = makeHarness({
      send: async () => {
        throw new EmailDeliveryError({
          message: "raw provider detail must not reach the client",
          classification: "PERMANENT",
          reason: "PERMANENT",
          providerStatus: 422,
          providerErrorName: "validation_error",
        });
      },
    });

    const response = await postRegistration(app, "permanent@example.com");

    expect(response.status).toBe(201);
    expect(response.body.success).toBe(true);
    expect(response.body.data).toEqual({
      status: "REGISTERED",
      confirmationEmail: "FAILED",
    });
    expect(JSON.stringify(response.body)).not.toContain("raw provider detail");
    expect(repository.registrations.get("permanent@example.com")).toMatchObject({
      status: "REGISTERED",
      confirmationEmailStatus: "FAILED",
      confirmationEmailAttempts: 1,
      confirmationEmailProviderMessageId: null,
      confirmationEmailSentAt: null,
      confirmationEmailErrorCode: WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.PERMANENT,
    });
  });

  it("5. treats a provider timeout as ambiguous and reconciliation-required", async () => {
    const { app, repository } = makeHarness({
      send: async () => {
        throw new EmailDeliveryError({
          message: "Email provider request timed out",
          classification: "AMBIGUOUS",
          reason: "TIMEOUT",
          providerErrorName: "timeout",
        });
      },
    });

    const response = await postRegistration(app, "timeout@example.com");

    expect(response.status).toBe(201);
    expect(response.body.data).toEqual({
      status: "REGISTERED",
      confirmationEmail: "RECONCILIATION_REQUIRED",
    });
    expect(response.body.message).toContain("couldn't confirm whether");
    expect(repository.registrations.get("timeout@example.com")).toMatchObject({
      status: "REGISTERED",
      confirmationEmailStatus: "FAILED",
      confirmationEmailAttempts: 1,
      confirmationEmailProviderMessageId: null,
      confirmationEmailSentAt: null,
      confirmationEmailErrorCode:
        WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.TIMEOUT_AMBIGUOUS,
    });
  });

  it.each([
    ["null", null],
    ["undefined", undefined],
    ["blank", "  "],
    ["malformed", "invalid provider id"],
  ] as const)(
    "6. treats a %s provider message ID as ambiguous, never as success",
    async (_label, providerMessageId) => {
      const { app, repository } = makeHarness({
        send: async () => ({
          providerMessageId: providerMessageId as unknown as string | null,
        }),
      });

      const response = await postRegistration(app, "invalid-id@example.com");

      expect(response.status).toBe(201);
      expect(response.body.data.confirmationEmail).toBe("RECONCILIATION_REQUIRED");
      const record = repository.registrations.get("invalid-id@example.com")!;
      expect(record).toMatchObject({
        status: "REGISTERED",
        confirmationEmailStatus: "FAILED",
        confirmationEmailAttempts: 1,
        confirmationEmailProviderMessageId: null,
        confirmationEmailSentAt: null,
        confirmationEmailErrorCode: WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.AMBIGUOUS,
      });
      expect(
        isWaitlistConfirmationEmailAmbiguousErrorCode(
          record.confirmationEmailErrorCode,
        ),
      ).toBe(true);
    },
  );

  it("7. preserves provider acceptance as ambiguous when SENT persistence fails", async () => {
    class AcceptThenPersistenceFailureRepository extends InMemoryWaitlistRegistrationRepository {
      override async markConfirmationEmailSent(): Promise<boolean> {
        throw new Error("simulated database failure after provider acceptance");
      }
    }
    const repository = new AcceptThenPersistenceFailureRepository();
    const { app } = makeHarness({
      repository,
      send: async () => ({ providerMessageId: "provider-accepted-789" }),
    });

    const response = await postRegistration(app, "persist-fail@example.com");

    expect(response.status).toBe(201);
    expect(response.body.data).toEqual({
      status: "REGISTERED",
      confirmationEmail: "RECONCILIATION_REQUIRED",
    });
    const record = repository.registrations.get("persist-fail@example.com")!;
    expect(record).toMatchObject({
      status: "REGISTERED",
      confirmationEmailStatus: "FAILED",
      confirmationEmailAttempts: 1,
      confirmationEmailProviderMessageId: "provider-accepted-789",
      confirmationEmailSentAt: NOW,
      confirmationEmailErrorCode:
        WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.ACCEPTED_PERSISTENCE_FAILED,
    });
    expect(record.confirmationEmailErrorMessage).toContain(
      "provider accepted the message",
    );
  });

  it("8. duplicate registration creates no second record and triggers no second email", async () => {
    const { app, repository, sendMock } = makeHarness();

    const first = await postRegistration(
      app,
      "duplicate-direct@example.com",
      "Original Name",
    );
    expect(first.status).toBe(201);
    expect(sendMock).toHaveBeenCalledTimes(1);

    const duplicate = await postRegistration(
      app,
      "  DUPLICATE-DIRECT@Example.COM ",
      "Different Name",
    );

    expect(duplicate.status).toBe(200);
    expect(duplicate.body).toEqual({
      success: true,
      data: {
        status: "ALREADY_REGISTERED",
        confirmationEmail: "NOT_SENT",
      },
      message:
        "This email is already registered for the waitlist. No new confirmation email was sent.",
    });
    expect(repository.registrations.size).toBe(1);
    expect(sendMock).toHaveBeenCalledTimes(1);
    expect(repository.registrations.get("duplicate-direct@example.com")).toMatchObject({
      name: "Original Name",
      confirmationEmailStatus: "SENT",
      confirmationEmailAttempts: 1,
    });
  });

  it("9. protects concurrent duplicate submissions so only one registration and email occur", async () => {
    let releaseSend!: () => void;
    const sendGate = new Promise<void>((resolve) => {
      releaseSend = resolve;
    });
    const { app, repository, sendMock } = makeHarness({
      send: async () => {
        await sendGate;
        return { providerMessageId: "provider-concurrent-1" };
      },
    });

    const firstPromise = Promise.resolve(
      postRegistration(app, "race-direct@example.com", "First"),
    );
    const secondPromise = Promise.resolve(
      postRegistration(app, " RACE-DIRECT@Example.COM ", "Second"),
    );
    await vi.waitFor(() => expect(sendMock).toHaveBeenCalledTimes(1));
    const duplicate = await secondPromise;
    releaseSend();
    const created = await firstPromise;

    expect([created.status, duplicate.status].sort()).toEqual([200, 201]);
    expect(repository.registrations.size).toBe(1);
    expect(sendMock).toHaveBeenCalledTimes(1);
    expect(repository.registrations.get("race-direct@example.com")).toMatchObject({
      confirmationEmailStatus: "SENT",
      confirmationEmailAttempts: 1,
    });
  });

  it("10. never calls the email sender when registration persistence fails", async () => {
    class RegistrationFailureRepository extends InMemoryWaitlistRegistrationRepository {
      override async createRegistration(): Promise<never> {
        throw new Error("simulated registration database failure");
      }
    }
    const repository = new RegistrationFailureRepository();
    const { app, sendMock } = makeHarness({ repository });

    const response = await postRegistration(app, "db-fail@example.com");

    expect(response.status).toBe(500);
    expect(response.body.success).toBe(false);
    expect(sendMock).not.toHaveBeenCalled();
    expect(repository.registrations.size).toBe(0);
  });

  it("11. email failure never marks the registration itself as failed", async () => {
    const { app, repository } = makeHarness({
      send: async () => {
        throw new EmailDeliveryError({
          message: "provider unavailable",
          classification: "RETRYABLE",
          reason: "RATE_LIMITED",
          retryAfterMs: 10_000,
        });
      },
    });

    const response = await postRegistration(app, "email-fail@example.com");

    expect(response.status).toBe(201);
    expect(response.body.success).toBe(true);
    expect(response.body.data.status).toBe("REGISTERED");
    expect(response.body.data.confirmationEmail).toBe("FAILED");
    expect(repository.registrations.get("email-fail@example.com")).toMatchObject({
      status: "REGISTERED",
      eligibilityStatus: "ELIGIBLE",
      confirmationEmailStatus: "FAILED",
      confirmationEmailAttempts: 1,
      confirmationEmailErrorCode: WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.RATE_LIMITED,
    });
    expect(
      repository.registrations.get("email-fail@example.com")
        ?.confirmationEmailErrorMessage,
    ).toContain("no automatic retry was scheduled");
  });

  it("12. ambiguous outcomes are never reported as confirmed success or confirmed failure", async () => {
    const { app, repository, sendMock } = makeHarness({
      send: async () => {
        throw new Error("unexpected provider transport failure");
      },
    });

    const response = await postRegistration(app, "ambiguous@example.com");

    expect(response.status).toBe(201);
    expect(response.body.data.status).toBe("REGISTERED");
    expect(response.body.data.confirmationEmail).toBe("RECONCILIATION_REQUIRED");
    expect(["ACCEPTED", "FAILED"]).not.toContain(response.body.data.confirmationEmail);
    const record = repository.registrations.get("ambiguous@example.com")!;
    expect(record.confirmationEmailStatus).toBe("FAILED");
    expect(record.confirmationEmailErrorCode).toBe(
      WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.AMBIGUOUS,
    );
    expect(
      isWaitlistConfirmationEmailAmbiguousErrorCode(record.confirmationEmailErrorCode),
    ).toBe(true);

    const duplicate = await postRegistration(app, "ambiguous@example.com");
    expect(duplicate.status).toBe(200);
    expect(duplicate.body.data.confirmationEmail).toBe("NOT_SENT");
    expect(sendMock).toHaveBeenCalledTimes(1);
  });

  it("13. delivers the confirmation email without starting or requiring a background worker", async () => {
    const { service, sendMock, repository } = makeHarness();

    const result = await register(service, "no-worker@example.com");

    expect(result.data).toEqual({
      status: "REGISTERED",
      confirmationEmail: "ACCEPTED",
    });
    expect(sendMock).toHaveBeenCalledTimes(1);
    expect(repository.registrations.get("no-worker@example.com")).toMatchObject({
      confirmationEmailStatus: "SENT",
      confirmationEmailAttempts: 1,
    });
  });

  it("16-17. keeps historical registrations untouched and preserves reconciliation/audit resolution", async () => {
    const repository = new InMemoryWaitlistRegistrationRepository();
    const historical = await repository.createRegistration({
      name: "Historical Pending",
      email: "historical@example.com",
      source: "WAITLIST_PAGE",
      eligibilityStatus: "ELIGIBLE",
      registeredAt: new Date("2026-12-01T10:00:00.000Z"),
      promotionStartsAt: new Date(WAITLIST_PROMOTION_STARTS_AT_ISO),
      promotionEndsAt: new Date(WAITLIST_PROMOTION_ENDS_AT_ISO),
    });
    if (historical.outcome !== "CREATED") throw new Error("expected created");
    const historicalRecord = historical.registration;
    const { app, sendMock } = makeHarness({
      repository,
      send: async () => ({ providerMessageId: "provider-new-only" }),
    });

    const response = await postRegistration(app, "new-direct@example.com");

    expect(response.status).toBe(201);
    expect(sendMock).toHaveBeenCalledTimes(1);
    expect(sendMock).toHaveBeenCalledWith(
      expect.objectContaining({ to: "new-direct@example.com" }),
    );
    expect(historicalRecord).toMatchObject({
      email: "historical@example.com",
      confirmationEmailStatus: "PENDING",
      confirmationEmailAttempts: 0,
      confirmationEmailProviderMessageId: null,
    });

    // An ambiguous direct outcome is persisted with the existing ambiguous
    // error class so the existing audited reconciliation workflow can resolve it.
    const ambiguousHarness = makeHarness({
      send: async () => {
        throw new EmailDeliveryError({
          message: "ambiguous transport",
          classification: "AMBIGUOUS",
          reason: "AMBIGUOUS",
        });
      },
    });
    const ambiguousResponse = await postRegistration(
      ambiguousHarness.app,
      "reconcile-direct@example.com",
    );
    expect(ambiguousResponse.body.data.confirmationEmail).toBe(
      "RECONCILIATION_REQUIRED",
    );
    const ambiguousRecord = ambiguousHarness.repository.registrations.get(
      "reconcile-direct@example.com",
    )!;
    expect(
      isWaitlistConfirmationEmailAmbiguousErrorCode(
        ambiguousRecord.confirmationEmailErrorCode,
      ),
    ).toBe(true);

    const adminRepository = new InMemoryWaitlistAdminRepository();
    adminRepository.registrations.push(ambiguousRecord);
    const adminService = new WaitlistAdminService(adminRepository, () => NOW, {
      deliverForRegistrationId: vi.fn(async () => "FAILED" as const),
    });
    const resolved = await adminService.resolveReconciliation(
      ambiguousRecord.id,
      "admin-1",
      {
        action: "CONFIRM_NOT_ACCEPTED",
        reason: "Provider incident log confirms no acceptance.",
      },
    );

    expect(resolved.data.event).toMatchObject({
      action: "CONFIRM_NOT_ACCEPTED",
      reason: "Provider incident log confirms no acceptance.",
      actorUserId: "admin-1",
    });
    expect(resolved.data.registration).toMatchObject({
      id: ambiguousRecord.id,
      confirmationEmailStatus: "FAILED",
      confirmationEmailErrorCode:
        WAITLIST_CONFIRMATION_EMAIL_ERROR_CODES.NOT_ACCEPTED_CONFIRMED,
    });
  });
});

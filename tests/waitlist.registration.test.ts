import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { ErrorCodes } from "../src/core/errors/error-codes.js";
import {
  WAITLIST_LAUNCH_AT_ISO,
  WAITLIST_PROMOTION_ENDS_AT_ISO,
  WAITLIST_PROMOTION_STARTS_AT_ISO,
  WAITLIST_REGISTRATION_CUTOFF_AT_ISO,
} from "../src/modules/waitlist/waitlist.constants.js";
import { WaitlistController } from "../src/modules/waitlist/waitlist.controller.js";
import { WaitlistDirectConfirmationEmailDelivery } from "../src/modules/waitlist/waitlist.direct-email.service.js";
import { WaitlistService } from "../src/modules/waitlist/waitlist.service.js";
import { InMemoryWaitlistRegistrationRepository } from "./helpers/in-memory-waitlist-registration-repository.js";

describe("Public waitlist registration", () => {
  let repository: InMemoryWaitlistRegistrationRepository;
  let currentTime: Date;
  let service: WaitlistService;
  let app: ReturnType<typeof createApp>;
  let sendConfirmationEmail: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useRealTimers();
    repository = new InMemoryWaitlistRegistrationRepository();
    currentTime = new Date("2026-12-15T10:00:00.000Z");
    sendConfirmationEmail = vi.fn(async () => ({
      providerMessageId: "provider-registration-1",
    }));
    const delivery = new WaitlistDirectConfirmationEmailDelivery(
      repository,
      { sendWaitlistConfirmationEmail: sendConfirmationEmail },
      () => currentTime,
    );
    service = new WaitlistService(repository, () => currentTime, undefined, delivery);
    app = createApp({
      waitlistController: new WaitlistController(service),
      exposeSwagger: false,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("registers a visitor without authentication and directly delivers exactly one confirmation email", async () => {
    const response = await request(app).post("/api/v1/waitlist").send({
      name: "  Jane Doe  ",
      email: "  Jane.Doe@Example.COM ",
      source: "LANDING_PAGE",
    });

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
    const registration = repository.registrations.get("jane.doe@example.com")!;
    expect(sendConfirmationEmail).toHaveBeenCalledTimes(1);
    expect(sendConfirmationEmail).toHaveBeenCalledWith({
      to: "jane.doe@example.com",
      recipientName: "Jane Doe",
      registrationId: registration.id,
      eligibilityStatus: "ELIGIBLE",
      promotionStartsAt: new Date(WAITLIST_PROMOTION_STARTS_AT_ISO),
      promotionEndsAt: new Date(WAITLIST_PROMOTION_ENDS_AT_ISO),
    });
    expect(registration).toMatchObject({
      name: "Jane Doe",
      email: "jane.doe@example.com",
      source: "LANDING_PAGE",
      status: "REGISTERED",
      eligibilityStatus: "ELIGIBLE",
      registeredAt: new Date("2026-12-15T10:00:00.000Z"),
      promotionStartsAt: new Date(WAITLIST_PROMOTION_STARTS_AT_ISO),
      promotionEndsAt: new Date(WAITLIST_PROMOTION_ENDS_AT_ISO),
      confirmationEmailStatus: "SENT",
      confirmationEmailAttempts: 1,
      confirmationEmailLastAttemptAt: new Date("2026-12-15T10:00:00.000Z"),
      confirmationEmailNextAttemptAt: null,
      confirmationEmailSentAt: new Date("2026-12-15T10:00:00.000Z"),
      confirmationEmailProviderMessageId: "provider-registration-1",
    });
    expect(registration.confirmationEmailFirstSubmittedAt).toEqual(
      new Date("2026-12-15T10:00:00.000Z"),
    );
    expect(registration.confirmationEmailPayloadFingerprint).toMatch(/^[0-9a-f]{64}$/);
    expect(registration.source).toBe("LANDING_PAGE");
    expect(WAITLIST_LAUNCH_AT_ISO).toBe("2027-01-12T18:30:00.000Z");
    expect(registration.promotionStartsAt.toISOString()).toBe(
      "2027-01-12T18:30:00.000Z",
    );
    expect(registration.promotionEndsAt.toISOString()).toBe("2027-04-12T18:30:00.000Z");
  });

  it("defaults source metadata when omitted and sends through the injected direct sender", async () => {
    const response = await request(app).post("/api/v1/waitlist").send({
      name: "Jane Doe",
      email: "jane@example.com",
    });

    expect(response.status).toBe(201);
    expect(response.body.data).toEqual({
      status: "REGISTERED",
      confirmationEmail: "ACCEPTED",
    });
    expect(sendConfirmationEmail).toHaveBeenCalledTimes(1);
    expect(repository.registrations.get("jane@example.com")?.source).toBe(
      "WAITLIST_PAGE",
    );
  });

  it.each([
    ["missing name", { email: "jane@example.com" }],
    ["missing email", { name: "Jane Doe" }],
    ["blank name", { name: "   ", email: "jane@example.com" }],
    ["short name", { name: " J ", email: "jane@example.com" }],
    ["malformed email", { name: "Jane Doe", email: "not-an-email" }],
    [
      "invalid source metadata",
      { name: "Jane Doe", email: "jane@example.com", source: "bad source!" },
    ],
  ])("rejects %s with validation error", async (_label, body) => {
    const response = await request(app).post("/api/v1/waitlist").send(body);

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
    expect(response.body.error.code).toBe(ErrorCodes.VALIDATION_ERROR);
    expect(response.body.requestId).toBeTruthy();
    expect(repository.registrations.size).toBe(0);
    expect(sendConfirmationEmail).not.toHaveBeenCalled();
  });

  it("accepts registration immediately before and exactly at the inclusive cutoff", async () => {
    currentTime = new Date("2027-01-12T18:29:58.999Z");
    const before = await request(app).post("/api/v1/waitlist").send({
      name: "Before Cutoff",
      email: "before@example.com",
    });
    expect(before.status).toBe(201);

    currentTime = new Date(WAITLIST_REGISTRATION_CUTOFF_AT_ISO);
    const atCutoff = await request(app).post("/api/v1/waitlist").send({
      name: "At Cutoff",
      email: "cutoff@example.com",
    });
    expect(atCutoff.status).toBe(201);
    expect(repository.registrations.get("cutoff@example.com")?.eligibilityStatus).toBe(
      "ELIGIBLE",
    );
    expect(repository.registrations.get("cutoff@example.com")?.registeredAt).toEqual(
      new Date("2027-01-12T18:29:59.000Z"),
    );
    expect(sendConfirmationEmail).toHaveBeenCalledTimes(2);
  });

  it("rejects registration after the cutoff with a consistent closed-registration error", async () => {
    currentTime = new Date("2027-01-12T18:29:59.001Z");

    const first = await request(app).post("/api/v1/waitlist").send({
      name: "Too Late",
      email: "late@example.com",
    });
    const second = await request(app).post("/api/v1/waitlist").send({
      name: "Too Late Again",
      email: "late2@example.com",
    });

    for (const response of [first, second]) {
      expect(response.status).toBe(410);
      expect(response.body).toMatchObject({
        success: false,
        error: {
          code: ErrorCodes.WAITLIST_REGISTRATION_CLOSED,
          message: "Waitlist registration is closed.",
        },
      });
      expect(response.body.requestId).toBeTruthy();
    }
    expect(repository.registrations.size).toBe(0);
    expect(sendConfirmationEmail).not.toHaveBeenCalled();
  });

  it("returns a safe duplicate response without overwriting original data or sending another email", async () => {
    currentTime = new Date("2026-12-15T10:00:00.000Z");
    const first = await request(app).post("/api/v1/waitlist").send({
      name: "Original Name",
      email: "Customer@Example.com",
    });
    expect(first.status).toBe(201);
    expect(sendConfirmationEmail).toHaveBeenCalledTimes(1);

    const original = repository.registrations.get("customer@example.com")!;
    const originalRegisteredAt = original.registeredAt;
    original.confirmationEmailStatus = "SENT";
    original.confirmationEmailAttempts = 1;
    original.confirmationEmailSentAt = new Date("2026-12-15T10:01:00.000Z");

    currentTime = new Date("2026-12-16T10:00:00.000Z");
    const duplicate = await request(app).post("/api/v1/waitlist").send({
      name: "Different Name",
      email: "  CUSTOMER@example.COM ",
    });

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
    expect(sendConfirmationEmail).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(duplicate.body)).not.toContain("Original Name");
    expect(JSON.stringify(duplicate.body)).not.toContain("customer@example.com");
    expect(repository.registrations.size).toBe(1);
    expect(original).toMatchObject({
      name: "Original Name",
      registeredAt: originalRegisteredAt,
      confirmationEmailStatus: "SENT",
      confirmationEmailAttempts: 1,
      confirmationEmailSentAt: new Date("2026-12-15T10:01:00.000Z"),
    });
  });

  it("handles concurrent duplicate submissions by creating only one record", async () => {
    const [first, second] = await Promise.all([
      request(app).post("/api/v1/waitlist").send({
        name: "First Request",
        email: "race@example.com",
      }),
      request(app).post("/api/v1/waitlist").send({
        name: "Second Request",
        email: " RACE@Example.COM ",
      }),
    ]);

    expect([first.status, second.status].sort()).toEqual([200, 201]);
    expect(repository.registrations.size).toBe(1);
    expect(sendConfirmationEmail).toHaveBeenCalledTimes(1);
    expect(
      repository.registrations.get("race@example.com")?.confirmationEmailStatus,
    ).toBe("SENT");
    expect(
      repository.registrations.get("race@example.com")?.confirmationEmailAttempts,
    ).toBe(1);
  });

  it("ignores client-supplied eligibility, timestamps, promotion window, fee, and identity fields", async () => {
    currentTime = new Date("2026-12-20T10:00:00.000Z");
    const response = await request(app).post("/api/v1/waitlist").send({
      name: "Server Trust",
      email: "trust@example.com",
      eligibilityStatus: "INELIGIBLE",
      status: "UNSUBSCRIBED",
      registeredAt: "2030-01-01T00:00:00.000Z",
      promotionStartsAt: "2030-01-01T00:00:00.000Z",
      promotionEndsAt: "2030-12-31T00:00:00.000Z",
      platformFeePercent: 5,
      confirmationEmailStatus: "SENT",
      confirmationEmailAttempts: 99,
      customerId: "attacker-customer",
    });

    expect(response.status).toBe(201);
    const registration = repository.registrations.get("trust@example.com")!;
    expect(registration).toMatchObject({
      status: "REGISTERED",
      eligibilityStatus: "ELIGIBLE",
      registeredAt: new Date("2026-12-20T10:00:00.000Z"),
      promotionStartsAt: new Date(WAITLIST_PROMOTION_STARTS_AT_ISO),
      promotionEndsAt: new Date(WAITLIST_PROMOTION_ENDS_AT_ISO),
      confirmationEmailStatus: "SENT",
      confirmationEmailAttempts: 1,
      confirmationEmailProviderMessageId: "provider-registration-1",
    });
    expect(sendConfirmationEmail).toHaveBeenCalledTimes(1);
  });

  it("accepts optional approved source metadata and trims it", async () => {
    const response = await request(app).post("/api/v1/waitlist").send({
      name: "Source User",
      email: "source@example.com",
      source: "  launch_page-2027  ",
    });

    expect(response.status).toBe(201);
    expect(repository.registrations.get("source@example.com")?.source).toBe(
      "launch_page-2027",
    );
  });
});

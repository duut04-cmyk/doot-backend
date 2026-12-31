import type { WaitlistEligibilityStatus } from "@prisma/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const sendWithResendMock = vi.hoisted(() => vi.fn());

vi.mock("../src/config/env.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/config/env.js")>();
  return {
    ...actual,
    env: {
      ...actual.env,
      APP_NAME: "Doot",
      RESEND_API_KEY: "re_placeholder_for_tests",
    },
    getEmailFromAddress: () => "noreply@mail.doot.delivery",
  };
});

vi.mock("../src/infrastructure/email/resend.client.js", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("../src/infrastructure/email/resend.client.js")
    >();
  return {
    ...actual,
    sendWithResend: sendWithResendMock,
  };
});

import { env } from "../src/config/env.js";
import { ErrorCodes } from "../src/core/errors/error-codes.js";
import { EmailDeliveryError } from "../src/infrastructure/email/email-delivery.error.js";
import {
  buildWaitlistConfirmationIdempotencyKey,
  EmailService,
} from "../src/infrastructure/email/email.service.js";
import { buildWaitlistConfirmationEmail } from "../src/infrastructure/email/templates/waitlist-confirmation-email.js";

const baseInput = {
  appName: "Doot",
  recipientName: "Neetin Singh Negi",
};

const EXPECTED_SUBJECT = "You're on the Doot waitlist. Something exciting is coming.";
const EXPECTED_PREHEADER = "Your place is confirmed. Get ready for the Doot launch.";

describe("Waitlist confirmation email template", () => {
  it("renders the premium launch invitation in HTML and plain text", () => {
    const content = buildWaitlistConfirmationEmail({
      ...baseInput,
      eligibilityStatus: "ELIGIBLE",
    });

    expect(content.subject).toBe(EXPECTED_SUBJECT);
    expect(content.preheader).toBe(EXPECTED_PREHEADER);

    for (const body of [content.text, content.html]) {
      expect(body).toContain("Something exciting is taking shape.");
      expect(body).toContain("And you're invited to be part of it.");
      expect(body).toContain("Registration confirmed");
      expect(body).toContain("You're officially on the Doot waitlist.");
      expect(body).toContain("Thank you for joining the Doot waitlist.");
      expect(body).toContain("Your registration has been successfully received");
      expect(body).toContain("We'll keep you informed as we get closer to launch.");
      expect(body).toContain("January 13, 2027");
      expect(body).not.toContain("00:00:00");
      expect(body).not.toContain("23:59:59");
      expect(body).not.toContain(".000 IST");
      expect(body).toContain("qualifies for the Waitlist launch promotion");
      expect(body).toContain(
        "Save 50% on platform fees — pay 5% instead of 10% for your first three months!",
      );
      expect(body).toContain(
        "This exclusive introductory offer gives you a 5% platform fee during the promotional period.",
      );
      expect(body).not.toContain("5% OFF platform fees");
      expect(body).not.toContain("5% discount on the platform fees");
      expect(body).not.toContain("reduced 5% platform fee");
      expect(body).not.toContain("on eligible bookings");
      expect(body).not.toContain("not a discount on the entire booking amount");
      expect(body).toContain("January 13, 2027 through April 12, 2027 inclusive IST");
      expect(body).toContain("runtime-configured platform fee (default 10%)");
      expect(body).toContain("18% GST on the provider quote plus platform fee");
      expect(body).toContain(
        "calculated on the provider quote, not the final payable amount",
      );
      expect(body).toContain("Watch for further launch updates from us.");
      expect(body).toContain(
        "We're building something special, and we're glad you're part of the journey.",
      );
      expect(body).toContain("See you at launch.");
      expect(body).toContain("The Doot Team");
      expect(body).not.toContain("ELIGIBLE");
      expect(body).not.toContain("INELIGIBLE");
      expect(body.toLowerCase()).not.toContain("private beta");
      expect(body.toLowerCase()).not.toContain("early access");
    }

    expect(content.text).toContain("Hi Neetin,");
    expect(content.text).not.toContain("Hi Neetin Singh Negi,");
    expect(content.text.indexOf(EXPECTED_SUBJECT)).toBe(0);
    expect(content.text).toContain(EXPECTED_PREHEADER);
    expect(content.text).toContain("LAUNCH DETAILS");
    expect(content.text).toContain("WHAT'S AHEAD");
    expect(content.html).toContain("<!DOCTYPE html>");
    expect(content.html).toContain('<html lang="en"');
    expect(content.html).toContain("Hi Neetin,");
    expect(content.html).not.toContain("Hi Neetin Singh Negi,");
    expect(content.html).toContain(EXPECTED_PREHEADER);
    expect(content.html).toContain("display:none");
    expect(content.html).toContain("mso-hide:all");
    expect(content.html).toContain('name="viewport"');
    expect(content.html).toContain('role="presentation"');
    expect(content.html).toContain("max-width:640px");
    expect(content.html).toContain("@media screen and (max-width: 600px)");
    expect(content.html).toContain("#171717");
    expect(content.html).toContain("#FF6B0A");
    expect(content.html).toContain("#FFF9F3");
    expect(content.html).toContain("<h1");
    expect(content.html).toContain("<h2");
    expect(content.html).not.toMatch(/<script|<img|@import|url\(/i);
    expect(content.html).not.toContain("undefined");
    expect(content.html).not.toContain("${");
    expect(content.text).not.toContain("undefined");
  });

  it("uses the stored historical promotion window for historical eligible registrations", () => {
    const content = buildWaitlistConfirmationEmail({
      ...baseInput,
      eligibilityStatus: "ELIGIBLE",
      promotionStartsAt: new Date("2026-12-31T18:30:00.000Z"),
      promotionEndsAt: new Date("2027-03-31T18:30:00.000Z"),
    });

    for (const body of [content.text, content.html]) {
      expect(body).toContain("Hi Neetin,");
      expect(body).not.toContain("Hi Neetin Singh Negi,");
      expect(body).toContain("January 13, 2027 through March 31, 2027 inclusive IST");
      expect(body).not.toContain(
        "January 13, 2027 through April 12, 2027 inclusive IST",
      );
      expect(body).not.toContain("January 1, 2027 through March 31, 2027");
      expect(body).toContain("January 13, 2027");
    }
  });

  it.each([
    ["full name", "Neetin Singh Negi", "Neetin"],
    ["two-part name", "Neetin Negi", "Neetin"],
    ["single name", "Neetin", "Neetin"],
    ["leading/trailing whitespace", "   Neetin Singh Negi   ", "Neetin"],
    ["internal extra whitespace", "Neetin\t  Singh Negi", "Neetin"],
    ["Unicode accented name", "Élodie-Marie O'Connor", "Élodie-Marie"],
    ["Unicode non-Latin name", "李 小龙", "李"],
  ])("personalizes the greeting for %s", (_label, name, expectedFirstName) => {
    const content = buildWaitlistConfirmationEmail({
      appName: "Doot",
      recipientName: name,
      eligibilityStatus: "ELIGIBLE",
    });

    for (const body of [content.text, content.html]) {
      expect(body).toContain(`Hi ${expectedFirstName},`);
      if (name !== expectedFirstName) {
        expect(body).not.toContain(`Hi ${name},`);
      }
    }
  });

  it.each([
    ["empty string", ""],
    ["whitespace only", "   \t  "],
    ["null", null],
    ["undefined", undefined],
    ["punctuation only", "--- ---"],
    ["numeric only", "123 456"],
  ])("falls back to a natural generic greeting for %s", (_label, name) => {
    const content = buildWaitlistConfirmationEmail({
      appName: "Doot",
      recipientName: name,
      eligibilityStatus: "ELIGIBLE",
    });

    for (const body of [content.text, content.html]) {
      expect(body).toContain("Hi there,");
      expect(body).not.toMatch(/Hi\s*,\s/);
      expect(body).not.toContain("undefined");
      expect(body).not.toContain("null");
    }
  });

  it("renders ineligible confirmation without promotional fee promises", () => {
    const content = buildWaitlistConfirmationEmail({
      ...baseInput,
      eligibilityStatus: "INELIGIBLE",
    });

    expect(content.subject).toBe(EXPECTED_SUBJECT);
    expect(content.preheader).toBe(EXPECTED_PREHEADER);

    for (const body of [content.text, content.html]) {
      expect(body).toContain("Registration confirmed");
      expect(body).toContain("You're officially on the Doot waitlist.");
      expect(body).toContain(
        "This waitlist registration is not eligible for the Waitlist launch promotion.",
      );
      expect(body).toContain("Standard platform fee");
      expect(body).toContain(
        "runtime-configured platform fee (default 10%) applies to bookings from this registration.",
      );
      expect(body).toContain("January 13, 2027");
      expect(body).not.toContain("00:00:00");
      expect(body).not.toContain("23:59:59");
      expect(body).toContain("18% GST on the provider quote plus platform fee");
      expect(body).toContain(
        "calculated on the provider quote, not the final payable amount",
      );
      expect(body).toContain("Watch for further launch updates from us.");
      expect(body).not.toContain("5%");
      expect(body).not.toContain("qualifies for");
      expect(body).not.toContain("reduced 5%");
      expect(body).not.toContain("ELIGIBLE");
      expect(body).not.toContain("INELIGIBLE");
    }
  });

  it.each([
    ["missing", undefined],
    ["null", null],
    ["unrecognized", "UNKNOWN" as unknown as WaitlistEligibilityStatus],
  ])("renders neutral copy when eligibility is %s", (_label, eligibilityStatus) => {
    const content = buildWaitlistConfirmationEmail({
      ...baseInput,
      eligibilityStatus,
    });

    expect(content.subject).toBe(EXPECTED_SUBJECT);
    expect(content.preheader).toBe(EXPECTED_PREHEADER);

    for (const body of [content.text, content.html]) {
      expect(body).toContain("Registration confirmed");
      expect(body).toContain(
        "Your delivery quote will show the platform fee that applies to your booking.",
      );
      expect(body).toContain("January 13, 2027");
      expect(body).not.toContain("00:00:00");
      expect(body).not.toContain("23:59:59");
      expect(body).toContain("18% GST on the provider quote plus platform fee");
      expect(body).toContain(
        "calculated on the provider quote, not the final payable amount",
      );
      expect(body).toContain("Watch for further launch updates from us.");
      expect(body).not.toContain("5%");
      expect(body).not.toContain("qualifies");
      expect(body.toLowerCase()).not.toContain("eligible");
      expect(body.toLowerCase()).not.toContain("promotion");
      expect(body).not.toContain("ELIGIBLE");
      expect(body).not.toContain("INELIGIBLE");
    }
  });

  it("escapes dynamic recipient and app-name values in HTML, preheader, and title", () => {
    const content = buildWaitlistConfirmationEmail({
      appName: 'Doot <&> "Launch"',
      recipientName: "<script>alert(1)</script> Singh",
      eligibilityStatus: "ELIGIBLE",
    });

    expect(content.html).not.toContain("<script>");
    expect(content.html).toContain("Hi &lt;script&gt;alert(1)&lt;/script&gt;,");
    expect(content.html).toContain("Doot &lt;&amp;&gt; &quot;Launch&quot;");
    expect(content.html).toContain(
      "<title>You&#39;re on the Doot &lt;&amp;&gt; &quot;Launch&quot; waitlist. Something exciting is coming.</title>",
    );
    expect(content.html).toContain(
      "Get ready for the Doot &lt;&amp;&gt; &quot;Launch&quot; launch.",
    );
    expect(content.text).toContain("Hi <script>alert(1)</script>,");
  });

  it("handles long names and keeps output free of recipient email or internal identifiers", () => {
    const longName = "Alexandria-Cassandra Montgomery-Wellington the Third";
    const content = buildWaitlistConfirmationEmail({
      appName: "Doot",
      recipientName: longName,
      eligibilityStatus: "ELIGIBLE",
    });

    expect(content.text).toContain("Hi Alexandria-Cassandra,");
    expect(content.html).toContain("Hi Alexandria-Cassandra,");
    expect(content.text).not.toContain(`Hi ${longName},`);
    expect(content.html).not.toContain(longName);
    for (const body of [content.text, content.html]) {
      expect(body).not.toMatch(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
      expect(body).not.toContain("registrationId");
      expect(body).not.toContain("confirmationEmailClaimToken");
      expect(body).not.toContain("undefined");
      expect(body).not.toContain("null");
    }
  });
});

describe("EmailService.sendWaitlistConfirmationEmail", () => {
  afterEach(() => {
    sendWithResendMock.mockReset();
    (env as { RESEND_API_KEY?: string }).RESEND_API_KEY = "re_placeholder_for_tests";
  });

  it("sends the redesigned eligible email via Resend with sender, subject, HTML, text, and idempotency key", async () => {
    sendWithResendMock.mockResolvedValue("email_provider_123");
    const service = new EmailService();

    const result = await service.sendWaitlistConfirmationEmail({
      to: "jane@example.com",
      recipientName: "Jane Doe",
      registrationId: "reg-123",
      eligibilityStatus: "ELIGIBLE",
    });

    expect(result).toEqual({ providerMessageId: "email_provider_123" });
    expect(sendWithResendMock).toHaveBeenCalledTimes(1);
    const payload = sendWithResendMock.mock.calls[0]?.[0] as {
      from: string;
      to: string;
      subject: string;
      html: string;
      text: string;
      idempotencyKey: string;
    };
    expect(payload).toMatchObject({
      from: "noreply@mail.doot.delivery",
      to: "jane@example.com",
      subject: EXPECTED_SUBJECT,
      idempotencyKey: "waitlist-confirmation-reg-123",
    });
    expect(payload.html).toContain("Something exciting is taking shape.");
    expect(payload.html).toContain("Registration confirmed");
    expect(payload.html).toContain(EXPECTED_PREHEADER);
    expect(payload.html).toContain("Hi Jane,");
    expect(payload.html).not.toContain("Hi Jane Doe,");
    expect(payload.text).toContain("Hi Jane,");
    expect(payload.text).not.toContain("Hi Jane Doe,");
    expect(payload.text).toContain("You're officially on the Doot waitlist.");
    expect(payload.text).toContain("January 13, 2027");
    expect(payload.text).not.toContain("jane@example.com");
    expect(payload.html).not.toContain("jane@example.com");
    expect(payload.html).not.toContain("reg-123");
    expect(payload.text).not.toContain("reg-123");
  });

  it("sends non-promotional copy for an ineligible registration", async () => {
    sendWithResendMock.mockResolvedValue("email_provider_ineligible");
    const service = new EmailService();

    const result = await service.sendWaitlistConfirmationEmail({
      to: "jane@example.com",
      recipientName: "Jane Doe",
      registrationId: "reg-ineligible",
      eligibilityStatus: "INELIGIBLE",
    });

    expect(result).toEqual({ providerMessageId: "email_provider_ineligible" });
    expect(sendWithResendMock).toHaveBeenCalledTimes(1);
    const payload = sendWithResendMock.mock.calls[0]?.[0] as {
      subject: string;
      html: string;
      text: string;
      idempotencyKey: string;
    };
    expect(payload.subject).toBe(EXPECTED_SUBJECT);
    expect(payload.idempotencyKey).toBe("waitlist-confirmation-reg-ineligible");
    expect(payload.text).toContain("not eligible for the Waitlist launch promotion");
    expect(payload.html).toContain("not eligible for the Waitlist launch promotion");
    expect(payload.text).not.toContain("5%");
    expect(payload.html).not.toContain("5%");
  });

  it("uses neutral copy when eligibility is absent and preserves the idempotency key", async () => {
    sendWithResendMock.mockResolvedValue("email_provider_neutral");
    const service = new EmailService();

    const result = await service.sendWaitlistConfirmationEmail({
      to: "jane@example.com",
      recipientName: "Jane Doe",
      registrationId: "reg-neutral",
    });

    expect(result).toEqual({ providerMessageId: "email_provider_neutral" });
    expect(sendWithResendMock).toHaveBeenCalledTimes(1);
    const payload = sendWithResendMock.mock.calls[0]?.[0] as {
      html: string;
      text: string;
      idempotencyKey: string;
    };
    expect(payload.idempotencyKey).toBe("waitlist-confirmation-reg-neutral");
    expect(payload.text).toContain(
      "Your delivery quote will show the platform fee that applies to your booking.",
    );
    expect(payload.text).not.toContain("5%");
    expect(payload.text.toLowerCase()).not.toContain("eligible");
    expect(payload.text.toLowerCase()).not.toContain("promotion");
    expect(payload.html).not.toContain("5%");
    expect(payload.html.toLowerCase()).not.toContain("eligible");
    expect(payload.html.toLowerCase()).not.toContain("promotion");
  });

  it("treats a missing provider message ID from the Resend adapter as ambiguous", async () => {
    sendWithResendMock.mockResolvedValueOnce(null);
    const service = new EmailService();

    await expect(
      service.sendWaitlistConfirmationEmail({
        to: "jane@example.com",
        recipientName: "Jane Doe",
        registrationId: "reg-123",
        eligibilityStatus: "ELIGIBLE",
      }),
    ).rejects.toMatchObject({
      statusCode: 503,
      code: ErrorCodes.EMAIL_DELIVERY_FAILED,
      classification: "AMBIGUOUS",
      reason: "AMBIGUOUS",
      providerErrorName: "invalid_provider_response",
    });
    expect(sendWithResendMock).toHaveBeenCalledTimes(1);
  });

  it("fails with a safe application error when Resend is not configured", async () => {
    (env as { RESEND_API_KEY?: string }).RESEND_API_KEY = undefined;
    const service = new EmailService();

    await expect(
      service.sendWaitlistConfirmationEmail({
        to: "jane@example.com",
        recipientName: "Jane Doe",
        registrationId: "reg-123",
        eligibilityStatus: "ELIGIBLE",
      }),
    ).rejects.toMatchObject({
      statusCode: 503,
      code: ErrorCodes.EMAIL_DELIVERY_FAILED,
      message: "Unable to send waitlist confirmation email at this time",
      classification: "PERMANENT",
      reason: "PERMANENT",
    });
    expect(sendWithResendMock).not.toHaveBeenCalled();
  });

  it("wraps provider failures without leaking provider details in the error", async () => {
    sendWithResendMock.mockRejectedValue(new Error("provider internal detail secret"));
    const service = new EmailService();

    await expect(
      service.sendWaitlistConfirmationEmail({
        to: "jane@example.com",
        recipientName: "Jane Doe",
        registrationId: "reg-123",
        eligibilityStatus: "ELIGIBLE",
      }),
    ).rejects.toMatchObject({
      statusCode: 503,
      code: ErrorCodes.EMAIL_DELIVERY_FAILED,
      message: "Unable to send waitlist confirmation email at this time",
    });
  });
  it("derives a deterministic per-job idempotency key without mutable retry data", () => {
    const first = buildWaitlistConfirmationIdempotencyKey("registration-immutable-id");
    const second = buildWaitlistConfirmationIdempotencyKey("registration-immutable-id");
    const differentJob = buildWaitlistConfirmationIdempotencyKey(
      "registration-other-id",
    );
    expect(first).toBe(second);
    expect(first).not.toBe(differentJob);
    expect(first).toBe("waitlist-confirmation-registration-immutable-id");
  });

  it("preserves provider failure classification, retry-after, and safe error metadata", async () => {
    sendWithResendMock.mockRejectedValueOnce(
      new EmailDeliveryError({
        message: "raw provider detail should not surface",
        classification: "RETRYABLE",
        reason: "RATE_LIMITED",
        retryAfterMs: 90_000,
        providerStatus: 429,
        providerErrorName: "rate_limit_exceeded",
      }),
    );
    const service = new EmailService();

    await expect(
      service.sendWaitlistConfirmationEmail({
        to: "jane@example.com",
        recipientName: "Jane Doe",
        registrationId: "reg-123",
        eligibilityStatus: "ELIGIBLE",
      }),
    ).rejects.toMatchObject({
      statusCode: 503,
      code: ErrorCodes.EMAIL_DELIVERY_FAILED,
      message: "Unable to send waitlist confirmation email at this time",
      classification: "RETRYABLE",
      reason: "RATE_LIMITED",
      retryAfterMs: 90_000,
      providerStatus: 429,
      providerErrorName: "rate_limit_exceeded",
    });
  });
});

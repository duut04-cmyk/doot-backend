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
    getEmailFromAddress: () => "noreply@example.com",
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
import { EmailService } from "../src/infrastructure/email/email.service.js";
import { buildWaitlistCampaignEmail } from "../src/infrastructure/email/templates/waitlist-campaign-email.js";

describe("Launch campaign email template", () => {
  it("renders approved launch/promotion details and stored subject/body in text and HTML", () => {
    const content = buildWaitlistCampaignEmail({
      appName: "Doot",
      campaignName: "Launch Announcement",
      subject: "Doot launches January 13, 2027",
      body: "We are launching soon.\nThank you for being on the waitlist.",
    });

    expect(content.subject).toBe("Doot launches January 13, 2027");
    for (const body of [content.text, content.html]) {
      expect(body).toContain("We are launching soon.");
      expect(body).toContain("Thank you for being on the waitlist.");
      expect(body).toContain("January 13, 2027");
      expect(body).not.toContain("00:00:00");
      expect(body).not.toContain("January 13, 2027 (January 13, 2027)");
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
    }
    expect(content.text).toContain("Hello,");
    expect(content.text).toContain("Doot");
    expect(content.html).toContain("<!DOCTYPE html>");
    expect(content.html).toContain("Launch Announcement");
    expect(content.html).not.toMatch(/\bfree\b|guarantee|discount/i);
  });

  it("uses the stored historical promotion window for historical campaign recipients", () => {
    const content = buildWaitlistCampaignEmail({
      appName: "Doot",
      campaignName: "Launch Announcement",
      subject: "Doot launches January 13, 2027",
      body: "We are launching soon.",
      promotionStartsAt: new Date("2026-12-31T18:30:00.000Z"),
      promotionEndsAt: new Date("2027-03-31T18:30:00.000Z"),
    });

    for (const body of [content.text, content.html]) {
      expect(body).toContain("January 13, 2027 through March 31, 2027 inclusive IST");
      expect(body).not.toContain(
        "January 13, 2027 through April 12, 2027 inclusive IST",
      );
      expect(body).not.toContain("January 1, 2027 through March 31, 2027");
    }
  });

  it("escapes admin-provided content and never emits raw HTML or links", () => {
    const content = buildWaitlistCampaignEmail({
      appName: "Doot <&>",
      campaignName: `Campaign "Name"`,
      subject: `Launch <&> "Update"`,
      body: `<script>alert('x')</script>\n<a href="https://evil.example">click</a> & "quoted"`,
    });

    expect(content.html).not.toContain("<script>");
    expect(content.html).not.toContain("<a ");
    expect(content.html).not.toContain('href="https://evil.example"');
    expect(content.html).toContain("&lt;script&gt;alert(&#39;x&#39;)&lt;/script&gt;");
    expect(content.html).toContain(
      "&lt;a href=&quot;https://evil.example&quot;&gt;click&lt;/a&gt;",
    );
    expect(content.html).toContain("&amp; &quot;quoted&quot;");
    expect(content.html).toContain("Doot &lt;&amp;&gt;");
    expect(content.html).toContain(
      "<title>Launch &lt;&amp;&gt; &quot;Update&quot;</title>",
    );
    expect(content.text).toContain(`<script>alert('x')</script>`);
  });
});

describe("EmailService.sendWaitlistCampaignEmail", () => {
  afterEach(() => {
    sendWithResendMock.mockReset();
    (env as { RESEND_API_KEY?: string }).RESEND_API_KEY = "re_placeholder_for_tests";
  });

  it("sends via Resend with stored subject/body and stable per-recipient idempotency key", async () => {
    sendWithResendMock.mockResolvedValue("campaign_provider_msg_1");
    const service = new EmailService();

    const result = await service.sendWaitlistCampaignEmail({
      to: "recipient@example.com",
      campaignId: "campaign-123",
      recipientId: "recipient-456",
      campaignName: "Launch Announcement",
      subject: "Doot launches January 13, 2027",
      body: "We are launching soon.",
    });

    expect(result).toEqual({ providerMessageId: "campaign_provider_msg_1" });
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
      from: "noreply@example.com",
      to: "recipient@example.com",
      subject: "Doot launches January 13, 2027",
      idempotencyKey: "waitlist-campaign-campaign-123-recipient-456",
    });
    expect(payload.text).toContain("We are launching soon.");
    expect(payload.html).toContain("January 13, 2027");
  });

  it("fails safely when Resend is not configured", async () => {
    (env as { RESEND_API_KEY?: string }).RESEND_API_KEY = undefined;
    const service = new EmailService();

    await expect(
      service.sendWaitlistCampaignEmail({
        to: "recipient@example.com",
        campaignId: "campaign-123",
        recipientId: "recipient-456",
        campaignName: "Launch Announcement",
        subject: "Doot launches January 13, 2027",
        body: "Body",
      }),
    ).rejects.toMatchObject({
      statusCode: 503,
      code: ErrorCodes.EMAIL_DELIVERY_FAILED,
      message: "Unable to send waitlist campaign email at this time",
    });
    expect(sendWithResendMock).not.toHaveBeenCalled();
  });

  it("wraps provider errors without leaking provider details", async () => {
    sendWithResendMock.mockRejectedValue(
      new Error("provider internal detail and recipient@example.com"),
    );
    const service = new EmailService();

    await expect(
      service.sendWaitlistCampaignEmail({
        to: "recipient@example.com",
        campaignId: "campaign-123",
        recipientId: "recipient-456",
        campaignName: "Launch Announcement",
        subject: "Doot launches January 13, 2027",
        body: "Body",
      }),
    ).rejects.toMatchObject({
      statusCode: 503,
      code: ErrorCodes.EMAIL_DELIVERY_FAILED,
      message: "Unable to send waitlist campaign email at this time",
    });
  });
});

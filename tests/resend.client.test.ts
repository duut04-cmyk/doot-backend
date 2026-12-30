import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/config/env.js", () => ({
  env: {
    RESEND_API_KEY: "re_phase19i_test_sentinel",
    RESEND_SEND_TIMEOUT_MS: 40,
  },
}));

import {
  EmailDeliveryError,
  parseRetryAfterMs,
} from "../src/infrastructure/email/email-delivery.error.js";
import {
  resetResendClient,
  sendWithResend,
} from "../src/infrastructure/email/resend.client.js";

const baseInput = {
  from: "noreply@example.invalid",
  to: "recipient@example.invalid",
  subject: "Test",
  html: "<p>Test</p>",
  text: "Test",
  idempotencyKey: "waitlist-confirmation-reg-1",
};

function jsonResponse(
  body: unknown,
  status: number,
  headers: Record<string, string> = {},
) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

describe("sendWithResend provider client", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    resetResendClient();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("sends the expected payload with idempotency key and abort signal", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ id: "email_provider_123" }, 200));

    await expect(sendWithResend(baseInput)).resolves.toBe("email_provider_123");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.method).toBe("POST");
    const headers = new Headers(init.headers);
    expect(headers.get("Idempotency-Key")).toBe("waitlist-confirmation-reg-1");
    expect(headers.get("Authorization")).toBe("Bearer re_phase19i_test_sentinel");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(init.signal?.aborted).toBe(false);
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body).toMatchObject({
      from: baseInput.from,
      to: baseInput.to,
      subject: baseInput.subject,
      html: baseInput.html,
      text: baseInput.text,
    });
  });

  it("normalizes a valid provider message ID with surrounding whitespace", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ id: "  email_provider_trimmed  " }, 200),
    );

    await expect(sendWithResend(baseInput)).resolves.toBe("email_provider_trimmed");
  });

  it.each([
    ["missing data object", null],
    ["missing data.id", {}],
    ["null id", { id: null }],
    ["empty id", { id: "" }],
    ["whitespace-only id", { id: "   \t\n " }],
    ["numeric id", { id: 12345 }],
    ["object id", { id: { value: "email_provider_123" } }],
    ["array id", { id: ["email_provider_123"] }],
    ["oversized id", { id: "a".repeat(257) }],
    ["id with internal whitespace", { id: "email provider id" }],
    ["id with unsafe path characters", { id: "../email_provider" }],
  ])(
    "treats success with malformed provider ID as ambiguous: %s",
    async (_label, payload) => {
      fetchMock.mockResolvedValueOnce(jsonResponse(payload, 200));

      const error = await sendWithResend(baseInput).catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(EmailDeliveryError);
      expect(error).toMatchObject({
        classification: "AMBIGUOUS",
        reason: "AMBIGUOUS",
        providerErrorName: "invalid_provider_response",
        providerStatus: null,
      });
      expect(fetchMock).toHaveBeenCalledTimes(1);
    },
  );

  it("logs only safe malformed-response metadata and never provider payload content", async () => {
    const logger = await import("../src/config/logger.js");
    const warnSpy = vi.spyOn(logger.logger, "warn");
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ message: "sensitive-provider-detail", raw: "must-not-log" }, 200),
    );

    await expect(sendWithResend(baseInput)).rejects.toBeInstanceOf(EmailDeliveryError);

    expect(warnSpy).toHaveBeenCalledWith(
      {
        providerResponseDataPresent: true,
        providerResponseIdType: "missing",
      },
      "resend_email_provider_response_malformed",
    );
    const logged = JSON.stringify(warnSpy.mock.calls);
    expect(logged).not.toContain("sensitive-provider-detail");
    expect(logged).not.toContain("must-not-log");
    warnSpy.mockRestore();
  });

  it("classifies 429 with Retry-After as retryable and parses the delay", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        {
          statusCode: 429,
          name: "rate_limit_exceeded",
          message: "raw provider detail must not surface",
        },
        429,
        { "Retry-After": "120" },
      ),
    );

    const error = await sendWithResend(baseInput).catch((caught: unknown) => caught);
    expect(error).toMatchObject({
      classification: "RETRYABLE",
      reason: "RATE_LIMITED",
      retryAfterMs: 120_000,
      providerStatus: 429,
      providerErrorName: "rate_limit_exceeded",
      code: "EMAIL_DELIVERY_FAILED",
    });
    expect(String((error as Error).message)).not.toContain("raw provider detail");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("classifies 429 without Retry-After as retryable with no retry window", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        { statusCode: 429, name: "rate_limit_exceeded", message: "limited" },
        429,
      ),
    );

    await expect(sendWithResend(baseInput)).rejects.toMatchObject({
      classification: "RETRYABLE",
      reason: "RATE_LIMITED",
      retryAfterMs: null,
    });
  });

  it("classifies provider 5xx as retryable", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        { statusCode: 503, name: "internal_server_error", message: "raw detail" },
        503,
      ),
    );

    await expect(sendWithResend(baseInput)).rejects.toMatchObject({
      classification: "RETRYABLE",
      reason: "RETRYABLE",
      providerStatus: 503,
    });
  });

  it.each([
    [401, "invalid_api_key"],
    [403, "restricted_api_key"],
    [422, "validation_error"],
    [400, "invalid_parameter"],
  ])(
    "classifies permanent provider rejection HTTP %i as permanent",
    async (status, name) => {
      fetchMock.mockResolvedValueOnce(
        jsonResponse(
          { statusCode: status, name, message: "provider rejected" },
          status,
        ),
      );

      await expect(sendWithResend(baseInput)).rejects.toMatchObject({
        classification: "PERMANENT",
        reason: "PERMANENT",
        providerStatus: status,
        providerErrorName: name,
      });
    },
  );

  it("classifies SDK fetch/network failure with no status as ambiguous", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));

    await expect(sendWithResend(baseInput)).rejects.toMatchObject({
      classification: "AMBIGUOUS",
      reason: "AMBIGUOUS",
      providerStatus: null,
      providerErrorName: "application_error",
    });
  });

  it("classifies concurrent idempotent request conflicts as ambiguous, not auto-retryable", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        {
          statusCode: 409,
          name: "concurrent_idempotent_requests",
          message: "request with same key in progress",
        },
        409,
      ),
    );

    await expect(sendWithResend(baseInput)).rejects.toMatchObject({
      classification: "AMBIGUOUS",
      reason: "CONCURRENT_IDEMPOTENT",
      providerStatus: 409,
      providerErrorName: "concurrent_idempotent_requests",
    });
  });

  it("classifies idempotency payload mismatch as permanent with explicit reason", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        {
          statusCode: 409,
          name: "invalid_idempotent_request",
          message: "payload differs for idempotency key",
        },
        409,
      ),
    );

    await expect(sendWithResend(baseInput)).rejects.toMatchObject({
      classification: "PERMANENT",
      reason: "IDEMPOTENCY_PAYLOAD_MISMATCH",
      providerStatus: 409,
      providerErrorName: "invalid_idempotent_request",
    });
  });

  it("aborts and bounds a provider request that exceeds timeout (ambiguous timeout)", async () => {
    fetchMock.mockImplementationOnce(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("The operation was aborted.", "AbortError"));
          });
        }),
    );

    const started = Date.now();
    const error = await sendWithResend(baseInput, { timeoutMs: 20 }).catch(
      (caught: unknown) => caught,
    );
    const elapsed = Date.now() - started;

    expect(error).toBeInstanceOf(EmailDeliveryError);
    expect(error).toMatchObject({
      classification: "AMBIGUOUS",
      reason: "TIMEOUT",
      retryAfterMs: null,
    });
    expect(elapsed).toBeLessThan(1_000);
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(init.signal?.aborted).toBe(true);
  });

  it("still returns a bounded timeout when the transport ignores abort signals", async () => {
    fetchMock.mockImplementationOnce(() => new Promise<Response>(() => undefined));

    const started = Date.now();
    await expect(sendWithResend(baseInput, { timeoutMs: 20 })).rejects.toMatchObject({
      classification: "AMBIGUOUS",
      reason: "TIMEOUT",
    });
    expect(Date.now() - started).toBeLessThan(1_000);
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(init.signal?.aborted).toBe(true);
  });

  it("parses Retry-After delta seconds and HTTP dates without inventing values", () => {
    expect(parseRetryAfterMs("120")).toBe(120_000);
    expect(parseRetryAfterMs("0")).toBe(0);
    expect(parseRetryAfterMs("not-a-header", 1_000)).toBeNull();
    expect(
      parseRetryAfterMs(
        "Wed, 21 Oct 2015 07:28:00 GMT",
        Date.parse("2015-10-21T07:27:00Z"),
      ),
    ).toBe(60_000);
    expect(
      parseRetryAfterMs(
        "Wed, 21 Oct 2015 07:28:00 GMT",
        Date.parse("2015-10-21T07:30:00Z"),
      ),
    ).toBe(0);
    expect(parseRetryAfterMs(null)).toBeNull();
  });
});

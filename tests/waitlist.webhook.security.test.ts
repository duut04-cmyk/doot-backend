import { createHmac } from "node:crypto";
import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import {
  WaitlistWebhookError,
  handleVerifiedWaitlistResendWebhook,
  parseVerifiedWaitlistResendWebhook,
  verifyWaitlistResendWebhookSignature,
} from "../src/modules/waitlist/waitlist.webhook.service.js";
import { createWaitlistResendWebhookRouter } from "../src/modules/waitlist/waitlist.webhook.routes.js";

const SECRET_BYTES = Buffer.from("0123456789abcdef0123456789abcdef");
const SECRET = `whsec_${SECRET_BYTES.toString("base64")}`;

function resolveSecretBytes(secret: string): Buffer {
  return secret.startsWith("whsec_")
    ? Buffer.from(secret.slice("whsec_".length), "base64")
    : Buffer.from(secret);
}

function sign(rawBody: string, svixId: string, timestamp: string, secret = SECRET) {
  const signature = createHmac("sha256", resolveSecretBytes(secret))
    .update(`${svixId}.${timestamp}.${rawBody}`)
    .digest("base64");
  return `v1,${signature}`;
}

function eventPayload(type: string, overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    type,
    created_at: "2027-01-15T09:05:00.000Z",
    data: {
      email_id: "provider-email-123",
      created_at: "2027-01-15T09:05:00.000Z",
      ...overrides,
    },
  });
}

function eventInput(
  type = "email.delivered",
  options: {
    rawBody?: string;
    svixId?: string;
    timestamp?: string;
    signature?: string;
    secret?: string;
  } = {},
) {
  const rawBody = options.rawBody ?? eventPayload(type);
  const svixId = options.svixId ?? "svix-event-1";
  const timestamp = options.timestamp ?? String(Math.floor(Date.now() / 1000));
  return {
    rawBody,
    svixId,
    svixTimestamp: timestamp,
    svixSignature:
      options.signature ?? sign(rawBody, svixId, timestamp, options.secret ?? SECRET),
    secret: options.secret ?? SECRET,
  };
}

function webhookApp(options: { enabled?: boolean; secret?: string | null } = {}) {
  const app = express();
  app.use(
    express.json({
      verify: (req, _res, buf) => {
        (req as unknown as { rawBody?: Buffer }).rawBody = buf;
      },
    }),
  );
  app.use(
    "/api/v1/waitlist/webhooks",
    createWaitlistResendWebhookRouter({
      enabled: options.enabled ?? true,
      secret: options.secret === undefined ? SECRET : options.secret,
    }),
  );
  return app;
}

describe("Phase 21E webhook security regression coverage", () => {
  it("rejects missing signature headers at the route with 400 before handler/DB", async () => {
    const app = webhookApp();
    const valid = eventInput();
    for (const missing of ["svix-id", "svix-timestamp", "svix-signature"] as const) {
      let req = request(app)
        .post("/api/v1/waitlist/webhooks/resend")
        .set("Content-Type", "application/json");
      if (missing !== "svix-id") req = req.set("svix-id", valid.svixId);
      if (missing !== "svix-timestamp") {
        req = req.set("svix-timestamp", valid.svixTimestamp);
      }
      if (missing !== "svix-signature") {
        req = req.set("svix-signature", valid.svixSignature);
      }
      const response = await req.send(valid.rawBody);
      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe("VALIDATION_ERROR");
    }
  });

  it("rejects invalid signature format and wrong signatures with 401", async () => {
    const app = webhookApp();
    const valid = eventInput();
    for (const signature of ["invalid", "v1,invalid", "v2,invalid"]) {
      const response = await request(app)
        .post("/api/v1/waitlist/webhooks/resend")
        .set("Content-Type", "application/json")
        .set("svix-id", valid.svixId)
        .set("svix-timestamp", valid.svixTimestamp)
        .set("svix-signature", signature)
        .send(valid.rawBody);
      expect(response.status).toBe(401);
      expect(response.body.error.code).toBe("INVALID_WAITLIST_WEBHOOK_SIGNATURE");
    }

    const wrongSecret = eventInput("email.delivered", {
      secret: `whsec_${Buffer.from("fedcba9876543210fedcba9876543210").toString("base64")}`,
    });
    const forged = await request(app)
      .post("/api/v1/waitlist/webhooks/resend")
      .set("Content-Type", "application/json")
      .set("svix-id", wrongSecret.svixId)
      .set("svix-timestamp", wrongSecret.svixTimestamp)
      .set("svix-signature", wrongSecret.svixSignature)
      .send(wrongSecret.rawBody);
    expect(forged.status).toBe(401);
    expect(forged.body.error.code).toBe("INVALID_WAITLIST_WEBHOOK_SIGNATURE");
  });

  it("rejects expired and far-future timestamps with 401", async () => {
    const app = webhookApp();
    const nowSeconds = Math.floor(Date.now() / 1000);
    for (const timestamp of [String(nowSeconds - 600), String(nowSeconds + 600)]) {
      const signed = eventInput("email.delivered", { timestamp });
      const response = await request(app)
        .post("/api/v1/waitlist/webhooks/resend")
        .set("Content-Type", "application/json")
        .set("svix-id", signed.svixId)
        .set("svix-timestamp", signed.svixTimestamp)
        .set("svix-signature", signed.svixSignature)
        .send(signed.rawBody);
      expect(response.status).toBe(401);
      expect(response.body.error.code).toBe("INVALID_WAITLIST_WEBHOOK_SIGNATURE");
    }
  });

  it("rejects malformed signed payloads before any database ingest", async () => {
    const malformedJson = "{not-json";
    const signedMalformed = eventInput("email.delivered", {
      rawBody: malformedJson,
    });
    await expect(
      handleVerifiedWaitlistResendWebhook(signedMalformed),
    ).rejects.toMatchObject({ kind: "MALFORMED_PAYLOAD" });

    const missingEmailId = eventPayload("email.delivered", { email_id: "" });
    const signedMissing = eventInput("email.delivered", {
      rawBody: missingEmailId,
    });
    await expect(
      handleVerifiedWaitlistResendWebhook(signedMissing),
    ).rejects.toMatchObject({ kind: "MALFORMED_PAYLOAD" });
  });

  it("ignores unsupported signed event types without database ingest", async () => {
    const signed = eventInput("email.opened");
    const result = await handleVerifiedWaitlistResendWebhook(signed);
    expect(result).toMatchObject({ ignored: true, applied: false });
  });

  it("verifies and parses a valid signed payload", () => {
    const signed = eventInput("email.delivered");
    const verified = verifyWaitlistResendWebhookSignature(signed);
    expect(verified).toMatchObject({ type: "email.delivered" });

    const parsed = parseVerifiedWaitlistResendWebhook(signed);
    expect(parsed).toMatchObject({
      svixId: "svix-event-1",
      eventType: "email.delivered",
      providerEmailId: "provider-email-123",
      occurredAt: new Date("2027-01-15T09:05:00.000Z"),
      deliveryStatus: "DELIVERED",
    });
  });

  it("fails closed on disabled webhook configuration, missing secret, and invalid secret", async () => {
    const valid = eventInput();
    const disabledApp = webhookApp({ enabled: false, secret: SECRET });
    const disabledResponse = await request(disabledApp)
      .post("/api/v1/waitlist/webhooks/resend")
      .set("Content-Type", "application/json")
      .set("svix-id", valid.svixId)
      .set("svix-timestamp", valid.svixTimestamp)
      .set("svix-signature", valid.svixSignature)
      .send(valid.rawBody);
    expect(disabledResponse.status).toBe(404);

    const noSecretApp = webhookApp({ enabled: true, secret: null });
    const noSecretResponse = await request(noSecretApp)
      .post("/api/v1/waitlist/webhooks/resend")
      .set("Content-Type", "application/json")
      .set("svix-id", valid.svixId)
      .set("svix-timestamp", valid.svixTimestamp)
      .set("svix-signature", valid.svixSignature)
      .send(valid.rawBody);
    expect(noSecretResponse.status).toBe(503);

    const invalidSecret = eventInput("email.delivered", {
      secret: "not-a-valid-webhook-secret",
    });
    expect(() => verifyWaitlistResendWebhookSignature(invalidSecret)).toThrow(
      WaitlistWebhookError,
    );
  });
});

import { describe, expect, it, vi } from "vitest";
import { ShiprocketProviderWebhookService } from "../src/modules/provider/webhook/shiprocket-provider-webhook.service.js";
import { InMemoryProviderWebhookEventRepository } from "./helpers/in-memory-provider-webhook-event-repository.js";

const webhookTestState = vi.hoisted(() => ({
  enabled: true,
  token: "ingress-test-secret",
}));

vi.mock("../src/config/env.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/config/env.js")>();
  return {
    ...actual,
    get env() {
      return {
        ...actual.env,
        SHIPROCKET_WEBHOOK_ENABLED: webhookTestState.enabled,
        SHIPROCKET_WEBHOOK_TOKEN: webhookTestState.token,
      };
    },
    requireShiprocketWebhookApiKey: () => webhookTestState.token,
  };
});

describe("Shiprocket webhook ingress persistence", () => {
  it("persists auth failure before returning 401", async () => {
    const repo = new InMemoryProviderWebhookEventRepository();
    const service = new ShiprocketProviderWebhookService(repo);
    await expect(
      service.handle({
        requestId: "req-auth-fail",
        rawBody: JSON.stringify({ awb: "X" }),
        apiKey: "wrong",
      }),
    ).rejects.toMatchObject({ statusCode: 401 });

    const rows = [...repo.events.values()];
    expect(rows).toHaveLength(1);
    expect(rows[0]?.eventType).toBe("INGRESS_AUTH_FAILED");
    expect(rows[0]?.signatureVerified).toBe(false);
    expect(rows[0]?.processingStatus).toBe("IGNORED");
  });

  it("persists malformed JSON before returning 400", async () => {
    const repo = new InMemoryProviderWebhookEventRepository();
    const service = new ShiprocketProviderWebhookService(repo);
    await expect(
      service.handle({
        requestId: "req-malformed",
        rawBody: "{not-json",
        apiKey: webhookTestState.token,
      }),
    ).rejects.toMatchObject({ statusCode: 400 });

    const rows = [...repo.events.values()];
    expect(rows.some((row) => row.eventType === "INGRESS_MALFORMED_JSON")).toBe(true);
  });
});

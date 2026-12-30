import { afterEach, describe, expect, it, vi } from "vitest";
import { parseBackendJson } from "../../admin-panel/src/lib/backendClient.ts";
import { handleSettingsGet } from "../../admin-panel/src/lib/bff/settingsHandlers.ts";
import { handleIntegrationsStatusGet } from "../../admin-panel/src/lib/bff/integrationHandlers.ts";
import { handleProvidersListGet } from "../../admin-panel/src/lib/bff/providerHandlers.ts";
import { handleCustomerDetailGet } from "../../admin-panel/src/lib/bff/customerHandlers.ts";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const VALID_CUSTOMER_ID = "00000000-0000-4000-8000-000000000001";

describe("admin-panel BFF handler consistency", () => {
  const originalBackendUrl = process.env.BACKEND_API_URL;

  afterEach(() => {
    if (originalBackendUrl === undefined) {
      delete process.env.BACKEND_API_URL;
    } else {
      process.env.BACKEND_API_URL = originalBackendUrl;
    }
  });

  it("settings GET uses shared proxy envelope", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(jsonResponse({ success: true, data: { foo: "bar" } }));
    const response = await handleSettingsGet({ fetch, parse: parseBackendJson });
    expect(fetch).toHaveBeenCalledWith("/api/v1/admin/settings");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true, data: { foo: "bar" } });
  });

  it("integrations status enriches webhook URLs through shared proxy/session handling", async () => {
    process.env.BACKEND_API_URL = "http://backend.example";
    const fetch = vi.fn().mockResolvedValue(
      jsonResponse({
        success: true,
        data: {
          categories: [
            {
              key: "provider",
              label: "Provider",
              items: [
                {
                  key: "webhook",
                  label: "Webhook",
                  status: "connected",
                  detail: "ok",
                  metadata: { webhookPath: "/api/v1/providers/webhooks/shiprocket" },
                },
              ],
            },
          ],
        },
      }),
    );

    const response = await handleIntegrationsStatusGet({
      fetch,
      parse: parseBackendJson,
    });
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      data: { categories: Array<{ items: Array<{ webhookUrl?: string }> }> };
    };
    expect(body.data.categories[0]?.items[0]?.webhookUrl).toBe(
      "http://backend.example/api/v1/providers/webhooks/shiprocket",
    );
  });

  it("providers list defaults missing data to an empty array", async () => {
    const fetch = vi.fn().mockResolvedValue(jsonResponse({ success: true }));
    const response = await handleProvidersListGet({
      fetch,
      parse: parseBackendJson,
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true, data: [] });
  });

  it("customer detail handler forwards validated UUID path", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(
        jsonResponse({ success: true, data: { id: VALID_CUSTOMER_ID } }),
      );
    const response = await handleCustomerDetailGet(VALID_CUSTOMER_ID, {
      fetch,
      parse: parseBackendJson,
    });
    expect(response.status).toBe(200);
    expect(fetch).toHaveBeenCalledWith(`/api/v1/admin/customers/${VALID_CUSTOMER_ID}`);
  });
});

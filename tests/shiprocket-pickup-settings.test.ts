import { describe, expect, it, vi } from "vitest";
import type { ShiprocketAuthService } from "../src/modules/provider/adapters/shiprocket/shiprocket-auth.service.js";
import {
  findPickupLocationByNickname,
  ShiprocketPickupSettingsService,
} from "../src/modules/provider/adapters/shiprocket/shiprocket-pickup-settings.service.js";
import {
  redactAddPickupRequest,
  resolveMohaliPickupRegistrationPayload,
  SHIPROCKET_CONTROLLED_PICKUP_NICKNAME,
} from "../src/modules/provider/adapters/shiprocket/shiprocket-pickup-location-register.lib.js";

vi.mock("../src/config/env.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/config/env.js")>();
  return {
    ...actual,
    env: {
      ...actual.env,
      SHIPROCKET_ENABLED: true,
      SHIPROCKET_AUTH_EMAIL: "ops@example.test",
    },
  };
});

describe("Shiprocket pickup settings", () => {
  it("finds pickup location by nickname case-insensitively", () => {
    const match = findPickupLocationByNickname(
      [
        {
          id: "99",
          pickupLocation: "doot mohali sector 70",
          name: "Doot",
          city: "Mohali",
          state: "Punjab",
          pinCode: "160071",
          country: "India",
          raw: {},
        },
      ],
      SHIPROCKET_CONTROLLED_PICKUP_NICKNAME,
    );
    expect(match?.id).toBe("99");
  });

  it("builds validated Mohali registration payload", () => {
    const { payload, missingFields } = resolveMohaliPickupRegistrationPayload({
      contactName: "Doot Ops",
      contactPhone: "9876543210",
    });
    expect(missingFields).toEqual([]);
    expect(payload?.pickup_location).toBe(SHIPROCKET_CONTROLLED_PICKUP_NICKNAME);
    expect(payload?.pin_code).toBe("160071");
    const redacted = redactAddPickupRequest(payload!);
    expect(String(redacted.phone)).toMatch(/\*\*\*/);
  });

  it("lists pickup locations from GET response", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      headers: new Headers({ "content-type": "application/json" }),
      text: async () =>
        JSON.stringify({
          data: {
            shipping_address: [
              {
                id: 123,
                pickup_location: SHIPROCKET_CONTROLLED_PICKUP_NICKNAME,
                pin_code: "160071",
              },
            ],
          },
        }),
    }));

    const { ProviderHttpClient } =
      await import("../src/modules/provider/adapters/provider-http-client.js");

    const http = new ProviderHttpClient(fetchMock as typeof fetch);
    const auth = {
      getBearerToken: vi.fn(async () => "token"),
      invalidateMemoryCache: vi.fn(),
    } as unknown as ShiprocketAuthService;

    const service = new ShiprocketPickupSettingsService(http, auth);
    const result = await service.listPickupLocations({
      requestId: "req-1",
      config: {
        providerId: "p1",
        providerCode: "SHIPROCKET",
        environment: "LIVE",
        status: "ACTIVE",
        enabled: true,
        integrationStatus: "READY",
        baseUrl: "https://apiv2.shiprocket.in",
        timeoutMs: 5000,
        connectTimeoutMs: 5000,
        maxRetries: 0,
        retryDelayMs: 0,
        capabilities: [],
        services: [],
        credentials: {},
      },
    });

    expect(result.locations).toHaveLength(1);
    expect(result.locations[0]?.pickupLocation).toBe(
      SHIPROCKET_CONTROLLED_PICKUP_NICKNAME,
    );
  });
});

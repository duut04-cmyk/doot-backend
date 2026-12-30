import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/config/env.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/config/env.js")>();
  return {
    ...actual,
    env: {
      ...actual.env,
      SHIPROCKET_ENABLED: true,
      SHIPROCKET_AUTH_EMAIL: "sandbox@example.com",
      SHIPROCKET_AUTH_PASSWORD: "secret-password",
      GOOGLE_GEOCODING_API_KEY: "geocode-key",
    },
  };
});

import { GoogleGeocodingClient } from "../src/infrastructure/geocoding/google-geocoding.client.js";
import { parseShiprocketHyperlocalServiceability } from "../src/modules/provider/adapters/shiprocket/shiprocket-hyperlocal.parser.js";
import { ShiprocketHyperlocalServiceabilityService } from "../src/modules/provider/adapters/shiprocket/shiprocket-hyperlocal.serviceability.js";
import { ShiprocketAuthService } from "../src/modules/provider/adapters/shiprocket/shiprocket-auth.service.js";
import { InMemoryShiprocketAuthRefreshLock } from "../src/modules/provider/adapters/shiprocket/shiprocket-auth-refresh.lock.js";
import { InMemoryProviderAuthTokenRepository } from "./helpers/in-memory-provider-auth-token.repository.js";
import type { ProviderRuntimeConfig } from "../src/modules/provider/adapters/provider-config.types.js";
import type { ServiceabilityRequest } from "../src/modules/provider/contracts/serviceability.js";
import { SHIPROCKET_FIRST_LIVE_ROUTE_MOH70_CHD22 } from "../src/modules/provider/adapters/shiprocket/shiprocket-first-live-fixture.js";

const fixtureDir = join(dirname(fileURLToPath(import.meta.url)), "fixtures/shiprocket");

const runtimeConfig: ProviderRuntimeConfig = {
  providerId: "provider-id",
  providerCode: "SHIPROCKET",
  environment: "SANDBOX",
  status: "ACTIVE",
  enabled: true,
  integrationStatus: "READY",
  baseUrl: "https://api-sandbox.shiprocket.in",
  timeoutMs: 5000,
  connectTimeoutMs: 5000,
  maxRetries: 0,
  retryDelayMs: 0,
  capabilities: ["SERVICEABILITY", "PRICING"],
  services: [],
  credentials: {},
};

const baseRequest: ServiceabilityRequest = {
  pickup: {
    addressText: "Pickup",
    contactName: "A",
    contactPhoneCountryCode: "+91",
    contactPhoneNumber: "9876543210",
    instructions: null,
    latitude: 28.6315,
    longitude: 77.2167,
  },
  drop: {
    addressText: "Drop",
    contactName: "B",
    contactPhoneCountryCode: "+91",
    contactPhoneNumber: "9811122233",
    instructions: null,
    latitude: 28.7041,
    longitude: 77.1025,
  },
  package: {
    packageType: "FOOD",
    weightKg: 1.2,
    lengthCm: null,
    widthCm: null,
    heightCm: null,
    quantity: 1,
    description: null,
  },
  schedule: {
    mode: "ASAP",
    timezone: "Asia/Kolkata",
    scheduledAt: null,
    windowStart: null,
    windowEnd: null,
  },
  requirements: [],
  specialInstructions: null,
};

describe("Shiprocket hyperlocal serviceability", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("parses multi-rate success fixture into candidates", () => {
    const fixture = JSON.parse(
      readFileSync(join(fixtureDir, "hyperlocal-serviceability-success.json"), "utf8"),
    );
    const parsed = parseShiprocketHyperlocalServiceability(fixture);
    expect(parsed.candidates).toHaveLength(2);
    expect(parsed.candidates[0]?.amountInr).toBe(89.5);
    expect(parsed.candidates[1]?.amountInr).toBe(72);
  });

  it("treats empty data as serviceable=false without error", () => {
    const fixture = JSON.parse(
      readFileSync(join(fixtureDir, "hyperlocal-serviceability-empty.json"), "utf8"),
    );
    const parsed = parseShiprocketHyperlocalServiceability(fixture);
    expect(parsed.success).toBe(true);
    expect(parsed.candidates).toHaveLength(0);
  });

  it("fetchRates returns zero candidates for status=false no serviceability (HTTP 200)", async () => {
    const loginFixture = JSON.parse(
      readFileSync(join(fixtureDir, "auth-login-success.json"), "utf8"),
    );
    const noSvcFixture = JSON.parse(
      readFileSync(
        join(fixtureDir, "hyperlocal-serviceability-no-serviceability.json"),
        "utf8",
      ),
    );

    const geocodeFetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            status: "OK",
            results: [
              {
                address_components: [
                  { long_name: "132001", short_name: "132001", types: ["postal_code"] },
                ],
              },
            ],
          }),
          { status: 200 },
        ),
    );
    const geocoding = new GoogleGeocodingClient(geocodeFetch as typeof fetch);

    const httpFetch = vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      if (method === "POST" && url.includes("/auth/login")) {
        return new Response(JSON.stringify(loginFixture), { status: 200 });
      }
      if (method === "GET" && url.includes("/courier/serviceability")) {
        return new Response(JSON.stringify(noSvcFixture), { status: 200 });
      }
      return new Response("not found", { status: 404 });
    });

    const { ProviderHttpClient } =
      await import("../src/modules/provider/adapters/provider-http-client.js");
    const http = new ProviderHttpClient(httpFetch as typeof fetch);
    const auth = new ShiprocketAuthService(
      http,
      new InMemoryProviderAuthTokenRepository(),
      new InMemoryShiprocketAuthRefreshLock(),
    );
    auth.clearCacheForTests();

    const service = new ShiprocketHyperlocalServiceabilityService(
      http,
      auth,
      geocoding,
    );
    const result = await service.fetchRates(baseRequest, {
      requestId: "req-hl-no-svc",
      config: runtimeConfig,
    });

    expect(result.candidates).toHaveLength(0);
    expect(result.serviceability.serviceable).toBe(false);
    expect(result.serviceability.reason).toBe("No serviceability found");
  });

  it("fetchRates throws on HTTP 401 provider failure", async () => {
    const geocodeFetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            status: "OK",
            results: [
              {
                address_components: [
                  { long_name: "110001", short_name: "110001", types: ["postal_code"] },
                ],
              },
            ],
          }),
          { status: 200 },
        ),
    );
    const geocoding = new GoogleGeocodingClient(geocodeFetch as typeof fetch);
    const httpFetch = vi.fn(async () => new Response("unauthorized", { status: 401 }));
    const { ProviderHttpClient } =
      await import("../src/modules/provider/adapters/provider-http-client.js");
    const http = new ProviderHttpClient(httpFetch as typeof fetch);
    const auth = new ShiprocketAuthService(
      http,
      new InMemoryProviderAuthTokenRepository(),
      new InMemoryShiprocketAuthRefreshLock(),
    );
    const service = new ShiprocketHyperlocalServiceabilityService(
      http,
      auth,
      geocoding,
    );

    await expect(
      service.fetchRates(baseRequest, { requestId: "req-401", config: runtimeConfig }),
    ).rejects.toMatchObject({ category: "PROVIDER_AUTHENTICATION_ERROR" });
  });

  it("fetchRates throws on malformed serviceability JSON body", async () => {
    const loginFixture = JSON.parse(
      readFileSync(join(fixtureDir, "auth-login-success.json"), "utf8"),
    );
    const geocodeFetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            status: "OK",
            results: [
              {
                address_components: [
                  { long_name: "110001", short_name: "110001", types: ["postal_code"] },
                ],
              },
            ],
          }),
          { status: 200 },
        ),
    );
    const geocoding = new GoogleGeocodingClient(geocodeFetch as typeof fetch);
    const httpFetch = vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      if (method === "POST" && url.includes("/auth/login")) {
        return new Response(JSON.stringify(loginFixture), { status: 200 });
      }
      if (method === "GET" && url.includes("/courier/serviceability")) {
        return new Response(JSON.stringify({}), { status: 200 });
      }
      return new Response("not found", { status: 404 });
    });
    const { ProviderHttpClient } =
      await import("../src/modules/provider/adapters/provider-http-client.js");
    const http = new ProviderHttpClient(httpFetch as typeof fetch);
    const auth = new ShiprocketAuthService(
      http,
      new InMemoryProviderAuthTokenRepository(),
      new InMemoryShiprocketAuthRefreshLock(),
    );
    auth.clearCacheForTests();
    const service = new ShiprocketHyperlocalServiceabilityService(
      http,
      auth,
      geocoding,
    );

    await expect(
      service.fetchRates(baseRequest, {
        requestId: "req-malformed",
        config: runtimeConfig,
      }),
    ).rejects.toMatchObject({ category: "PROVIDER_UNKNOWN_ERROR" });
  });

  it("fetchRates geocodes, authenticates, and returns quote candidates", async () => {
    const loginFixture = JSON.parse(
      readFileSync(join(fixtureDir, "auth-login-success.json"), "utf8"),
    );
    const serviceabilityFixture = JSON.parse(
      readFileSync(join(fixtureDir, "hyperlocal-serviceability-success.json"), "utf8"),
    );

    const geocodeFetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            status: "OK",
            results: [
              {
                address_components: [
                  { long_name: "110001", short_name: "110001", types: ["postal_code"] },
                ],
              },
            ],
          }),
          { status: 200 },
        ),
    );
    const geocoding = new GoogleGeocodingClient(geocodeFetch as typeof fetch);

    const httpFetch = vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      if (method === "POST" && url.includes("/auth/login")) {
        return new Response(JSON.stringify(loginFixture), { status: 200 });
      }
      if (method === "GET" && url.includes("/courier/serviceability")) {
        expect(url).toContain("is_new_hyperlocal=1");
        expect(url).toContain("cod=0");
        expect(url).toContain("weight=1.2");
        const headers = init?.headers as Record<string, string> | undefined;
        const accept =
          headers?.Accept ??
          headers?.accept ??
          (headers && "get" in headers
            ? (headers as Headers).get("accept")
            : undefined);
        expect(accept).toBe("application/json");
        return new Response(JSON.stringify(serviceabilityFixture), { status: 200 });
      }
      return new Response("not found", { status: 404 });
    });

    const { ProviderHttpClient } =
      await import("../src/modules/provider/adapters/provider-http-client.js");
    const http = new ProviderHttpClient(httpFetch as typeof fetch);
    const auth = new ShiprocketAuthService(
      http,
      new InMemoryProviderAuthTokenRepository(),
      new InMemoryShiprocketAuthRefreshLock(),
    );
    auth.clearCacheForTests();

    const service = new ShiprocketHyperlocalServiceabilityService(
      http,
      auth,
      geocoding,
    );
    const result = await service.fetchRates(baseRequest, {
      requestId: "req-hl-1",
      config: runtimeConfig,
    });

    expect(result.candidates).toHaveLength(2);
    expect(result.serviceability.serviceable).toBe(true);
    expect(result.pickupPostcode).toBe("110001");
  });

  it("uses evidence PINs for moh70-chd22 coords when geocode returns other postcodes", async () => {
    const loginFixture = JSON.parse(
      readFileSync(join(fixtureDir, "auth-login-success.json"), "utf8"),
    );
    const serviceabilityFixture = JSON.parse(
      readFileSync(join(fixtureDir, "hyperlocal-serviceability-success.json"), "utf8"),
    );
    const route = SHIPROCKET_FIRST_LIVE_ROUTE_MOH70_CHD22;

    const geocodeFetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            status: "OK",
            results: [
              {
                address_components: [
                  { long_name: "110001", short_name: "110001", types: ["postal_code"] },
                ],
              },
            ],
          }),
          { status: 200 },
        ),
    );
    const geocoding = new GoogleGeocodingClient(geocodeFetch as typeof fetch);

    let serviceabilityUrl = "";
    const httpFetch = vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      if (method === "POST" && url.includes("/auth/login")) {
        return new Response(JSON.stringify(loginFixture), { status: 200 });
      }
      if (method === "GET" && url.includes("/courier/serviceability")) {
        serviceabilityUrl = url;
        return new Response(JSON.stringify(serviceabilityFixture), { status: 200 });
      }
      return new Response("not found", { status: 404 });
    });

    const { ProviderHttpClient } =
      await import("../src/modules/provider/adapters/provider-http-client.js");
    const http = new ProviderHttpClient(httpFetch as typeof fetch);
    const auth = new ShiprocketAuthService(
      http,
      new InMemoryProviderAuthTokenRepository(),
      new InMemoryShiprocketAuthRefreshLock(),
    );
    auth.clearCacheForTests();

    const service = new ShiprocketHyperlocalServiceabilityService(
      http,
      auth,
      geocoding,
    );
    const mohRequest: ServiceabilityRequest = {
      ...baseRequest,
      pickup: {
        ...baseRequest.pickup,
        latitude: route.pickup.latitude,
        longitude: route.pickup.longitude,
      },
      drop: {
        ...baseRequest.drop,
        latitude: route.drop.latitude,
        longitude: route.drop.longitude,
      },
    };
    const result = await service.fetchRates(mohRequest, {
      requestId: "req-hl-moh70",
      config: runtimeConfig,
    });

    expect(result.pickupPostcode).toBe("160071");
    expect(result.deliveryPostcode).toBe("160022");
    expect(serviceabilityUrl).toContain("pickup_postcode=160071");
    expect(serviceabilityUrl).toContain("delivery_postcode=160022");
    expect(result.candidates[0]?.providerMetadata.shiprocketPickupPostcode).toBe(
      "160071",
    );
    expect(result.candidates[0]?.providerMetadata.shiprocketDeliveryPostcode).toBe(
      "160022",
    );
    expect(geocodeFetch).not.toHaveBeenCalled();
  });
});

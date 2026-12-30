import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { envSchema } from "../src/config/env.js";
import { baseSafeProductionEnv } from "./helpers/safe-production-env.js";

const productionCashfreeEnv = {
  ...baseSafeProductionEnv,
  CASHFREE_ENVIRONMENT: "production",
} as const;

describe("Cashfree environment-mode configuration", () => {
  it("accepts production Cashfree configuration when NODE_ENV=production", () => {
    const parsed = envSchema.safeParse(productionCashfreeEnv);
    expect(parsed.success).toBe(true);
  });

  it("rejects sandbox Cashfree environment when NODE_ENV=production", () => {
    const parsed = envSchema.safeParse({
      ...baseSafeProductionEnv,
      CASHFREE_ENVIRONMENT: "sandbox",
    });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(
        parsed.error.issues.some(
          (issue) =>
            issue.path.includes("CASHFREE_ENVIRONMENT") &&
            /must be production/i.test(issue.message),
        ),
      ).toBe(true);
    }
  });

  it("rejects production Cashfree environment outside NODE_ENV=production", () => {
    const parsed = envSchema.safeParse({
      ...productionCashfreeEnv,
      NODE_ENV: "development",
      PAYMENT_GATEWAY: "cashfree",
      CASHFREE_ENABLED: "true",
    });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(
        parsed.error.issues.some(
          (issue) =>
            issue.path.includes("CASHFREE_ENVIRONMENT") &&
            /requires NODE_ENV=production/i.test(issue.message),
        ),
      ).toBe(true);
    }
  });

  it.each(["CASHFREE_CLIENT_ID", "CASHFREE_CLIENT_SECRET"] as const)(
    "fails safely when %s is missing in production",
    (field) => {
      const parsed = envSchema.safeParse({
        ...productionCashfreeEnv,
        [field]: undefined,
      });
      expect(parsed.success).toBe(false);
      if (!parsed.success) {
        expect(parsed.error.issues.some((issue) => issue.path.includes(field))).toBe(
          true,
        );
      }
    },
  );
});

describe("Cashfree runtime helpers with production and sandbox env", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.resetModules();
  });

  it("uses production PG base URL and credentials only for production mode", async () => {
    process.env = {
      ...originalEnv,
      NODE_ENV: "production",
      JWT_ACCESS_SECRET: "x".repeat(32),
      PAYMENT_GATEWAY: "cashfree",
      CASHFREE_ENABLED: "true",
      CASHFREE_ENVIRONMENT: "production",
      CASHFREE_CLIENT_ID: "synthetic-prod-client-id",
      CASHFREE_CLIENT_SECRET: "synthetic-prod-client-secret",
      CASHFREE_API_VERSION: "2025-01-01",
      SMS_PROVIDER: "twilio",
      TWILIO_ACCOUNT_SID: "ACtest123456789",
      TWILIO_AUTH_TOKEN: "synthetic-twilio-token",
      TWILIO_FROM_NUMBER: "+15550001111",
      ENABLE_DEV_DELIVERY_SIMULATE: "false",
      EXPOSE_OTP_FOR_CERTIFICATION: "false",
      SHIPROCKET_CONTROLLED_FIRST_LIVE_ORCHESTRATION_ENABLED: "false",
      ENABLE_MOCK_PROVIDER_ADAPTER: "false",
      ORCHESTRATION_MOCK_ONLY: "false",
      FRONTEND_URL: "https://app.example.com",
      ADMIN_FRONTEND_URL: "https://admin.example.com",
      CASHFREE_RETURN_URL: "https://app.example.com/checkout/success",
      CASHFREE_NOTIFY_URL: "https://api.example.com/api/v1/payment/webhook",
    };
    const envModule = await import("../src/config/env.js");
    expect(envModule.getCashfreePgBaseUrl()).toBe("https://api.cashfree.com/pg");
    expect(envModule.isCashfreeConfigured()).toBe(true);
    expect(envModule.requireCashfreeCredentials()).toEqual({
      clientId: "synthetic-prod-client-id",
      clientSecret: "synthetic-prod-client-secret",
      apiVersion: "2025-01-01",
    });
  });

  it("uses sandbox PG base URL and credentials in non-production mode", async () => {
    process.env = {
      ...originalEnv,
      NODE_ENV: "development",
      JWT_ACCESS_SECRET: "x".repeat(32),
      PAYMENT_GATEWAY: "cashfree",
      CASHFREE_ENABLED: "true",
      CASHFREE_ENVIRONMENT: "sandbox",
      CASHFREE_CLIENT_ID: "synthetic-sandbox-client-id",
      CASHFREE_CLIENT_SECRET: "synthetic-sandbox-client-secret",
      CASHFREE_API_VERSION: "2025-01-01",
    };
    const envModule = await import("../src/config/env.js");
    expect(envModule.getCashfreePgBaseUrl()).toBe("https://sandbox.cashfree.com/pg");
    expect(envModule.isCashfreeConfigured()).toBe(true);
    expect(envModule.requireCashfreeCredentials()).toEqual({
      clientId: "synthetic-sandbox-client-id",
      clientSecret: "synthetic-sandbox-client-secret",
      apiVersion: "2025-01-01",
    });
  });

  it("fails closed at module load when sandbox credentials are selected in production", async () => {
    process.env = {
      ...originalEnv,
      NODE_ENV: "production",
      JWT_ACCESS_SECRET: "x".repeat(32),
      PAYMENT_GATEWAY: "cashfree",
      CASHFREE_ENABLED: "true",
      CASHFREE_ENVIRONMENT: "sandbox",
      CASHFREE_CLIENT_ID: "synthetic-id",
      CASHFREE_CLIENT_SECRET: "synthetic-secret",
      SMS_PROVIDER: "twilio",
      TWILIO_ACCOUNT_SID: "ACtest123456789",
      TWILIO_AUTH_TOKEN: "synthetic-twilio-token",
      TWILIO_FROM_NUMBER: "+15550001111",
      FRONTEND_URL: "https://app.example.com",
      ADMIN_FRONTEND_URL: "https://admin.example.com",
      CASHFREE_RETURN_URL: "https://app.example.com/checkout/success",
      CASHFREE_NOTIFY_URL: "https://api.example.com/api/v1/payment/webhook",
    };
    await expect(import("../src/config/env.js")).rejects.toThrow(
      /Invalid environment configuration/,
    );
  });
});

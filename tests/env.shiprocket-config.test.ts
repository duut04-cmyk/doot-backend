import { describe, expect, it } from "vitest";
import { envSchema } from "../src/config/env.js";
import { baseSafeProductionEnv } from "./helpers/safe-production-env.js";

const baseProductionEnv = {
  ...baseSafeProductionEnv,
  SHIPROCKET_ENABLED: "true",
  SHIPROCKET_API_BASE_URL: "https://api-sandbox.shiprocket.in",
  SHIPROCKET_AUTH_EMAIL: "sandbox@example.com",
  SHIPROCKET_AUTH_PASSWORD: "secret",
};

describe("Shiprocket environment validation", () => {
  it("defaults SHIPROCKET_BOOKING_ENABLED to false", () => {
    const parsed = envSchema.safeParse({
      NODE_ENV: "test",
      JWT_ACCESS_SECRET: "x".repeat(32),
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.SHIPROCKET_BOOKING_ENABLED).toBe(false);
      expect(parsed.data.SHIPROCKET_CUSTOMER_NAME_RATE_BOOKING_ENABLED).toBe(false);
      expect(parsed.data.SHIPROCKET_AWB_COURIER_POLICY).toBe(
        "REQUIRE_QUOTE_COURIER_ID",
      );
    }
  });

  it("requires absorption cap and default AWB policy when name-rate booking enabled", () => {
    const missingCap = envSchema.safeParse({
      NODE_ENV: "test",
      JWT_ACCESS_SECRET: "x".repeat(32),
      SHIPROCKET_CUSTOMER_NAME_RATE_BOOKING_ENABLED: "true",
      SHIPROCKET_AWB_COURIER_POLICY: "ALLOW_PROVIDER_DEFAULT_ASSIGN",
    });
    expect(missingCap.success).toBe(false);

    const ok = envSchema.safeParse({
      NODE_ENV: "test",
      JWT_ACCESS_SECRET: "x".repeat(32),
      SHIPROCKET_CUSTOMER_NAME_RATE_BOOKING_ENABLED: "true",
      SHIPROCKET_AWB_COURIER_POLICY: "ALLOW_PROVIDER_DEFAULT_ASSIGN",
      SHIPROCKET_PROVIDER_COST_ABSORPTION_MAX_INR: "28",
    });
    expect(ok.success).toBe(true);
  });

  it("rejects invalid SHIPROCKET_AWB_COURIER_POLICY", () => {
    const parsed = envSchema.safeParse({
      NODE_ENV: "test",
      JWT_ACCESS_SECRET: "x".repeat(32),
      SHIPROCKET_AWB_COURIER_POLICY: "INVALID",
    });
    expect(parsed.success).toBe(false);
  });

  it("requires SHIPROCKET_PICKUP_LOCATION when booking is enabled in production", () => {
    const parsed = envSchema.safeParse({
      ...baseProductionEnv,
      SHIPROCKET_BOOKING_ENABLED: "true",
    });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(
        parsed.error.issues.some((issue) =>
          issue.path.includes("SHIPROCKET_PICKUP_LOCATION"),
        ),
      ).toBe(true);
    }
  });

  it("requires SHIPROCKET_ENABLED when booking is enabled in production", () => {
    const parsed = envSchema.safeParse({
      ...baseSafeProductionEnv,
      SHIPROCKET_BOOKING_ENABLED: "true",
      SHIPROCKET_PICKUP_LOCATION: "Doot Warehouse",
    });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(
        parsed.error.issues.some((issue) =>
          issue.path.includes("SHIPROCKET_BOOKING_ENABLED"),
        ),
      ).toBe(true);
    }
  });

  it("rejects controlled first-live orchestration in production", () => {
    const parsed = envSchema.safeParse({
      ...baseSafeProductionEnv,
      SHIPROCKET_ENABLED: "true",
      SHIPROCKET_AUTH_EMAIL: "sandbox@example.com",
      SHIPROCKET_AUTH_PASSWORD: "secret",
      SHIPROCKET_CONTROLLED_FIRST_LIVE_ORCHESTRATION_ENABLED: "true",
      SHIPROCKET_AWB_COURIER_POLICY: "ALLOW_PROVIDER_DEFAULT_ASSIGN",
    });
    expect(parsed.success).toBe(false);
  });

  it("requires ALLOW_PROVIDER_DEFAULT_ASSIGN when controlled orchestration enabled", () => {
    const parsed = envSchema.safeParse({
      NODE_ENV: "development",
      JWT_ACCESS_SECRET: "x".repeat(32),
      SHIPROCKET_ENABLED: "true",
      SHIPROCKET_CONTROLLED_FIRST_LIVE_ORCHESTRATION_ENABLED: "true",
    });
    expect(parsed.success).toBe(false);
  });

  it("accepts booking configuration when pickup location is set", () => {
    const parsed = envSchema.safeParse({
      ...baseProductionEnv,
      SHIPROCKET_BOOKING_ENABLED: "true",
      SHIPROCKET_PICKUP_LOCATION: "Doot Warehouse",
    });
    expect(parsed.success).toBe(true);
  });

  it("rejects conflicting SHIPROCKET_WEBHOOK_TOKEN and SHIPROCKET_WEBHOOK_API_KEY", () => {
    const parsed = envSchema.safeParse({
      NODE_ENV: "development",
      JWT_ACCESS_SECRET: "x".repeat(32),
      SHIPROCKET_WEBHOOK_TOKEN: "token-a",
      SHIPROCKET_WEBHOOK_API_KEY: "token-b",
    });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(
        parsed.error.issues.some((issue) =>
          issue.path.includes("SHIPROCKET_WEBHOOK_TOKEN"),
        ),
      ).toBe(true);
      expect(
        parsed.error.issues.every(
          (issue) =>
            !issue.message.includes("token-a") && !issue.message.includes("token-b"),
        ),
      ).toBe(true);
    }
  });

  it("accepts matching SHIPROCKET_WEBHOOK_TOKEN and SHIPROCKET_WEBHOOK_API_KEY", () => {
    const parsed = envSchema.safeParse({
      NODE_ENV: "development",
      JWT_ACCESS_SECRET: "x".repeat(32),
      SHIPROCKET_WEBHOOK_TOKEN: "same-secret",
      SHIPROCKET_WEBHOOK_API_KEY: "same-secret",
      SHIPROCKET_WEBHOOK_ENABLED: "true",
    });
    expect(parsed.success).toBe(true);
  });

  it("requires webhook secret when enabled in non-test environments", () => {
    const parsed = envSchema.safeParse({
      NODE_ENV: "development",
      JWT_ACCESS_SECRET: "x".repeat(32),
      SHIPROCKET_WEBHOOK_ENABLED: "true",
    });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(
        parsed.error.issues.some((issue) =>
          issue.path.includes("SHIPROCKET_WEBHOOK_TOKEN"),
        ),
      ).toBe(true);
    }
  });

  it("accepts SHIPROCKET_WEBHOOK_TOKEN alone when webhooks enabled", () => {
    const parsed = envSchema.safeParse({
      NODE_ENV: "development",
      JWT_ACCESS_SECRET: "x".repeat(32),
      SHIPROCKET_WEBHOOK_ENABLED: "true",
      SHIPROCKET_WEBHOOK_TOKEN: "webhook-secret",
    });
    expect(parsed.success).toBe(true);
  });

  it("rejects dev contact override on live production host", () => {
    const parsed = envSchema.safeParse({
      NODE_ENV: "development",
      JWT_ACCESS_SECRET: "x".repeat(32),
      SHIPROCKET_BOOKING_DEV_CONTACT_OVERRIDE: "true",
      SHIPROCKET_API_BASE_URL: "https://apiv2.shiprocket.in",
      SHIPROCKET_ENABLED: "true",
      SHIPROCKET_AUTH_EMAIL: "user@example.com",
      SHIPROCKET_AUTH_PASSWORD: "secret",
    });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(
        parsed.error.issues.some((issue) =>
          issue.path.includes("SHIPROCKET_BOOKING_DEV_CONTACT_OVERRIDE"),
        ),
      ).toBe(true);
    }
  });

  it("rejects untrusted Shiprocket API hosts when enabled", () => {
    const parsed = envSchema.safeParse({
      ...baseProductionEnv,
      SHIPROCKET_API_BASE_URL: "https://evil.example.com",
    });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(
        parsed.error.issues.some((issue) =>
          issue.path.includes("SHIPROCKET_API_BASE_URL"),
        ),
      ).toBe(true);
    }
  });
});

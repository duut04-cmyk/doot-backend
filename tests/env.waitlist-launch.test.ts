import { describe, expect, it } from "vitest";
import { envSchema } from "../src/config/env.js";

const baseLaunchEnv = {
  NODE_ENV: "production",
  JWT_ACCESS_SECRET: "x".repeat(32),
  PAYMENT_GATEWAY: "cashfree",
  CASHFREE_ENABLED: "true",
  CASHFREE_CLIENT_ID: "cf-client-id",
  CASHFREE_CLIENT_SECRET: "cf-client-secret",
  CASHFREE_ENVIRONMENT: "production",
  SMS_PROVIDER: "twilio",
  TWILIO_ACCOUNT_SID: "ACtest123456789",
  TWILIO_AUTH_TOKEN: "twilio-auth-token",
  TWILIO_FROM_NUMBER: "+15550001111",
  WAITLIST_LAUNCH_ENABLED: "true",
  DATABASE_URL: "postgresql://user:pass@localhost:5432/doot",
  RESEND_API_KEY: "re_test_placeholder",
  EMAIL_FROM: "noreply@example.com",
  FRONTEND_URL: "https://app.example.com",
  ADMIN_FRONTEND_URL: "https://admin.example.com",
} as const;

describe("waitlist launch production configuration gate", () => {
  it("accepts a complete launch configuration", () => {
    const parsed = envSchema.safeParse(baseLaunchEnv);
    expect(parsed.success).toBe(true);
  });

  it("preserves local/test behavior when launch mode is off by default", () => {
    const { WAITLIST_LAUNCH_ENABLED: _omit, ...withoutGate } = baseLaunchEnv;
    const parsed = envSchema.safeParse({
      ...withoutGate,
      NODE_ENV: "development",
      CASHFREE_ENVIRONMENT: "sandbox",
      DATABASE_URL: undefined,
      RESEND_API_KEY: undefined,
      EMAIL_FROM: undefined,
      FRONTEND_URL: undefined,
      ADMIN_FRONTEND_URL: undefined,
    });
    expect(parsed.success).toBe(true);
  });

  it.each([
    ["DATABASE_URL", "DATABASE_URL"],
    ["RESEND_API_KEY", "RESEND_API_KEY"],
    ["EMAIL_FROM", "EMAIL_FROM"],
    ["FRONTEND_URL", "FRONTEND_URL"],
    ["ADMIN_FRONTEND_URL", "ADMIN_FRONTEND_URL"],
  ] as const)("fails fast when %s is missing in launch mode", (envKey, issuePath) => {
    const parsed = envSchema.safeParse({
      ...baseLaunchEnv,
      [envKey]: undefined,
    });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.issues.some((issue) => issue.path.includes(issuePath))).toBe(
        true,
      );
    }
  });

  it("accepts RESEND_FROM_EMAIL as sender alias in launch mode", () => {
    const parsed = envSchema.safeParse({
      ...baseLaunchEnv,
      EMAIL_FROM: undefined,
      RESEND_FROM_EMAIL: "alias@example.com",
    });
    expect(parsed.success).toBe(true);
  });

  it.each([
    "http://app.example.com",
    "http://localhost:3000",
    "https://localhost:3000",
    "https://127.0.0.1:3000",
    "https://sub.localhost:3000",
  ])("rejects non-HTTPS or local production frontend origin %s", (origin) => {
    const parsed = envSchema.safeParse({
      ...baseLaunchEnv,
      FRONTEND_URL: origin,
    });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(
        parsed.error.issues.some((issue) => issue.path.includes("FRONTEND_URL")),
      ).toBe(true);
    }
  });

  it.each([
    "http://admin.example.com",
    "https://localhost:3001",
    "https://127.0.0.1:3001",
  ])("rejects non-HTTPS or local production admin origin %s", (origin) => {
    const parsed = envSchema.safeParse({
      ...baseLaunchEnv,
      ADMIN_FRONTEND_URL: origin,
    });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(
        parsed.error.issues.some((issue) => issue.path.includes("ADMIN_FRONTEND_URL")),
      ).toBe(true);
    }
  });

  it.each([
    "https://app.example.com/",
    "https://app.example.com/path",
    "https://app.example.com?x=1",
    "https://app.example.com#hash",
    "https://user:pass@app.example.com",
    "ftp://app.example.com",
    "*",
    "not-a-url",
  ])("rejects invalid CORS origin format %s in launch mode", (origin) => {
    const parsed = envSchema.safeParse({
      ...baseLaunchEnv,
      FRONTEND_URL: origin,
    });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(
        parsed.error.issues.some((issue) => issue.path.includes("FRONTEND_URL")),
      ).toBe(true);
    }
  });
});

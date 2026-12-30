import { describe, expect, it } from "vitest";
import { validateDisposableShiprocketTestEnvironment } from "../src/modules/provider/adapters/shiprocket/shiprocket-dedicated-test-env.lib.js";
import { SHIPROCKET_PRE_PILOT_SUPABASE_DATABASE_ID } from "../src/modules/provider/adapters/shiprocket/shiprocket-dedicated-test.constants.js";

const DEDICATED_REF = "abcdefghijklmnopqrstu";
const DEDICATED_URL = `postgresql://postgres.${DEDICATED_REF}:x@aws-0-ap-northeast-2.pooler.supabase.com:5432/postgres`;

describe("validateDisposableShiprocketTestEnvironment", () => {
  it("fails in production", () => {
    const check = validateDisposableShiprocketTestEnvironment({
      nodeEnv: "production",
      connectionUrl: DEDICATED_URL,
      approvedId: `supabase:${DEDICATED_REF}`,
      forbiddenIds: SHIPROCKET_PRE_PILOT_SUPABASE_DATABASE_ID,
    });
    expect(check.ok).toBe(false);
    expect(check.reasons.some((r) => r.includes("production"))).toBe(true);
  });

  it("passes for dedicated target with forbid list", () => {
    const check = validateDisposableShiprocketTestEnvironment({
      nodeEnv: "development",
      connectionUrl: DEDICATED_URL,
      approvedId: `supabase:${DEDICATED_REF}`,
      forbiddenIds: SHIPROCKET_PRE_PILOT_SUPABASE_DATABASE_ID,
    });
    expect(check.ok).toBe(true);
    expect(check.identity?.id).toBe(`supabase:${DEDICATED_REF}`);
  });
});

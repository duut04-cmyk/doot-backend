import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const backendRoot = resolve(fileURLToPath(new URL(".", import.meta.url)), "..");
const SUPABASE_REF = "yihtamqydoecpgpogddf";
const FAKE_POOLER_URL = `postgresql://postgres.${SUPABASE_REF}:not-a-real-password@aws-0-ap-northeast-2.pooler.supabase.com:5432/postgres`;
const APPROVED_ID = `supabase:${SUPABASE_REF}`;

function runTsxScript(
  script: string,
  args: string[],
  extraEnv: Record<string, string | undefined>,
): { status: number | null; stderr: string; stdout: string } {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    NODE_ENV: "development",
    DATABASE_URL: FAKE_POOLER_URL,
    CONTROLLED_FIRST_LIVE_APPROVED_DATABASE_ID: "",
    VITEST: "true",
    DOTENV_CONFIG_PATH: "/nonexistent/controlled-guard-subprocess.env",
    ...extraEnv,
  };

  const result = spawnSync("npx", ["tsx", script, ...args], {
    cwd: backendRoot,
    env,
    encoding: "utf8",
    timeout: 15_000,
  });

  return {
    status: result.status,
    stderr: result.stderr ?? "",
    stdout: result.stdout ?? "",
  };
}

describe("controlled first-live database guard (CLI subprocess)", () => {
  const deliveryId = "00000000-0000-4000-8000-000000000001";

  it("order-prep exits non-zero when approval is missing", () => {
    const result = runTsxScript(
      "scripts/shiprocket-controlled-first-live-order-prep.ts",
      ["--delivery-id", deliveryId],
      { CONTROLLED_FIRST_LIVE_APPROVED_DATABASE_ID: "" },
    );
    expect(result.status).not.toBe(0);
    expect(result.stderr + result.stdout).toMatch(
      /CONTROLLED_FIRST_LIVE_APPROVED_DATABASE_ID/,
    );
  }, 15_000);

  it("order-prep exits non-zero when approval mismatches", () => {
    const result = runTsxScript(
      "scripts/shiprocket-controlled-first-live-order-prep.ts",
      ["--delivery-id", deliveryId],
      { CONTROLLED_FIRST_LIVE_APPROVED_DATABASE_ID: "supabase:wrongprojectref000" },
    );
    expect(result.status).not.toBe(0);
    expect(result.stderr + result.stdout).toMatch(
      /does not match|APPROVED_DATABASE_ID/,
    );
  }, 15_000);

  it("order-prep exits non-zero when VITEST=true and approval is missing", () => {
    const result = runTsxScript(
      "scripts/shiprocket-controlled-first-live-order-prep.ts",
      ["--delivery-id", deliveryId],
      { VITEST: "true", CONTROLLED_FIRST_LIVE_APPROVED_DATABASE_ID: "" },
    );
    expect(result.status).not.toBe(0);
    expect(result.stderr + result.stdout).toMatch(
      /CONTROLLED_FIRST_LIVE_APPROVED_DATABASE_ID/,
    );
  }, 15_000);

  it("identity --assert exits zero with matching approval without DB operations", () => {
    const result = runTsxScript(
      "scripts/controlled-first-live-database-identity.ts",
      ["--assert"],
      { CONTROLLED_FIRST_LIVE_APPROVED_DATABASE_ID: APPROVED_ID },
    );
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/"assertOnly":\s*true/);
    expect(result.stdout).toMatch(APPROVED_ID);
  }, 15_000);

  it("live lifecycle runner exits non-zero when approval is missing", () => {
    const result = runTsxScript(
      "scripts/shiprocket-live-lifecycle-runner.ts",
      ["--delivery-id", deliveryId, "--delivery-reference", "SUBPROCESS-GUARD-TEST"],
      { CONTROLLED_FIRST_LIVE_APPROVED_DATABASE_ID: "" },
    );
    expect(result.status).not.toBe(0);
    expect(result.stderr + result.stdout).toMatch(
      /CONTROLLED_FIRST_LIVE_APPROVED_DATABASE_ID/,
    );
  }, 15_000);
});

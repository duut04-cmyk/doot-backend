import { afterEach, describe, expect, it, vi } from "vitest";
import {
  assertControlledFirstLiveApprovedDatabase,
  assertDatabaseIdentityNotForbidden,
  assertDisposableShiprocketTestDatabase,
  ControlledFirstLiveDatabaseGuardError,
  deriveControlledFirstLiveDatabaseIdentity,
  parseControlledFirstLiveForbiddenDatabaseIds,
  verifyControlledFirstLiveDatabaseApproval,
} from "../src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live-database-guard.js";
import { SHIPROCKET_PRE_PILOT_SUPABASE_DATABASE_ID } from "../src/modules/provider/adapters/shiprocket/shiprocket-dedicated-test.constants.js";
import { assertGuardedLocalDatabaseUrl } from "../scripts/ephemeral-shiprocket-webhook-local-preflight.lib.js";

const SUPABASE_REF = "yihtamqydoecpgpogddf";

const poolerUrl = `postgresql://postgres.${SUPABASE_REF}:secret@aws-0-ap-northeast-2.pooler.supabase.com:5432/postgres`;
const directUrl = `postgresql://postgres:secret@db.${SUPABASE_REF}.supabase.co:5432/postgres`;

describe("controlled first-live database guard", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("derives supabase id from pooler postgres.<ref> username", () => {
    const identity = deriveControlledFirstLiveDatabaseIdentity(poolerUrl);
    expect(identity.id).toBe(`supabase:${SUPABASE_REF}`);
    expect(identity.kind).toBe("supabase");
    expect(identity.summary).toBe(`Supabase project ${SUPABASE_REF}`);
  });

  it("derives supabase id from db.<ref>.supabase.co host", () => {
    const identity = deriveControlledFirstLiveDatabaseIdentity(directUrl);
    expect(identity.id).toBe(`supabase:${SUPABASE_REF}`);
  });

  it("approves when approved id matches detected id", () => {
    expect(() =>
      verifyControlledFirstLiveDatabaseApproval({
        connectionUrl: poolerUrl,
        approvedId: `supabase:${SUPABASE_REF}`,
      }),
    ).not.toThrow();
  });

  it("rejects when approved id differs", () => {
    expect(() =>
      verifyControlledFirstLiveDatabaseApproval({
        connectionUrl: poolerUrl,
        approvedId: "supabase:otherprojectref0000",
      }),
    ).toThrow(ControlledFirstLiveDatabaseGuardError);
    try {
      verifyControlledFirstLiveDatabaseApproval({
        connectionUrl: poolerUrl,
        approvedId: "supabase:otherprojectref0000",
      });
    } catch (error) {
      expect(error).toMatchObject({ code: "APPROVED_DATABASE_ID_MISMATCH" });
    }
  });

  it("rejects when approval env is missing", () => {
    expect(() =>
      verifyControlledFirstLiveDatabaseApproval({
        connectionUrl: poolerUrl,
        approvedId: "",
      }),
    ).toThrow(/CONTROLLED_FIRST_LIVE_APPROVED_DATABASE_ID/);
  });

  it("fails closed for supabase pooler without postgres.<ref> username", () => {
    const url =
      "postgresql://postgres:secret@aws-0-ap-northeast-2.pooler.supabase.com:5432/postgres";
    expect(() => deriveControlledFirstLiveDatabaseIdentity(url)).toThrow(
      ControlledFirstLiveDatabaseGuardError,
    );
    try {
      deriveControlledFirstLiveDatabaseIdentity(url);
    } catch (error) {
      expect(error).toMatchObject({ code: "DATABASE_IDENTITY_UNRESOLVED" });
    }
  });

  it("rejects malformed connection strings", () => {
    expect(() => deriveControlledFirstLiveDatabaseIdentity("not-a-url")).toThrow(
      /not a valid URL/,
    );
    expect(() =>
      deriveControlledFirstLiveDatabaseIdentity("https://example.com"),
    ).toThrow(/postgresql:\/\/ scheme/);
  });

  it("derives canonical postgres id for non-supabase localhost", () => {
    const url = "postgresql://postgres:secret@127.0.0.1:5433/doot_shiprocket_auth_dev";
    const identity = deriveControlledFirstLiveDatabaseIdentity(url);
    expect(identity.id).toBe("postgres:127.0.0.1:5433/doot_shiprocket_auth_dev");
    expect(identity.kind).toBe("postgres");
  });

  it("assert delegates to verify with explicit connection and approval inputs", () => {
    const identity = assertControlledFirstLiveApprovedDatabase({
      connectionUrl: poolerUrl,
      approvedId: `supabase:${SUPABASE_REF}`,
    });
    expect(identity.id).toBe(`supabase:${SUPABASE_REF}`);
  });

  it("rejects forbidden database id when forbidden list is set", () => {
    const otherRef = "abcdefghijklmnopqrstu";
    const otherUrl = `postgresql://postgres.${otherRef}:secret@aws-0-ap-northeast-2.pooler.supabase.com:5432/postgres`;
    expect(() =>
      verifyControlledFirstLiveDatabaseApproval({
        connectionUrl: otherUrl,
        approvedId: `supabase:${otherRef}`,
        forbiddenIds: `supabase:${otherRef}`,
      }),
    ).toThrow(ControlledFirstLiveDatabaseGuardError);
    try {
      verifyControlledFirstLiveDatabaseApproval({
        connectionUrl: otherUrl,
        approvedId: `supabase:${otherRef}`,
        forbiddenIds: `supabase:${otherRef}`,
      });
    } catch (error) {
      expect(error).toMatchObject({ code: "DATABASE_IDENTITY_FORBIDDEN" });
    }
  });

  it("allows pre-pilot when forbidden list is empty", () => {
    expect(() =>
      verifyControlledFirstLiveDatabaseApproval({
        connectionUrl: poolerUrl,
        approvedId: `supabase:${SUPABASE_REF}`,
        forbiddenIds: "",
        skipForbiddenCheck: true,
      }),
    ).not.toThrow();
  });

  it("parses comma-separated forbidden ids", () => {
    const set = parseControlledFirstLiveForbiddenDatabaseIds("supabase:a, supabase:b");
    expect(set.has("supabase:a")).toBe(true);
    expect(set.has("supabase:b")).toBe(true);
  });

  it("assertDatabaseIdentityNotForbidden throws for listed id", () => {
    const identity = deriveControlledFirstLiveDatabaseIdentity(poolerUrl);
    expect(() =>
      assertDatabaseIdentityNotForbidden(
        identity,
        new Set([`supabase:${SUPABASE_REF}`]),
      ),
    ).toThrow(/forbidden/i);
  });

  it("assertDisposableShiprocketTestDatabase rejects pre-pilot target", () => {
    expect(() =>
      assertDisposableShiprocketTestDatabase({
        connectionUrl: poolerUrl,
        approvedId: `supabase:${SUPABASE_REF}`,
        forbiddenIds: SHIPROCKET_PRE_PILOT_SUPABASE_DATABASE_ID,
      }),
    ).toThrow(ControlledFirstLiveDatabaseGuardError);
  });

  it("assertDisposableShiprocketTestDatabase rejects missing pre-pilot in forbid list", () => {
    const otherRef = "abcdefghijklmnopqrstu";
    const otherUrl = `postgresql://postgres.${otherRef}:secret@aws-0-ap-northeast-2.pooler.supabase.com:5432/postgres`;
    try {
      assertDisposableShiprocketTestDatabase({
        connectionUrl: otherUrl,
        approvedId: `supabase:${otherRef}`,
        forbiddenIds: "supabase:other",
      });
      expect.fail("expected throw");
    } catch (error) {
      expect(error).toMatchObject({
        code: "FORBIDDEN_DATABASE_ID_LIST_INVALID",
      });
    }
  });

  it("assertDisposableShiprocketTestDatabase accepts dedicated target", () => {
    const otherRef = "abcdefghijklmnopqrstu";
    const otherUrl = `postgresql://postgres.${otherRef}:secret@aws-0-ap-northeast-2.pooler.supabase.com:5432/postgres`;
    const identity = assertDisposableShiprocketTestDatabase({
      connectionUrl: otherUrl,
      approvedId: `supabase:${otherRef}`,
      forbiddenIds: SHIPROCKET_PRE_PILOT_SUPABASE_DATABASE_ID,
    });
    expect(identity.id).toBe(`supabase:${otherRef}`);
  });
});

describe("preflight guard ordering", () => {
  it("verifyControlledFirstLiveDatabaseApproval fails synchronously before any async preflight work", () => {
    expect(() =>
      verifyControlledFirstLiveDatabaseApproval({
        connectionUrl: poolerUrl,
        approvedId: "",
      }),
    ).toThrow(ControlledFirstLiveDatabaseGuardError);
  });
});

describe("ephemeral local database guard (unchanged)", () => {
  it("still accepts guarded local docker URL", () => {
    expect(() =>
      assertGuardedLocalDatabaseUrl(
        "postgresql://postgres:pass@127.0.0.1:5433/doot_shiprocket_auth_dev",
      ),
    ).not.toThrow();
  });
});

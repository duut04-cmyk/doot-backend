import { describe, expect, it, vi } from "vitest";
import {
  assertDevelopmentDatabaseSchema,
  assertDevelopmentDatabaseTargets,
  findMissingAuthSchemaTables,
  isLocalDevelopmentDatabaseUrl,
  REQUIRED_AUTH_SCHEMA_TABLES,
  type AuthSchemaQueryClient,
} from "../src/config/development-database-guard.js";

describe("development database target safeguard", () => {
  it("accepts loopback PostgreSQL URLs in development", () => {
    for (const url of [
      "postgresql://user:pass@localhost:5432/doot_pg_concurrency_test",
      "postgresql://user:pass@127.0.0.1:5432/doot_pg_concurrency_test",
      "postgresql://user:pass@[::1]:5432/doot_pg_concurrency_test",
    ]) {
      expect(isLocalDevelopmentDatabaseUrl(url)).toBe(true);
      expect(() =>
        assertDevelopmentDatabaseTargets({
          nodeEnv: "development",
          databaseUrl: url,
          directUrl: url,
        }),
      ).not.toThrow();
    }
  });

  it.each([
    "postgresql://user:pass@aws-0-ap-northeast-2.pooler.supabase.com:5432/postgres",
    "postgresql://user:pass@db.example.com:5432/postgres",
    "postgresql://user:pass@192.168.1.20:5432/postgres",
    "http://localhost:5432/postgres",
    "not-a-url",
  ])("rejects non-loopback or non-PostgreSQL development database URL: %s", (url) => {
    expect(isLocalDevelopmentDatabaseUrl(url)).toBe(false);
    for (const field of ["DATABASE_URL", "DIRECT_URL"] as const) {
      expect(() =>
        assertDevelopmentDatabaseTargets({
          nodeEnv: "development",
          databaseUrl:
            field === "DATABASE_URL"
              ? url
              : "postgresql://local@127.0.0.1:5432/doot_pg_concurrency_test",
          directUrl:
            field === "DIRECT_URL"
              ? url
              : "postgresql://local@127.0.0.1:5432/doot_pg_concurrency_test",
        }),
      ).toThrow(/local loopback/i);
    }
  });

  it("does not restrict legitimate remote production/staging database targets", () => {
    const remote = "postgresql://user:pass@db.production.example.com:5432/postgres";
    expect(() =>
      assertDevelopmentDatabaseTargets({
        nodeEnv: "production",
        databaseUrl: remote,
        directUrl: remote,
      }),
    ).not.toThrow();
    expect(() =>
      assertDevelopmentDatabaseTargets({
        nodeEnv: "test",
        databaseUrl: remote,
        directUrl: remote,
      }),
    ).not.toThrow();
  });
});

describe("development auth schema startup guard", () => {
  const allTablesClient = (): AuthSchemaQueryClient => ({
    $queryRawUnsafe: vi.fn(async () =>
      REQUIRED_AUTH_SCHEMA_TABLES.map((table_name) => ({ table_name })),
    ),
  });

  it("returns missing required auth tables", async () => {
    const client: AuthSchemaQueryClient = {
      $queryRawUnsafe: vi.fn(async () => [
        { table_name: "User" },
        { table_name: "RefreshToken" },
      ]),
    };
    await expect(findMissingAuthSchemaTables(client)).resolves.toEqual([
      "RefreshSession",
      "RefreshRotation",
    ]);
  });

  it("passes in development when all required auth tables exist", async () => {
    await expect(
      assertDevelopmentDatabaseSchema(allTablesClient(), "development"),
    ).resolves.toBeUndefined();
  });

  it("fails clearly in development when required auth tables are missing", async () => {
    const client: AuthSchemaQueryClient = {
      $queryRawUnsafe: vi.fn(async () => [{ table_name: "User" }]),
    };
    await expect(
      assertDevelopmentDatabaseSchema(client, "development"),
    ).rejects.toThrow(
      /missing required authentication tables: RefreshToken, RefreshSession, RefreshRotation/,
    );
  });

  it("wraps database query failures without exposing raw database error text", async () => {
    const client: AuthSchemaQueryClient = {
      $queryRawUnsafe: vi.fn(async () => {
        throw new Error("connect ECONNREFUSED postgresql://secret@remote/db");
      }),
    };
    let caught: unknown;
    try {
      await assertDevelopmentDatabaseSchema(client, "development");
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(Error);
    expect((caught as Error).message).toContain(
      "Development database schema check failed",
    );
    expect((caught as Error).message).not.toContain("ECONNREFUSED");
    expect((caught as Error).message).not.toContain("secret");
    expect((caught as Error).cause).toBeInstanceOf(Error);
  });

  it("skips development schema check in production/staging without querying", async () => {
    const client = allTablesClient();
    await assertDevelopmentDatabaseSchema(client, "production");
    expect(client.$queryRawUnsafe).not.toHaveBeenCalled();
  });
});

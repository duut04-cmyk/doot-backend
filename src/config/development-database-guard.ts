/**
 * Development-only safety checks for the local PostgreSQL database.
 *
 * The Backend must never silently start a development server against a remote
 * database or against a local database missing required authentication tables.
 * Production/staging startup remains lazy and unaffected by these development
 * checks; read-only readiness (/ready) also validates the auth schema.
 */

const LOCAL_DEVELOPMENT_DATABASE_HOSTS = new Set([
  "localhost",
  "127.0.0.1",
  "::1",
  "[::1]",
]);

export function isLocalDevelopmentDatabaseUrl(value: string | undefined): boolean {
  const trimmed = value?.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "postgresql:" && parsed.protocol !== "postgres:") {
      return false;
    }
    return LOCAL_DEVELOPMENT_DATABASE_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function assertDevelopmentDatabaseTargets(input: {
  nodeEnv: string;
  databaseUrl?: string;
  directUrl?: string;
}): void {
  if (input.nodeEnv !== "development") {
    return;
  }
  for (const [field, value] of [
    ["DATABASE_URL", input.databaseUrl],
    ["DIRECT_URL", input.directUrl],
  ] as const) {
    if (value && !isLocalDevelopmentDatabaseUrl(value)) {
      throw new Error(
        `${field} must be a postgresql:// URL targeting local loopback (localhost, 127.0.0.1, or ::1) when NODE_ENV=development. Use NODE_ENV=production for staging/production database targets.`,
      );
    }
  }
}

export const REQUIRED_AUTH_SCHEMA_TABLES = [
  "User",
  "RefreshToken",
  "RefreshSession",
  "RefreshRotation",
] as const;

export type AuthSchemaQueryClient = {
  $queryRawUnsafe<T = unknown>(query: string): Promise<T>;
};

const REQUIRED_AUTH_TABLE_LIST_SQL = REQUIRED_AUTH_SCHEMA_TABLES.map(
  (name) => `'${name}'`,
).join(", ");

// Static SQL only; names come from the fixed constant above (never user input).
const REQUIRED_AUTH_TABLES_QUERY = `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name IN (${REQUIRED_AUTH_TABLE_LIST_SQL})`;

export async function findMissingAuthSchemaTables(
  client: AuthSchemaQueryClient,
): Promise<string[]> {
  const rows = await client.$queryRawUnsafe<Array<{ table_name?: unknown }>>(
    REQUIRED_AUTH_TABLES_QUERY,
  );
  const present = new Set(
    Array.isArray(rows)
      ? rows
          .map((row) => (typeof row?.table_name === "string" ? row.table_name : ""))
          .filter((name) => name.length > 0)
      : [],
  );
  return REQUIRED_AUTH_SCHEMA_TABLES.filter((table) => !present.has(table));
}

/**
 * Verifies the required auth schema before starting a development server.
 * Never runs migrations. Never includes connection URLs or raw database error
 * messages; the original error is preserved as `cause` for local debugging.
 */
export async function assertDevelopmentDatabaseSchema(
  client: AuthSchemaQueryClient,
  nodeEnv: string,
): Promise<void> {
  if (nodeEnv !== "development") {
    return;
  }

  let missing: string[];
  try {
    missing = await findMissingAuthSchemaTables(client);
  } catch (error) {
    throw new Error(
      "Development database schema check failed. Ensure the local PostgreSQL database is running and approved local migrations are applied before starting the Backend.",
      { cause: error },
    );
  }

  if (missing.length > 0) {
    throw new Error(
      `Development database schema is missing required authentication tables: ${missing.join(", ")}. Apply approved local migrations before starting the Backend.`,
    );
  }
}

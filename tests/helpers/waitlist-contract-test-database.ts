import { existsSync, statSync } from "node:fs";
import path from "node:path";

/**
 * Isolation guard for Phase 19K-B waitlist registration-to-worker contract
 * integration tests. Requires an explicit disposable PostgreSQL target and a
 * clean working directory so the Backend's normal `.env` file is never loaded.
 */
export const WAITLIST_CONTRACT_TEST_DATABASE_PREFIX = "doot_waitlist_contract_19kb_";
export const WAITLIST_CONTRACT_TEST_MAIN_DATABASE_NAME = "doot_pg_concurrency_test";

export type WaitlistContractTestConfig = {
  url: string;
  databaseName: string;
  port: number;
  dataDir: string;
  workDir: string;
};

function fail(message: string): never {
  throw new Error(`Waitlist contract test isolation guard: ${message}`);
}

function requireAbsoluteExistingDirectory(raw: string, label: string): string {
  if (!path.isAbsolute(raw)) {
    fail(`${label} must be an absolute path.`);
  }
  const resolved = path.resolve(raw);
  if (!existsSync(resolved) || !statSync(resolved).isDirectory()) {
    fail(`${label} must exist and be a directory.`);
  }
  return resolved;
}

/**
 * Validates the explicit Phase 19K-B disposable database environment.
 * Returns undefined only when none of the three dedicated variables are set
 * (allowing normal unit-test runs to skip this integration file). Any partial
 * or invalid configuration throws instead of silently falling back to
 * DATABASE_URL, DIRECT_URL, or another shared target.
 */
export function resolveWaitlistContractTestConfig(
  source: NodeJS.ProcessEnv = process.env,
): WaitlistContractTestConfig | undefined {
  const rawUrl = source.WAITLIST_CONTRACT_TEST_DATABASE_URL?.trim();
  const rawDataDir = source.WAITLIST_CONTRACT_TEST_DATA_DIR?.trim();
  const rawWorkDir = source.WAITLIST_CONTRACT_TEST_WORK_DIR?.trim();

  if (!rawUrl && !rawDataDir && !rawWorkDir) {
    return undefined;
  }
  if (!rawUrl || !rawDataDir || !rawWorkDir) {
    fail(
      "WAITLIST_CONTRACT_TEST_DATABASE_URL, WAITLIST_CONTRACT_TEST_DATA_DIR, and WAITLIST_CONTRACT_TEST_WORK_DIR must all be set together.",
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    fail("WAITLIST_CONTRACT_TEST_DATABASE_URL is not a valid URL.");
  }

  if (parsed.protocol !== "postgresql:" && parsed.protocol !== "postgres:") {
    fail("test database URL must use postgresql: or postgres:.");
  }
  if (parsed.hostname !== "127.0.0.1") {
    fail("test database host must be exactly loopback 127.0.0.1.");
  }
  if (!parsed.port) {
    fail("test database URL must specify an explicit temporary port.");
  }
  const port = Number(parsed.port);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    fail("test database port must be an explicit unprivileged TCP port.");
  }
  if (port === 5432) {
    fail("test database port must not be the main PostgreSQL port 5432.");
  }
  if (parsed.search || parsed.hash) {
    fail("test database URL must not contain query parameters or fragments.");
  }
  if (!parsed.username) {
    fail("test database URL must include temporary test-only credentials.");
  }

  let databaseName: string;
  try {
    databaseName = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  } catch {
    fail("test database name could not be decoded.");
  }
  if (
    !databaseName.startsWith(WAITLIST_CONTRACT_TEST_DATABASE_PREFIX) ||
    !/^[a-z0-9_]+$/.test(databaseName)
  ) {
    fail(
      `test database name must start with ${WAITLIST_CONTRACT_TEST_DATABASE_PREFIX} and use lowercase letters, digits, or underscores.`,
    );
  }
  if (databaseName === WAITLIST_CONTRACT_TEST_MAIN_DATABASE_NAME) {
    fail("test database must not be the main development database.");
  }

  const dataDir = requireAbsoluteExistingDirectory(rawDataDir, "data directory");
  const workDir = requireAbsoluteExistingDirectory(rawWorkDir, "clean work directory");
  if (existsSync(path.join(workDir, ".env"))) {
    fail("clean work directory must not contain a .env file.");
  }
  if (path.resolve(process.cwd()) !== workDir) {
    fail(
      "integration tests must be invoked from WAITLIST_CONTRACT_TEST_WORK_DIR so the Backend .env is never loaded.",
    );
  }

  return {
    url: rawUrl,
    databaseName,
    port,
    dataDir,
    workDir,
  };
}

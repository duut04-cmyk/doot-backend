import { env } from "../../../../config/env.js";
import { SHIPROCKET_PRE_PILOT_SUPABASE_DATABASE_ID } from "./shiprocket-dedicated-test.constants.js";

const SUPABASE_PROJECT_REF_PATTERN = /^[a-z0-9]{15,30}$/;

export class ControlledFirstLiveDatabaseGuardError extends Error {
  readonly code:
    | "DATABASE_URL_MISSING"
    | "DATABASE_URL_MALFORMED"
    | "DATABASE_IDENTITY_UNRESOLVED"
    | "APPROVED_DATABASE_ID_MISSING"
    | "APPROVED_DATABASE_ID_MISMATCH"
    | "DATABASE_IDENTITY_FORBIDDEN"
    | "FORBIDDEN_DATABASE_ID_LIST_INVALID";

  constructor(code: ControlledFirstLiveDatabaseGuardError["code"], message: string) {
    super(message);
    this.name = "ControlledFirstLiveDatabaseGuardError";
    this.code = code;
  }
}

export type ControlledFirstLiveDatabaseIdentity = {
  /** Value for CONTROLLED_FIRST_LIVE_APPROVED_DATABASE_ID (e.g. supabase:<project_ref>). */
  id: string;
  kind: "supabase" | "postgres";
  /** Safe operator-facing summary (no credentials). */
  summary: string;
};

function decodePostgresUser(username: string): string {
  try {
    return decodeURIComponent(username);
  } catch {
    return username;
  }
}

function extractSupabaseProjectRef(url: URL): string | null {
  const host = url.hostname.toLowerCase();

  const dbHostMatch = host.match(/^db\.([a-z0-9]+)\.supabase\.co$/);
  if (dbHostMatch) {
    const ref = dbHostMatch[1]!;
    return SUPABASE_PROJECT_REF_PATTERN.test(ref) ? ref : null;
  }

  const user = decodePostgresUser(url.username);
  const userParts = user.split(".");
  if (userParts.length >= 2 && userParts[0] === "postgres") {
    const ref = userParts[1]!;
    if (SUPABASE_PROJECT_REF_PATTERN.test(ref)) {
      return ref;
    }
  }

  return null;
}

function isSupabaseDatabaseHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return (
    host.endsWith(".pooler.supabase.com") ||
    host.endsWith(".supabase.co") ||
    host.includes(".supabase.com")
  );
}

function canonicalPostgresIdentity(url: URL): ControlledFirstLiveDatabaseIdentity {
  const database = decodeURIComponent(url.pathname.replace(/^\//, "") || "postgres");
  const host = url.hostname.toLowerCase();
  const port = url.port || "5432";
  const id = `postgres:${host}:${port}/${database}`;
  return {
    id,
    kind: "postgres",
    summary: `PostgreSQL ${host}:${port}/${database}`,
  };
}

/**
 * Derives a stable, non-secret database target id from a connection URL.
 * Fail closed for Supabase hosts when the project ref cannot be resolved.
 */
export function deriveControlledFirstLiveDatabaseIdentity(
  connectionUrl: string,
): ControlledFirstLiveDatabaseIdentity {
  const trimmed = connectionUrl.trim();
  if (!trimmed) {
    throw new ControlledFirstLiveDatabaseGuardError(
      "DATABASE_URL_MISSING",
      "DATABASE_URL is required for controlled first-live database access.",
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new ControlledFirstLiveDatabaseGuardError(
      "DATABASE_URL_MALFORMED",
      "DATABASE_URL is not a valid URL.",
    );
  }

  if (parsed.protocol !== "postgresql:" && parsed.protocol !== "postgres:") {
    throw new ControlledFirstLiveDatabaseGuardError(
      "DATABASE_URL_MALFORMED",
      "DATABASE_URL must use the postgresql:// scheme.",
    );
  }

  if (isSupabaseDatabaseHost(parsed.hostname)) {
    const ref = extractSupabaseProjectRef(parsed);
    if (!ref) {
      throw new ControlledFirstLiveDatabaseGuardError(
        "DATABASE_IDENTITY_UNRESOLVED",
        "Supabase database target could not be identified (expected db.<ref>.supabase.co or postgres.<ref> username on pooler).",
      );
    }
    return {
      id: `supabase:${ref}`,
      kind: "supabase",
      summary: `Supabase project ${ref}`,
    };
  }

  return canonicalPostgresIdentity(parsed);
}

export function resolveControlledFirstLiveDatabaseIdentityFromEnv(
  connectionUrl: string | undefined = env.DATABASE_URL,
): ControlledFirstLiveDatabaseIdentity {
  if (!connectionUrl?.trim()) {
    throw new ControlledFirstLiveDatabaseGuardError(
      "DATABASE_URL_MISSING",
      "DATABASE_URL is required for controlled first-live database access.",
    );
  }
  return deriveControlledFirstLiveDatabaseIdentity(connectionUrl);
}

export function parseControlledFirstLiveForbiddenDatabaseIds(
  input?: string,
): Set<string> {
  const raw = (input ?? env.CONTROLLED_FIRST_LIVE_FORBIDDEN_DATABASE_IDS)?.trim();
  if (!raw) {
    return new Set();
  }
  const ids = raw
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  return new Set(ids);
}

export function assertDatabaseIdentityNotForbidden(
  identity: ControlledFirstLiveDatabaseIdentity,
  forbiddenIds: Set<string>,
): void {
  if (forbiddenIds.size === 0) {
    return;
  }
  if (forbiddenIds.has(identity.id)) {
    throw new ControlledFirstLiveDatabaseGuardError(
      "DATABASE_IDENTITY_FORBIDDEN",
      `Database target ${identity.summary} is forbidden for this operation (id ${identity.id}).`,
    );
  }
}

export function verifyControlledFirstLiveDatabaseApproval(input: {
  connectionUrl?: string;
  approvedId?: string | undefined;
  forbiddenIds?: string;
  skipForbiddenCheck?: boolean;
}): ControlledFirstLiveDatabaseIdentity {
  const detected = resolveControlledFirstLiveDatabaseIdentityFromEnv(
    input.connectionUrl,
  );
  const approved = (
    input.approvedId ?? env.CONTROLLED_FIRST_LIVE_APPROVED_DATABASE_ID
  )?.trim();
  if (!approved) {
    throw new ControlledFirstLiveDatabaseGuardError(
      "APPROVED_DATABASE_ID_MISSING",
      "CONTROLLED_FIRST_LIVE_APPROVED_DATABASE_ID must be set to the detected database id before running controlled first-live commands.",
    );
  }
  if (approved !== detected.id) {
    throw new ControlledFirstLiveDatabaseGuardError(
      "APPROVED_DATABASE_ID_MISMATCH",
      `CONTROLLED_FIRST_LIVE_APPROVED_DATABASE_ID does not match the active database target (${detected.summary}).`,
    );
  }
  if (!input.skipForbiddenCheck) {
    assertDatabaseIdentityNotForbidden(
      detected,
      parseControlledFirstLiveForbiddenDatabaseIds(input.forbiddenIds),
    );
  }
  return detected;
}

/**
 * Fail-closed approval gate for controlled first-live CLIs and workflows.
 * Compares derived target id to CONTROLLED_FIRST_LIVE_APPROVED_DATABASE_ID.
 */
export function assertControlledFirstLiveApprovedDatabase(input?: {
  connectionUrl?: string;
  approvedId?: string | undefined;
  forbiddenIds?: string;
  skipForbiddenCheck?: boolean;
}): ControlledFirstLiveDatabaseIdentity {
  return verifyControlledFirstLiveDatabaseApproval(input ?? {});
}

/**
 * Disposable Shiprocket test runs: approved target only, never pre-pilot Supabase,
 * and forbidden list must include the pre-pilot id (defense in depth).
 */
export function assertDisposableShiprocketTestDatabase(input?: {
  connectionUrl?: string;
  approvedId?: string | undefined;
  forbiddenIds?: string;
}): ControlledFirstLiveDatabaseIdentity {
  const forbidden = parseControlledFirstLiveForbiddenDatabaseIds(input?.forbiddenIds);
  if (!forbidden.has(SHIPROCKET_PRE_PILOT_SUPABASE_DATABASE_ID)) {
    throw new ControlledFirstLiveDatabaseGuardError(
      "FORBIDDEN_DATABASE_ID_LIST_INVALID",
      `CONTROLLED_FIRST_LIVE_FORBIDDEN_DATABASE_IDS must include ${SHIPROCKET_PRE_PILOT_SUPABASE_DATABASE_ID} for disposable Shiprocket test commands.`,
    );
  }

  const identity = assertControlledFirstLiveApprovedDatabase({
    ...input,
    forbiddenIds: input?.forbiddenIds,
    skipForbiddenCheck: false,
  });

  if (identity.id === SHIPROCKET_PRE_PILOT_SUPABASE_DATABASE_ID) {
    throw new ControlledFirstLiveDatabaseGuardError(
      "DATABASE_IDENTITY_FORBIDDEN",
      "Disposable Shiprocket tests must not use the pre-pilot Supabase database.",
    );
  }

  return identity;
}

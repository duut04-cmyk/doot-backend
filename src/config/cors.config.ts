import type { CorsOptions } from "cors";

/** Local dev defaults when explicit frontend URLs are not configured. */
export const DEFAULT_DEV_CORS_ORIGINS = [
  "http://localhost:3000",
  "http://127.0.0.1:3000",
] as const;

/**
 * Validates an exact browser Origin representation: scheme + host + optional port,
 * with no path, query, fragment, credentials, wildcard, or trailing slash.
 */
export function isValidCorsOrigin(value: string | undefined): boolean {
  if (!value) {
    return false;
  }
  try {
    const parsed = new URL(value);
    return (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      parsed.origin === value &&
      parsed.username === "" &&
      parsed.password === "" &&
      !parsed.hostname.includes("*")
    );
  } catch {
    return false;
  }
}

/**
 * Production URLs must use HTTPS, have no embedded credentials, and must not
 * point at loopback or development-only hostnames.
 */
export function isSecureProductionUrl(value: string | undefined): boolean {
  if (!value) {
    return false;
  }
  try {
    const parsed = new URL(value);
    if (
      parsed.protocol !== "https:" ||
      parsed.username !== "" ||
      parsed.password !== ""
    ) {
      return false;
    }
    const hostname = parsed.hostname.toLowerCase();
    return (
      hostname !== "localhost" &&
      hostname !== "127.0.0.1" &&
      hostname !== "::1" &&
      hostname !== "[::1]" &&
      !hostname.endsWith(".localhost")
    );
  } catch {
    return false;
  }
}

/**
 * Production browser origins must be exact HTTPS origins that are not local.
 */
export function isSecureProductionOrigin(value: string | undefined): boolean {
  return Boolean(value && isValidCorsOrigin(value) && isSecureProductionUrl(value));
}

export function resolveCorsAllowedOrigins(
  frontendUrl?: string,
  adminFrontendUrl?: string,
): string[] {
  const origins = [frontendUrl, adminFrontendUrl].filter((value): value is string =>
    Boolean(value),
  );
  return [...new Set(origins)];
}

type CorsOriginCallback = NonNullable<CorsOptions["origin"]>;

/**
 * Builds a CORS origin callback. Never uses reflective `origin: true`.
 * - Explicit env URLs → allowlist only.
 * - Unset in development/test → localhost defaults.
 * - Unset in production → deny cross-origin browser requests.
 */
export function createCorsOriginCallback(options: {
  allowedOrigins: string[];
  nodeEnv: string;
}): CorsOriginCallback {
  const allowlist =
    options.allowedOrigins.length > 0
      ? options.allowedOrigins
      : options.nodeEnv === "development" || options.nodeEnv === "test"
        ? [...DEFAULT_DEV_CORS_ORIGINS]
        : [];

  return (origin, callback) => {
    if (!origin) {
      callback(null, true);
      return;
    }
    if (allowlist.includes(origin)) {
      callback(null, true);
      return;
    }
    callback(null, false);
  };
}

/**
 * Safe serializers for backend logs.
 *
 * These deliberately project only allowlisted operational fields. They never
 * read request headers, cookies, query strings, request bodies, raw errors, or
 * arbitrary nested error properties, so logging a request or error cannot
 * reintroduce credentials or personal data.
 */

type UnknownRecord = Record<string, unknown>;

export type SafeRequestLog = {
  method: string;
  url: string;
};

export type SafeResponseLog = {
  statusCode: number | null;
};

export type SafeErrorLog = {
  type: string;
  name: string;
  code?: string | number;
  status?: number;
  statusCode?: number;
  cause?: SafeErrorLog;
};

const MAX_PATH_LENGTH = 2048;
const SAFE_IDENTIFIER_PATTERN = /^[A-Za-z_$][A-Za-z0-9_$]{0,63}$/;
const SAFE_CODE_PATTERN = /^[A-Za-z0-9_.:-]{1,64}$/;
const SAFE_METHOD_PATTERN = /^[A-Za-z]{1,16}$/;
const MAX_LOG_DEPTH = 6;
const SENSITIVE_NESTED_KEY_PATTERN =
  /^(authorization|authorizations|cookie|cookies|set-cookie|set-cookies|setcookie|setcookies|headers|query|queries|body|bodies|params|param|password|passwords|secret|secrets|token|tokens|access_?tokens?|refresh_?tokens?|session_?ids?|api_?keys?|x-api-key|x-api-keys|request|requests|req|response|responses|res|rawrequest|rawrequests|config|configs|email|emails|phone|phones|phone_?numbers?|name|names|otp|otps|card_?numbers?|cvv|cvc|pan|upi|account_?numbers?|ifsc|payment_?details?)$/i;
const URL_LIKE_KEY_PATTERN =
  /^(url|uri|href|path|route|urls|uris|hrefs|paths|routes)$/i;

function isRawRequestLike(value: UnknownRecord): boolean {
  return (
    typeof readProperty(value, "method") === "string" &&
    (typeof readProperty(value, "url") === "string" ||
      typeof readProperty(value, "originalUrl") === "string")
  );
}

function isRawResponseLike(value: UnknownRecord): boolean {
  return (
    typeof readProperty(value, "statusCode") === "number" &&
    (isRecord(readProperty(value, "headers")) ||
      typeof readProperty(value, "getHeaders") === "function")
  );
}

function sanitizeLogValue(
  value: unknown,
  key: string | null,
  depth: number,
  seen: WeakSet<object>,
): unknown {
  if (typeof value === "string") {
    if (key !== null && URL_LIKE_KEY_PATTERN.test(key)) {
      return sanitizeRequestPath(value);
    }
    return value;
  }
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  }
  if (Buffer.isBuffer(value)) {
    return `[Buffer ${value.length} bytes]`;
  }
  if (seen.has(value)) {
    return "[Circular]";
  }
  if (depth >= MAX_LOG_DEPTH) {
    return "[Truncated]";
  }
  if (Array.isArray(value)) {
    seen.add(value);
    // Preserve the parent key so arrays under URL-like keys (e.g. urls/paths)
    // still have query strings stripped from their string members.
    return value.map((item) => sanitizeLogValue(item, key, depth + 1, seen));
  }
  if (!isRecord(value)) {
    return value;
  }
  if (isErrorLike(value)) {
    return serializeSafeError(value);
  }
  if (isRawResponseLike(value)) {
    return serializeSafeResponse(value);
  }
  if (isRawRequestLike(value)) {
    return serializeSafeRequest(value);
  }

  seen.add(value);
  const sanitized: UnknownRecord = {};
  for (const [entryKey, entryValue] of Object.entries(value)) {
    if (SENSITIVE_NESTED_KEY_PATTERN.test(entryKey)) {
      continue;
    }
    sanitized[entryKey] = sanitizeLogValue(entryValue, entryKey, depth + 1, seen);
  }
  return sanitized;
}

/**
 * Pino hook input sanitizer. Top-level req/res/err are left for the safe
 * serializers; all other nested metadata is recursively projected so an
 * arbitrary nested request/error object cannot reintroduce headers, query
 * strings, cookies, bodies, or tokens.
 */
export function sanitizeLogArguments(args: unknown[]): unknown[] {
  return args.map((arg, index) => {
    if (index === 0 && isRecord(arg)) {
      const sanitized: UnknownRecord = {};
      for (const [key, value] of Object.entries(arg)) {
        if (key === "req" || key === "res" || key === "err") {
          sanitized[key] = value;
          continue;
        }
        if (SENSITIVE_NESTED_KEY_PATTERN.test(key)) {
          continue;
        }
        sanitized[key] = sanitizeLogValue(value, key, 0, new WeakSet<object>());
      }
      return sanitized;
    }
    if (isRecord(arg)) {
      return sanitizeLogValue(arg, null, 0, new WeakSet<object>());
    }
    return arg;
  });
}

/**
 * Defense-in-depth redaction for objects logged outside the allowlisted
 * serializers. Never include request/response headers or credential-bearing
 * fields in log output.
 */
export const SAFE_LOG_REDACT_PATHS: string[] = [
  "headers",
  "req.headers",
  "res.headers",
  "*.headers",
  "query",
  "body",
  "params",
  "req.query",
  "req.body",
  "req.params",
  "*.query",
  "*.body",
  "*.params",
  "authorization",
  "cookie",
  "*.authorization",
  "*.cookie",
  "*.accessToken",
  "*.refreshToken",
  "*.sessionId",
  "*.apiKey",
  "*.password",
  "*.token",
  "*.secret",
];

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null;
}

function readProperty(value: UnknownRecord, key: string): unknown {
  try {
    return value[key];
  } catch {
    return undefined;
  }
}

function safeIdentifier(value: unknown, fallback: string): string {
  return typeof value === "string" && SAFE_IDENTIFIER_PATTERN.test(value)
    ? value
    : fallback;
}

function safeCode(value: unknown): string | number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && SAFE_CODE_PATTERN.test(value)) {
    return value;
  }
  return undefined;
}

function safeStatus(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function errorConstructorName(value: UnknownRecord): string {
  try {
    const prototype: unknown = Object.getPrototypeOf(value);
    if (isRecord(prototype)) {
      const constructor = readProperty(prototype, "constructor");
      if (typeof constructor === "function" && typeof constructor.name === "string") {
        return safeIdentifier(constructor.name, "Error");
      }
    }
  } catch {
    // Fall through to the safe generic classification.
  }
  return "Error";
}

function isErrorLike(value: unknown): value is UnknownRecord {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof readProperty(value, "message") === "string" ||
    typeof readProperty(value, "name") === "string"
  );
}

/**
 * Strips query strings and fragments, and removes control characters. The
 * returned value is the sanitized path only; raw query strings are never
 * retained.
 */
function stripControlCharacters(value: string): string {
  let result = "";
  for (const character of value) {
    const code = character.charCodeAt(0);
    if (code > 0x1f && code !== 0x7f) {
      result += character;
    }
  }
  return result;
}

export function sanitizeRequestPath(input: unknown): string {
  if (typeof input !== "string") {
    return "/";
  }
  const pathOnly = stripControlCharacters(input.split(/[?#]/, 1)[0] ?? "").trim();
  if (!pathOnly) {
    return "/";
  }
  return pathOnly.slice(0, MAX_PATH_LENGTH);
}

/** Request serializer compatible with pino/pino-http; never emits headers or query data. */
export function serializeSafeRequest(value: unknown): SafeRequestLog {
  if (!isRecord(value)) {
    return { method: "UNKNOWN", url: "/" };
  }

  const methodValue = readProperty(value, "method");
  const method =
    typeof methodValue === "string" && SAFE_METHOD_PATTERN.test(methodValue)
      ? methodValue.toUpperCase()
      : "UNKNOWN";

  let rawUrl: unknown = readProperty(value, "originalUrl");
  if (typeof rawUrl !== "string") {
    rawUrl = readProperty(value, "url");
  }
  if (isRecord(rawUrl)) {
    rawUrl = readProperty(rawUrl, "pathname");
  }

  return {
    method,
    url: sanitizeRequestPath(rawUrl),
  };
}

/** Response serializer; status code only, never response headers such as Set-Cookie. */
export function serializeSafeResponse(value: unknown): SafeResponseLog {
  if (!isRecord(value)) {
    return { statusCode: null };
  }
  const statusCode = readProperty(value, "statusCode");
  return {
    statusCode:
      typeof statusCode === "number" && Number.isFinite(statusCode) ? statusCode : null,
  };
}

/**
 * Error serializer preserving only a safe classification (constructor/name,
 * code, numeric status, and recursively classified error-like causes). Error
 * messages, stacks, raw objects, and arbitrary properties such as headers,
 * request, config, or body are omitted.
 */
export function serializeSafeError(
  value: unknown,
  depth: number = 0,
  seen: WeakSet<object> = new WeakSet(),
): SafeErrorLog {
  if (!isRecord(value)) {
    return { type: "Error", name: "NonErrorValue" };
  }
  if (seen.has(value)) {
    return { type: "Error", name: "CircularCause" };
  }

  const type = errorConstructorName(value);
  const result: SafeErrorLog = {
    type,
    name: safeIdentifier(readProperty(value, "name"), type),
  };

  const code = safeCode(readProperty(value, "code"));
  if (code !== undefined) {
    result.code = code;
  }

  const status = safeStatus(readProperty(value, "status"));
  if (status !== undefined) {
    result.status = status;
  }

  const statusCode = safeStatus(readProperty(value, "statusCode"));
  if (statusCode !== undefined) {
    result.statusCode = statusCode;
  }

  if (depth < 2) {
    const cause = readProperty(value, "cause");
    if (isRecord(cause) && cause !== value && isErrorLike(cause)) {
      seen.add(value);
      result.cause = serializeSafeError(cause, depth + 1, seen);
    }
  }

  return result;
}

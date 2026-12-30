import type { Logger } from "pino";
import { pinoHttp } from "pino-http";
import { SAFE_LOG_HOOKS, logger as defaultLogger } from "./logger.js";
import {
  SAFE_LOG_REDACT_PATHS,
  serializeSafeError,
  serializeSafeRequest,
  serializeSafeResponse,
} from "./log-redaction.js";

/**
 * Production/staging HTTP request logging integration.
 *
 * - Uses the project's logger and safe serializers for req/res/err.
 * - `wrapSerializers: false` avoids pino-http's default serializer extracting
 *   headers, query strings, response headers, or raw error properties before
 *   our allowlisted serializers run.
 * - Request correlation remains available through `requestId`.
 * - Bodies are never logged.
 */
export function createHttpRequestLogger(loggerInstance: Logger = defaultLogger) {
  return pinoHttp({
    logger: loggerInstance,
    wrapSerializers: false,
    serializers: {
      req: serializeSafeRequest,
      res: serializeSafeResponse,
      err: serializeSafeError,
    },
    redact: {
      paths: [...SAFE_LOG_REDACT_PATHS],
      censor: "[REDACTED]",
    },
    hooks: SAFE_LOG_HOOKS,
    customProps: (req) => {
      const requestId = (req as { requestId?: unknown }).requestId;
      return typeof requestId === "string" ? { requestId } : {};
    },
    autoLogging: true,
  });
}

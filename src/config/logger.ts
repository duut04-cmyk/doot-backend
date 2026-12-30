import pino, { type LoggerOptions } from "pino";
import { env } from "./env.js";
import {
  SAFE_LOG_REDACT_PATHS,
  sanitizeLogArguments,
  serializeSafeError,
  serializeSafeRequest,
  serializeSafeResponse,
} from "./log-redaction.js";

export const SAFE_LOG_HOOKS: NonNullable<LoggerOptions["hooks"]> = {
  logMethod: function logMethod(args, method) {
    method.apply(this, sanitizeLogArguments(args) as Parameters<typeof method>);
  },
};

export function buildLoggerOptions(overrides?: { level?: string }): LoggerOptions {
  const defaultLevel =
    env.NODE_ENV === "test"
      ? "silent"
      : env.NODE_ENV === "production"
        ? "info"
        : "debug";

  return {
    level: overrides?.level ?? defaultLevel,
    base: {
      service: "dutt-backend",
      env: env.NODE_ENV,
    },
    timestamp: pino.stdTimeFunctions.isoTime,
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
  };
}

export const logger = pino(buildLoggerOptions());

import { createHash } from "node:crypto";
import { isIP } from "node:net";
import type { NextFunction, Request, Response } from "express";
import { Redis } from "ioredis";
import { env } from "../../config/env.js";
import { logger } from "../../config/logger.js";
import { AppError } from "../errors/app-error.js";
import { ErrorCodes } from "../errors/error-codes.js";

function isRateLimitEnabled(): boolean {
  if (env.NODE_ENV !== "test") {
    return true;
  }
  return process.env.ENABLE_RATE_LIMIT_TESTS === "true";
}

export type RateLimitWindow = {
  windowMs: number;
  max: number;
};

export type RateLimitStoreResult = {
  allowed: boolean;
  retryAfterSeconds: number;
};

export interface RateLimitStore {
  consume(key: string, window: RateLimitWindow): Promise<RateLimitStoreResult>;
  reset(): void | Promise<void>;
}

type StoreEntry = {
  count: number;
  resetAt: number;
};

export class MemoryRateLimitStore implements RateLimitStore {
  private readonly entries = new Map<string, StoreEntry>();

  async consume(key: string, window: RateLimitWindow): Promise<RateLimitStoreResult> {
    const now = Date.now();
    let entry = this.entries.get(key);

    if (!entry || now >= entry.resetAt) {
      entry = { count: 0, resetAt: now + window.windowMs };
      this.entries.set(key, entry);
    }

    entry.count += 1;

    if (entry.count > window.max) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
      };
    }

    return { allowed: true, retryAfterSeconds: 0 };
  }

  reset(): void {
    this.entries.clear();
  }
}

export type RateLimitRedisClient = {
  eval(
    script: string,
    numKeys: number,
    ...args: Array<string | number>
  ): Promise<unknown>;
};

const REDIS_CONSUME_SCRIPT = `
local current = redis.call("INCR", KEYS[1])
if current == 1 then
  redis.call("PEXPIRE", KEYS[1], ARGV[1])
end
local ttl = redis.call("PTTL", KEYS[1])
if ttl < 0 then
  redis.call("PEXPIRE", KEYS[1], ARGV[1])
  ttl = tonumber(ARGV[1])
end
if current > tonumber(ARGV[2]) then
  return {0, ttl}
end
return {1, ttl}
`;

export class RedisRateLimitStore implements RateLimitStore {
  constructor(
    private readonly client: RateLimitRedisClient,
    private readonly fallback: RateLimitStore = new MemoryRateLimitStore(),
    private readonly keyPrefix: string = "dutt:ratelimit:",
  ) {}

  async consume(key: string, window: RateLimitWindow): Promise<RateLimitStoreResult> {
    try {
      const result = await this.client.eval(
        REDIS_CONSUME_SCRIPT,
        1,
        `${this.keyPrefix}${key}`,
        window.windowMs,
        window.max,
      );
      const tuple = Array.isArray(result) ? result : [];
      const allowed = Number(tuple[0]) === 1;
      const ttlMs = Number(tuple[1]);
      return {
        allowed,
        retryAfterSeconds: allowed
          ? 0
          : Math.max(
              1,
              Math.ceil((Number.isFinite(ttlMs) ? ttlMs : window.windowMs) / 1000),
            ),
      };
    } catch (error) {
      // Never silently drop limiting: log and enforce the in-process window
      // while Redis is unavailable.
      logger.error(
        { err: error instanceof Error ? error.message : "unknown" },
        "rate_limit_redis_failed_falling_back_to_memory",
      );
      return this.fallback.consume(key, window);
    }
  }

  async reset(): Promise<void> {
    await this.fallback.reset();
  }
}

export function createRateLimitStoreFromEnv(config?: {
  redisUrl?: string;
  nodeEnv?: string;
}): RateLimitStore {
  const redisUrl = config?.redisUrl ?? env.REDIS_URL;
  const nodeEnv = config?.nodeEnv ?? env.NODE_ENV;
  if (redisUrl) {
    const client = new Redis(redisUrl, {
      connectTimeout: 2_000,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      retryStrategy: (times) => Math.min(times * 200, 2_000),
    });
    client.on("error", (error: Error) => {
      logger.error({ err: error.message }, "rate_limit_redis_client_error");
    });
    return new RedisRateLimitStore(client);
  }
  if (nodeEnv === "production") {
    logger.error(
      { event: "rate_limit_redis_not_configured" },
      "rate_limit_redis_not_configured",
    );
  }
  return new MemoryRateLimitStore();
}

const defaultStore: RateLimitStore = createRateLimitStoreFromEnv();

export function resetRateLimitStores(): void {
  void defaultStore.reset();
}

function normalizeIpToken(token: string): string | null {
  let value = token.trim().replace(/^"|"$/g, "");
  if (!value) {
    return null;
  }
  if (value.startsWith("[")) {
    const end = value.indexOf("]");
    if (end > 1) {
      value = value.slice(1, end);
    }
  } else if (/^\d{1,3}(?:\.\d{1,3}){3}:\d+$/.test(value)) {
    value = value.slice(0, value.lastIndexOf(":"));
  }
  return isIP(value) ? value : null;
}

/**
 * Selects the client address from X-Forwarded-For by walking from the
 * right-most entry based on the number of trusted proxy hops. This prevents
 * spoofed left-most entries from changing the rate-limit bucket.
 */
export function selectClientIpFromForwardedFor(
  header: string | string[] | undefined,
  trustedProxyHops: number,
): string | null {
  if (!header || trustedProxyHops < 1) {
    return null;
  }
  const raw = Array.isArray(header) ? header.join(",") : header;
  const entries = raw
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
  if (entries.length === 0) {
    return null;
  }
  const index = Math.max(0, entries.length - trustedProxyHops);
  return normalizeIpToken(entries[index]!);
}

function trustedProxyHopsForRequest(req: Request): number | null {
  const trust = req.app?.get?.("trust proxy");
  if (typeof trust === "number" && trust > 0) {
    return trust;
  }
  if (trust === true) {
    return 1;
  }
  return null;
}

export function getClientIp(req: Request): string {
  const trustedHops = trustedProxyHopsForRequest(req);
  if (trustedHops !== null) {
    const forwarded = selectClientIpFromForwardedFor(
      req.headers["x-forwarded-for"],
      trustedHops,
    );
    if (forwarded) {
      return forwarded;
    }
  }
  const requestIp = req.ip ? normalizeIpToken(req.ip) : null;
  if (requestIp) {
    return requestIp;
  }
  return req.socket?.remoteAddress ?? "unknown";
}

function hashKey(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 24);
}

function rateLimitError(): AppError {
  return new AppError("Too many requests. Please try again later.", {
    statusCode: 429,
    code: ErrorCodes.RATE_LIMIT_EXCEEDED,
  });
}

async function enforceRateLimit(
  key: string,
  window: RateLimitWindow,
  res: Response,
  next: NextFunction,
  store: RateLimitStore,
): Promise<void> {
  if (!isRateLimitEnabled()) {
    next();
    return;
  }
  try {
    const result = await store.consume(key, window);
    if (!result.allowed) {
      res.setHeader("Retry-After", String(result.retryAfterSeconds));
      next(rateLimitError());
      return;
    }
    next();
  } catch (error) {
    next(error);
  }
}

export function createIpRateLimiter(
  scope: string,
  window: RateLimitWindow,
  store: RateLimitStore = defaultStore,
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const key = `ip:${scope}:${getClientIp(req)}`;
    void enforceRateLimit(key, window, res, next, store);
  };
}

export function createEmailBodyRateLimiter(
  scope: string,
  window: RateLimitWindow,
  store: RateLimitStore = defaultStore,
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const email =
      typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : null;
    if (!email) {
      next();
      return;
    }
    const key = `email:${scope}:${hashKey(email)}`;
    void enforceRateLimit(key, window, res, next, store);
  };
}

export function createBodyFieldRateLimiter(
  scope: string,
  field: string,
  window: RateLimitWindow,
  store: RateLimitStore = defaultStore,
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const value = typeof req.body?.[field] === "string" ? req.body[field].trim() : null;
    if (!value) {
      next();
      return;
    }
    const key = `${field}:${scope}:${hashKey(value)}`;
    void enforceRateLimit(key, window, res, next, store);
  };
}

export function createAuthenticatedDeliveryOtpRateLimiter(
  scope: "pickup-generate" | "delivery-generate" | "pickup-verify" | "delivery-verify",
  window: RateLimitWindow,
  store: RateLimitStore = defaultStore,
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const userId = req.user?.id;
    const deliveryId = typeof req.params?.id === "string" ? req.params.id : null;
    if (!userId || !deliveryId) {
      next();
      return;
    }
    const key = `otp:${scope}:${userId}:${deliveryId}`;
    void enforceRateLimit(key, window, res, next, store);
  };
}

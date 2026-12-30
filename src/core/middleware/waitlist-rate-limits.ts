import type { RequestHandler } from "express";
import {
  createEmailBodyRateLimiter,
  createIpRateLimiter,
  type RateLimitStore,
  type RateLimitWindow,
} from "./rate-limit.js";

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;

export const WAITLIST_RATE_LIMIT_WINDOWS = {
  /** Public registration attempts per client IP. */
  registerIp: { windowMs: FIFTEEN_MINUTES_MS, max: 10 },
  /** Public registration attempts per normalized email address. */
  registerEmail: { windowMs: FIFTEEN_MINUTES_MS, max: 5 },
} as const satisfies Record<string, RateLimitWindow>;

export function createWaitlistIpRateLimit(store?: RateLimitStore): RequestHandler {
  return createIpRateLimiter(
    "waitlistRegisterIp",
    WAITLIST_RATE_LIMIT_WINDOWS.registerIp,
    store,
  );
}

export function createWaitlistEmailRateLimit(store?: RateLimitStore): RequestHandler {
  return createEmailBodyRateLimiter(
    "waitlistRegisterEmail",
    WAITLIST_RATE_LIMIT_WINDOWS.registerEmail,
    store,
  );
}

export const waitlistIpRateLimit = createWaitlistIpRateLimit();
export const waitlistEmailRateLimit = createWaitlistEmailRateLimit();

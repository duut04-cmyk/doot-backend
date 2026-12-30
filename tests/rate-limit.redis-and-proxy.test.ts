import express from "express";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import {
  createIpRateLimiter,
  createRateLimitStoreFromEnv,
  getClientIp,
  MemoryRateLimitStore,
  RedisRateLimitStore,
  resetRateLimitStores,
  selectClientIpFromForwardedFor,
  type RateLimitRedisClient,
  type RateLimitStore,
} from "../src/core/middleware/rate-limit.js";
import { env } from "../src/config/env.js";

describe("client IP / trust proxy parsing", () => {
  it("uses the right-most forwarded entry for a single trusted proxy", () => {
    expect(selectClientIpFromForwardedFor("1.2.3.4, 203.0.113.9", 1)).toBe(
      "203.0.113.9",
    );
    expect(selectClientIpFromForwardedFor("spoofed, 198.51.100.7", 1)).toBe(
      "198.51.100.7",
    );
  });

  it("walks trusted proxy hops from the right", () => {
    const header = "198.51.100.7, 203.0.113.9";
    expect(selectClientIpFromForwardedFor(header, 1)).toBe("203.0.113.9");
    expect(selectClientIpFromForwardedFor(header, 2)).toBe("198.51.100.7");
  });

  it("normalizes IPv6 and port forms and rejects malformed entries", () => {
    expect(selectClientIpFromForwardedFor("[2001:db8::2]:443, 203.0.113.9", 1)).toBe(
      "203.0.113.9",
    );
    expect(selectClientIpFromForwardedFor("203.0.113.1:5555", 1)).toBe("203.0.113.1");
    expect(selectClientIpFromForwardedFor("203.0.113.9, not-an-ip", 1)).toBeNull();
    expect(selectClientIpFromForwardedFor("203.0.113.9", 0)).toBeNull();
  });

  it("ignores spoofed X-Forwarded-For when trust proxy is disabled", () => {
    const req = {
      headers: { "x-forwarded-for": "1.2.3.4, 203.0.113.9" },
      ip: "10.0.0.5",
      socket: { remoteAddress: "10.0.0.5" },
      app: { get: () => false },
    } as unknown as express.Request;

    expect(getClientIp(req)).toBe("10.0.0.5");
  });

  it("uses configured proxy hops from the Express app", () => {
    const req = {
      headers: { "x-forwarded-for": "1.2.3.4, 203.0.113.9" },
      ip: "10.0.0.5",
      socket: { remoteAddress: "10.0.0.5" },
      app: { get: () => 1 },
    } as unknown as express.Request;

    expect(getClientIp(req)).toBe("203.0.113.9");
  });

  it("configures Express trust proxy from TRUST_PROXY_HOPS", () => {
    const app = createApp({ exposeSwagger: false });
    expect(app.get("trust proxy")).toBe(
      env.TRUST_PROXY_HOPS > 0 ? env.TRUST_PROXY_HOPS : false,
    );
  });
});

describe("Redis-backed rate limiting", () => {
  const originalEnableRateLimitTests = process.env.ENABLE_RATE_LIMIT_TESTS;

  beforeAll(() => {
    process.env.ENABLE_RATE_LIMIT_TESTS = "true";
  });

  afterAll(() => {
    if (originalEnableRateLimitTests === undefined) {
      delete process.env.ENABLE_RATE_LIMIT_TESTS;
    } else {
      process.env.ENABLE_RATE_LIMIT_TESTS = originalEnableRateLimitTests;
    }
  });

  afterEach(() => {
    resetRateLimitStores();
  });

  it("uses an atomic Redis script with the expected key and window bounds", async () => {
    const counts = new Map<string, number>();
    const client: RateLimitRedisClient = {
      eval: vi.fn(async (script, numKeys, key, windowMs, max) => {
        expect(script).toContain("INCR");
        expect(script).toContain("PEXPIRE");
        expect(numKeys).toBe(1);
        expect(windowMs).toBe(60_000);
        expect(max).toBe(2);
        const next = (counts.get(String(key)) ?? 0) + 1;
        counts.set(String(key), next);
        return next > 2 ? [0, 60_000] : [1, 60_000];
      }),
    };
    const store = new RedisRateLimitStore(client);

    await expect(
      store.consume("ip:login:203.0.113.9", { windowMs: 60_000, max: 2 }),
    ).resolves.toEqual({ allowed: true, retryAfterSeconds: 0 });
    await expect(
      store.consume("ip:login:203.0.113.9", { windowMs: 60_000, max: 2 }),
    ).resolves.toEqual({ allowed: true, retryAfterSeconds: 0 });
    const blocked = await store.consume("ip:login:203.0.113.9", {
      windowMs: 60_000,
      max: 2,
    });
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(1);
    expect(client.eval).toHaveBeenCalledTimes(3);
    expect((client.eval as ReturnType<typeof vi.fn>).mock.calls[0]?.[2]).toBe(
      "dutt:ratelimit:ip:login:203.0.113.9",
    );
  });

  it("shares atomic counters across multiple Redis-backed store instances", async () => {
    const sharedCounts = new Map<string, number>();
    const makeClient = (): RateLimitRedisClient => ({
      eval: vi.fn(async (_script, _numKeys, key, windowMs, max) => {
        const name = String(key);
        const next = (sharedCounts.get(name) ?? 0) + 1;
        sharedCounts.set(name, next);
        return next > Number(max) ? [0, Number(windowMs)] : [1, Number(windowMs)];
      }),
    });
    const instanceA = new RedisRateLimitStore(makeClient());
    const instanceB = new RedisRateLimitStore(makeClient());
    const window = { windowMs: 60_000, max: 2 };

    await expect(instanceA.consume("ip:multi:203.0.113.9", window)).resolves.toEqual({
      allowed: true,
      retryAfterSeconds: 0,
    });
    await expect(instanceB.consume("ip:multi:203.0.113.9", window)).resolves.toEqual({
      allowed: true,
      retryAfterSeconds: 0,
    });
    const blocked = await instanceB.consume("ip:multi:203.0.113.9", window);
    expect(blocked).toEqual({ allowed: false, retryAfterSeconds: 60 });
    expect(sharedCounts.get("dutt:ratelimit:ip:multi:203.0.113.9")).toBe(3);

    await expect(instanceA.consume("ip:multi:203.0.113.10", window)).resolves.toEqual({
      allowed: true,
      retryAfterSeconds: 0,
    });
  });

  it("falls back to the local store when Redis fails instead of silently allowing unlimited requests", async () => {
    const fallback = new MemoryRateLimitStore();
    const client: RateLimitRedisClient = {
      eval: vi.fn(async () => {
        throw new Error("redis connection refused");
      }),
    };
    const store = new RedisRateLimitStore(client, fallback);
    const window = { windowMs: 60_000, max: 1 };

    await expect(store.consume("ip:login:203.0.113.9", window)).resolves.toMatchObject({
      allowed: true,
    });
    await expect(store.consume("ip:login:203.0.113.9", window)).resolves.toMatchObject({
      allowed: false,
    });
    expect(client.eval).toHaveBeenCalledTimes(2);
  });

  it("applies Redis decisions through the Express rate-limit middleware", async () => {
    const store: RateLimitStore = {
      consume: vi.fn(async () => ({ allowed: false, retryAfterSeconds: 42 })),
      reset: vi.fn(),
    };
    const app = express();
    app.set("trust proxy", 1);
    app.use(createIpRateLimiter("redis-test", { windowMs: 60_000, max: 1 }, store));
    app.get("/", (_req, res) => {
      res.status(200).json({ ok: true });
    });

    const response = await request(app)
      .get("/")
      .set("X-Forwarded-For", "1.2.3.4, 203.0.113.9");

    expect(response.status).toBe(429);
    expect(response.headers["retry-after"]).toBe("42");
    expect(store.consume).toHaveBeenCalledWith("ip:redis-test:203.0.113.9", {
      windowMs: 60_000,
      max: 1,
    });
  });

  it("does not let spoofed left-most X-Forwarded-For entries bypass IP limits", async () => {
    const app = express();
    app.set("trust proxy", 1);
    app.use(
      createIpRateLimiter(
        "spoof-test",
        { windowMs: 60_000, max: 2 },
        new MemoryRateLimitStore(),
      ),
    );
    app.get("/", (_req, res) => {
      res.status(200).json({ ok: true });
    });

    for (const spoofed of ["10.0.0.1", "10.0.0.2"]) {
      const ok = await request(app)
        .get("/")
        .set("X-Forwarded-For", `${spoofed}, 203.0.113.50`);
      expect(ok.status).toBe(200);
    }

    const blocked = await request(app)
      .get("/")
      .set("X-Forwarded-For", "10.0.0.99, 203.0.113.50");
    expect(blocked.status).toBe(429);

    const otherClient = await request(app)
      .get("/")
      .set("X-Forwarded-For", "10.0.0.1, 203.0.113.51");
    expect(otherClient.status).toBe(200);
  });

  it("selects memory store in test and supports explicit store construction", () => {
    expect(createRateLimitStoreFromEnv({ nodeEnv: "test" })).toBeInstanceOf(
      MemoryRateLimitStore,
    );
  });
});

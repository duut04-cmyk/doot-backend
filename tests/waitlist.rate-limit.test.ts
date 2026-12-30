import express from "express";
import request from "supertest";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { createApp } from "../src/app.js";
import { ErrorCodes } from "../src/core/errors/error-codes.js";
import { errorHandlerMiddleware } from "../src/core/middleware/error-handler.js";
import { requestIdMiddleware } from "../src/core/middleware/request-id.js";
import {
  MemoryRateLimitStore,
  RedisRateLimitStore,
  resetRateLimitStores,
  type RateLimitRedisClient,
} from "../src/core/middleware/rate-limit.js";
import {
  createWaitlistEmailRateLimit,
  createWaitlistIpRateLimit,
  WAITLIST_RATE_LIMIT_WINDOWS,
} from "../src/core/middleware/waitlist-rate-limits.js";
import { WaitlistController } from "../src/modules/waitlist/waitlist.controller.js";
import { createWaitlistRouter } from "../src/modules/waitlist/waitlist.routes.js";
import type { WaitlistService } from "../src/modules/waitlist/waitlist.service.js";

describe("Public waitlist rate limiting", () => {
  const register = vi.fn();

  beforeAll(() => {
    process.env.ENABLE_RATE_LIMIT_TESTS = "true";
  });

  afterAll(() => {
    delete process.env.ENABLE_RATE_LIMIT_TESTS;
  });

  beforeEach(() => {
    resetRateLimitStores();
    register.mockReset();
    register.mockResolvedValue({
      success: true,
      data: { status: "REGISTERED", confirmationEmail: "ACCEPTED" },
      message: "accepted",
    });
  });

  afterEach(() => {
    resetRateLimitStores();
  });

  function createWaitlistApp() {
    const service = { register } as unknown as WaitlistService;
    return createApp({
      waitlistController: new WaitlistController(service),
      exposeSwagger: false,
    });
  }

  it("enforces the IP registration limit with a consistent 429 shape", async () => {
    const app = createWaitlistApp();
    const max = WAITLIST_RATE_LIMIT_WINDOWS.registerIp.max;

    for (let attempt = 0; attempt < max; attempt += 1) {
      const response = await request(app)
        .post("/api/v1/waitlist")
        .set("X-Forwarded-For", "203.0.113.20")
        .send({
          name: "User",
          email: `ip-limit-${attempt}@example.com`,
        });
      expect(response.status).toBe(201);
    }

    const blocked = await request(app)
      .post("/api/v1/waitlist")
      .set("X-Forwarded-For", "203.0.113.20")
      .send({ name: "User", email: "ip-limit-blocked@example.com" });

    expect(blocked.status).toBe(429);
    expect(blocked.body).toMatchObject({
      success: false,
      error: {
        code: ErrorCodes.RATE_LIMIT_EXCEEDED,
        message: "Too many requests. Please try again later.",
      },
    });
    expect(blocked.body.requestId).toBeTruthy();
    expect(blocked.headers["retry-after"]).toBeTruthy();
    expect(register).toHaveBeenCalledTimes(max);
  });

  it("enforces the normalized-email registration limit across case and whitespace variants", async () => {
    const app = createWaitlistApp();
    const max = WAITLIST_RATE_LIMIT_WINDOWS.registerEmail.max;

    for (let attempt = 0; attempt < max; attempt += 1) {
      const response = await request(app)
        .post("/api/v1/waitlist")
        .set("X-Forwarded-For", `203.0.113.${attempt + 1}`)
        .send({
          name: "Email User",
          email:
            attempt % 2 === 0
              ? "  Normalized.User@Example.COM "
              : "normalized.user@example.com",
        });
      expect(response.status).toBe(201);
    }

    const blocked = await request(app)
      .post("/api/v1/waitlist")
      .set("X-Forwarded-For", "203.0.113.99")
      .send({ name: "Email User", email: "NORMALIZED.USER@example.com" });

    expect(blocked.status).toBe(429);
    expect(blocked.body.success).toBe(false);
    expect(blocked.body.error.code).toBe(ErrorCodes.RATE_LIMIT_EXCEEDED);
    expect(blocked.headers["retry-after"]).toBeTruthy();
    expect(register).toHaveBeenCalledTimes(max);
  });

  it("keeps rate-limit failures generic for invalid and unknown emails", async () => {
    const app = createWaitlistApp();
    const max = WAITLIST_RATE_LIMIT_WINDOWS.registerIp.max;

    for (let attempt = 0; attempt < max; attempt += 1) {
      await request(app)
        .post("/api/v1/waitlist")
        .set("X-Forwarded-For", "203.0.113.50")
        .send({ name: "User", email: `unknown-${attempt}@example.com` });
    }

    const blocked = await request(app)
      .post("/api/v1/waitlist")
      .set("X-Forwarded-For", "203.0.113.50")
      .send({ name: "User", email: "malformed-email" });

    expect(blocked.status).toBe(429);
    expect(blocked.body.error).toEqual({
      code: ErrorCodes.RATE_LIMIT_EXCEEDED,
      message: "Too many requests. Please try again later.",
    });
    expect(blocked.body.error.message).not.toContain("email");
  });

  it("falls back to the in-process store for waitlist limits when Redis fails", async () => {
    const fallback = new MemoryRateLimitStore();
    const client: RateLimitRedisClient = {
      eval: vi.fn(async () => {
        throw new Error("redis unavailable");
      }),
    };
    const store = new RedisRateLimitStore(client, fallback);
    const service = { register } as unknown as WaitlistService;
    const controller = new WaitlistController(service);

    const app = express();
    app.use(express.json());
    app.use(requestIdMiddleware);
    app.use(
      "/api/v1/waitlist",
      createWaitlistRouter(controller, {
        ipRateLimit: createWaitlistIpRateLimit(store),
        emailRateLimit: createWaitlistEmailRateLimit(store),
      }),
    );
    app.use(errorHandlerMiddleware);

    const max = WAITLIST_RATE_LIMIT_WINDOWS.registerIp.max;
    for (let attempt = 0; attempt < max; attempt += 1) {
      const response = await request(app)
        .post("/api/v1/waitlist")
        .set("X-Forwarded-For", "203.0.113.77")
        .send({ name: "Fallback", email: `fallback-${attempt}@example.com` });
      expect(response.status).toBe(201);
    }

    const blocked = await request(app)
      .post("/api/v1/waitlist")
      .set("X-Forwarded-For", "203.0.113.77")
      .send({ name: "Fallback", email: "fallback-blocked@example.com" });

    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe(ErrorCodes.RATE_LIMIT_EXCEEDED);
    expect(blocked.headers["retry-after"]).toBeTruthy();
    expect(
      (client.eval as ReturnType<typeof vi.fn>).mock.calls.length,
    ).toBeGreaterThanOrEqual(WAITLIST_RATE_LIMIT_WINDOWS.registerIp.max + 1);
  });
});

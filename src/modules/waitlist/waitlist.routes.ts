import type { RequestHandler } from "express";
import { Router } from "express";
import {
  createWaitlistEmailRateLimit,
  createWaitlistIpRateLimit,
} from "../../core/middleware/waitlist-rate-limits.js";
import { validateRequest } from "../../core/validation/index.js";
import { waitlistController, type WaitlistController } from "./waitlist.controller.js";
import { registerWaitlistSchema } from "./waitlist.schema.js";

export function createWaitlistRouter(
  controller: WaitlistController = waitlistController,
  rateLimits?: {
    ipRateLimit?: RequestHandler;
    emailRateLimit?: RequestHandler;
  },
): Router {
  const router = Router();
  const ipRateLimit = rateLimits?.ipRateLimit ?? createWaitlistIpRateLimit();
  const emailRateLimit = rateLimits?.emailRateLimit ?? createWaitlistEmailRateLimit();

  router.get("/policy", controller.policy);

  router.post(
    "/",
    ipRateLimit,
    validateRequest({ body: registerWaitlistSchema }),
    emailRateLimit,
    controller.register,
  );

  return router;
}

export const waitlistRouter = createWaitlistRouter();

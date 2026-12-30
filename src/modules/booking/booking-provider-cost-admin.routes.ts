import type { NextFunction, Request, Response } from "express";
import { Router } from "express";
import { z } from "zod";
import { authenticate } from "../../core/middleware/authenticate.js";
import { requireRole } from "../../core/middleware/authorize.js";
import { validateRequest } from "../../core/validation/index.js";
import {
  bookingProviderCostAdminController,
  type BookingProviderCostAdminController,
} from "./booking-provider-cost-admin.controller.js";

type AuthenticateMiddleware = (
  req: Request,
  res: Response,
  next: NextFunction,
) => void | Promise<void>;

const bookingIdParamsSchema = z.object({
  bookingId: z.string().uuid(),
});

const reviewQueueQuerySchema = z.object({
  filter: z
    .enum([
      "all",
      "pending_cost",
      "on_hold",
      "cancel_processing",
      "cancelled",
      "reconciled",
    ])
    .optional(),
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(50).optional(),
});

const reconcileBodySchema = z.object({
  reason: z.string().trim().min(3).max(2000),
});

const resolveHoldBodySchema = z.object({
  reason: z.string().trim().min(8).max(2000),
  absorbException: z.literal(true),
});

export function createAdminProviderCostRouter(options?: {
  controller?: BookingProviderCostAdminController;
  authenticateMiddleware?: AuthenticateMiddleware;
}): Router {
  const router = Router();
  const controller = options?.controller ?? bookingProviderCostAdminController;
  const auth = options?.authenticateMiddleware ?? authenticate;
  router.use(auth, requireRole("ADMIN"));

  router.get(
    "/review-queue",
    validateRequest({ query: reviewQueueQuerySchema }),
    controller.listReviewQueue,
  );
  router.get(
    "/:bookingId/detail",
    validateRequest({ params: bookingIdParamsSchema }),
    controller.getReviewDetail,
  );
  router.post(
    "/:bookingId/reconcile-statement",
    validateRequest({ params: bookingIdParamsSchema, body: reconcileBodySchema }),
    controller.reconcileFromStatement,
  );
  router.post(
    "/:bookingId/resolve-hold",
    validateRequest({ params: bookingIdParamsSchema, body: resolveHoldBodySchema }),
    controller.resolveHold,
  );

  return router;
}

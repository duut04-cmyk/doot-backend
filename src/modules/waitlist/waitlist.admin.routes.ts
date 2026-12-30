import type { RequestHandler } from "express";
import { Router } from "express";
import { authenticate } from "../../core/middleware/authenticate.js";
import { requireRole } from "../../core/middleware/authorize.js";
import { validateRequest } from "../../core/validation/index.js";
import {
  waitlistAdminController,
  type WaitlistAdminController,
} from "./waitlist.admin.controller.js";
import {
  campaignIdParamsSchema,
  createLaunchCampaignBodySchema,
  listWaitlistRegistrationsQuerySchema,
  resolveWaitlistReconciliationBodySchema,
  waitlistPaginationQuerySchema,
  waitlistRegistrationIdParamsSchema,
} from "./waitlist.admin.schema.js";
import {
  waitlistCampaignController,
  type WaitlistCampaignController,
} from "./waitlist.campaign.controller.js";
import { patchWaitlistSettingsBodySchema } from "./waitlist.settings.service.js";

export function createWaitlistAdminRouter(options?: {
  adminController?: WaitlistAdminController;
  campaignController?: WaitlistCampaignController;
  authenticateMiddleware?: RequestHandler;
}): Router {
  const router = Router();
  const adminController = options?.adminController ?? waitlistAdminController;
  const campaignController = options?.campaignController ?? waitlistCampaignController;
  const auth = options?.authenticateMiddleware ?? authenticate;

  router.use(auth, requireRole("ADMIN"));

  router.get(
    "/",
    validateRequest({ query: listWaitlistRegistrationsQuerySchema }),
    adminController.list,
  );

  router.get("/stats", adminController.stats);

  router.get("/settings", adminController.getSettings);

  router.patch(
    "/settings",
    validateRequest({ body: patchWaitlistSettingsBodySchema }),
    adminController.patchSettings,
  );

  router.get("/worker-readiness", adminController.workerReadiness);

  router.get(
    "/webhook-events/unmatched",
    validateRequest({ query: waitlistPaginationQuerySchema }),
    adminController.unmatchedWebhookEvents,
  );

  router.get(
    "/campaigns",
    validateRequest({ query: waitlistPaginationQuerySchema }),
    campaignController.list,
  );

  router.post(
    "/campaigns",
    validateRequest({ body: createLaunchCampaignBodySchema }),
    campaignController.create,
  );

  router.get(
    "/campaigns/:id",
    validateRequest({
      params: campaignIdParamsSchema,
      query: waitlistPaginationQuerySchema,
    }),
    campaignController.getById,
  );

  router.post(
    "/campaigns/:id/start",
    validateRequest({ params: campaignIdParamsSchema }),
    campaignController.start,
  );

  router.post(
    "/campaigns/:id/retry-failed",
    validateRequest({ params: campaignIdParamsSchema }),
    campaignController.retryFailed,
  );

  router.post(
    "/:id/reconciliation",
    validateRequest({
      params: waitlistRegistrationIdParamsSchema,
      body: resolveWaitlistReconciliationBodySchema,
    }),
    adminController.resolveReconciliation,
  );

  router.post(
    "/:id/retry-confirmation-email",
    validateRequest({ params: waitlistRegistrationIdParamsSchema }),
    adminController.retryConfirmationEmail,
  );

  router.post(
    "/:id/recover-confirmation-email",
    validateRequest({ params: waitlistRegistrationIdParamsSchema }),
    adminController.recoverConfirmationEmail,
  );

  router.delete(
    "/:id",
    validateRequest({ params: waitlistRegistrationIdParamsSchema }),
    adminController.deleteRegistration,
  );

  router.get(
    "/:id",
    validateRequest({ params: waitlistRegistrationIdParamsSchema }),
    adminController.getById,
  );

  return router;
}

export const waitlistAdminRouter = createWaitlistAdminRouter();

import { Router } from "express";
import { env } from "../config/env.js";
import { createAuthRouter } from "../modules/auth/auth.routes.js";
import type { AuthController } from "../modules/auth/auth.controller.js";
import { createDeliveryRouter } from "../modules/delivery/delivery.routes.js";
import type { DeliveryController } from "../modules/delivery/delivery.controller.js";
import { createAdminDeliveryListRouter } from "../modules/delivery/delivery-admin-list.routes.js";
import { createAdminDeliveryHistoryRouter } from "../modules/delivery/delivery-history.routes.js";
import { createAdminOperationalRouter } from "../modules/operations/operational.routes.js";
import { createCustomerAdminRouter } from "../modules/customer/customer.routes.js";
import type { CustomerController } from "../modules/customer/customer.controller.js";
import { createIntegrationAdminRouter } from "../modules/integration/integration.routes.js";
import type { IntegrationController } from "../modules/integration/integration.controller.js";
import { createSettingsAdminRouter } from "../modules/settings/settings.routes.js";
import type { SettingsController } from "../modules/settings/settings.controller.js";
import { createProviderAdminRouter } from "../modules/provider/provider.routes.js";
import type { ProviderController } from "../modules/provider/provider.controller.js";
import { createAdminOrchestrationListRouter } from "../modules/orchestration/orchestration-admin-list.routes.js";
import { createAdminReportingRouter } from "../modules/admin-reporting/reporting.routes.js";
import {
  createAdminFinanceRouter,
  createAdminPaymentsRouter,
  createAdminRefundsRouter,
} from "../modules/admin-finance/admin-finance.routes.js";
import { createAdminProviderCostRouter } from "../modules/booking/booking-provider-cost-admin.routes.js";
import { createTestSmsRouter } from "../modules/test-sms/test-sms.routes.js";
import { createPaymentWebhookRouter } from "../modules/payment/webhook/payment-webhook.routes.js";
import { createProviderWebhookRouter } from "../modules/provider/webhook/provider-webhook.routes.js";
import { createWaitlistRouter } from "../modules/waitlist/waitlist.routes.js";
import { createWaitlistResendWebhookRouter } from "../modules/waitlist/waitlist.webhook.routes.js";
import type { WaitlistController } from "../modules/waitlist/waitlist.controller.js";
import { createWaitlistAdminRouter } from "../modules/waitlist/waitlist.admin.routes.js";

export function createApiV1Router(options?: {
  authController?: AuthController;
  customerController?: CustomerController;
  deliveryController?: DeliveryController;
  integrationController?: IntegrationController;
  settingsController?: SettingsController;
  providerController?: ProviderController;
  waitlistController?: WaitlistController;
}): Router {
  const router = Router();

  router.get("/health", (_req, res) => {
    res.status(200).json({
      success: true,
      data: {
        status: "ok",
      },
    });
  });

  router.use("/waitlist/webhooks", createWaitlistResendWebhookRouter());
  router.use("/waitlist", createWaitlistRouter(options?.waitlistController));
  router.use("/admin/waitlist", createWaitlistAdminRouter());
  router.use("/auth", createAuthRouter(options?.authController));
  router.use("/deliveries", createDeliveryRouter(options?.deliveryController));
  router.use("/payments/webhooks", createPaymentWebhookRouter());
  router.use("/providers/webhooks", createProviderWebhookRouter());

  router.use(
    "/admin/customers",
    createCustomerAdminRouter(options?.customerController),
  );

  router.use(
    "/admin/integrations",
    createIntegrationAdminRouter(options?.integrationController),
  );

  router.use("/admin/settings", createSettingsAdminRouter(options?.settingsController));

  router.use(
    "/admin/providers",
    createProviderAdminRouter(options?.providerController),
  );

  router.use(
    "/admin/deliveries",
    createAdminDeliveryListRouter(),
    createAdminOperationalRouter(),
    createAdminDeliveryHistoryRouter(),
  );

  router.use("/admin/orchestrations", createAdminOrchestrationListRouter());

  router.use("/admin/reporting", createAdminReportingRouter());

  router.use("/admin/payments", createAdminPaymentsRouter());
  router.use("/admin/refunds", createAdminRefundsRouter());
  router.use("/admin/finance", createAdminFinanceRouter());
  router.use("/admin/provider-cost", createAdminProviderCostRouter());

  if (env.NODE_ENV !== "production") {
    router.use("/test", createTestSmsRouter());
  }

  return router;
}

export const apiV1Router = createApiV1Router();

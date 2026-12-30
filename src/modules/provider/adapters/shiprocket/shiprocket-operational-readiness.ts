import { env } from "../../../../config/env.js";
import { logger } from "../../../../config/logger.js";

/**
 * Logs when Shiprocket is enabled but no tracking ingestion path is active.
 * Does not change runtime flags.
 */
export function logShiprocketOperationalTrackingReadiness(): void {
  if (!env.SHIPROCKET_ENABLED || env.NODE_ENV === "test") {
    return;
  }

  const webhook = env.SHIPROCKET_WEBHOOK_ENABLED === true;
  const polling = false;

  if (!webhook && !polling) {
    logger.warn(
      {
        shiprocketWebhookEnabled: webhook,
        operationalPollingEnabled: polling,
      },
      "shiprocket_tracking_ingestion_disabled",
    );
  }

  if (!env.SHIPROCKET_PICKUP_LOCATION?.trim()) {
    logger.warn({ configured: false }, "shiprocket_pickup_location_not_configured");
  }
}

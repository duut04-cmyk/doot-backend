import type { TrackingPublicationStatus } from "@prisma/client";
import { env } from "../../config/env.js";
import { logger } from "../../config/logger.js";
import { getPrismaClient } from "../../config/database.js";

const CHANNEL_WEBSOCKET = "WEBSOCKET";

export type TrackingPublicationInput = {
  deliveryId: string;
  trackingPointId?: string | null;
  providerWebhookEventId?: string | null;
};

export class TrackingPublicationService {
  async publishTrackingUpdate(
    input: TrackingPublicationInput,
  ): Promise<TrackingPublicationStatus> {
    const websocketConfigured = env.TRACKING_WEBSOCKET_PUBLISH_ENABLED === true;

    let status: TrackingPublicationStatus;
    let errorMessage: string | null;

    if (!websocketConfigured) {
      status = "SKIPPED_NOT_CONFIGURED";
      errorMessage = "No backend WebSocket publisher is configured.";
    } else {
      status = "FAILED";
      errorMessage =
        "TRACKING_WEBSOCKET_PUBLISH_ENABLED is set but no publisher is implemented.";
    }

    try {
      const prisma = getPrismaClient();
      await prisma.trackingPublicationEvent.create({
        data: {
          deliveryId: input.deliveryId,
          trackingPointId: input.trackingPointId ?? null,
          providerWebhookEventId: input.providerWebhookEventId ?? null,
          channel: CHANNEL_WEBSOCKET,
          status,
          errorMessage,
        },
      });
    } catch (error) {
      logger.error(
        { deliveryId: input.deliveryId, err: error },
        "tracking_publication_event_persist_failed",
      );
    }

    logger.info(
      {
        deliveryId: input.deliveryId,
        trackingPointId: input.trackingPointId,
        channel: CHANNEL_WEBSOCKET,
        status,
      },
      "tracking_publication_recorded",
    );

    return status;
  }
}

export const trackingPublicationService = new TrackingPublicationService();

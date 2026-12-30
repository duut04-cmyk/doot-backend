import type { DeliveryStatus } from "@prisma/client";
import type { ProviderDeliveryLinkResolver } from "../../src/modules/provider/provider.delivery-link.js";
import type {
  ShiprocketTrackingWebhookDeliveryLink,
  ShiprocketTrackingWebhookLinkInput,
} from "../../src/modules/provider/provider.delivery-link.types.js";
import {
  evaluateShiprocketTrackingEligibility,
  shiprocketWebhookMatchesBookingIdentity,
} from "../../src/modules/provider/adapters/shiprocket/shiprocket-tracking-eligibility.js";
import type { InMemoryBookingRepository } from "./in-memory-booking-repository.js";
import type { InMemoryDeliveryRepository } from "./in-memory-delivery-repository.js";

export class TestShiprocketDeliveryLinkResolver implements ProviderDeliveryLinkResolver {
  constructor(
    private readonly bookingRepo: InMemoryBookingRepository,
    private readonly deliveryRepo: InMemoryDeliveryRepository,
  ) {}

  async findDeliveryIdByProviderRefs(): Promise<string | null> {
    return null;
  }

  async resolveShiprocketTrackingWebhook(
    input: ShiprocketTrackingWebhookLinkInput,
  ): Promise<ShiprocketTrackingWebhookDeliveryLink> {
    const matches: Array<{
      deliveryId: string;
      bookingId: string;
      providerId: string;
    }> = [];

    for (const booking of this.bookingRepo.bookings) {
      const delivery = await this.deliveryRepo.findById(booking.deliveryId);
      const deliveryStatus = (delivery?.status ?? "BOOKING") as DeliveryStatus;

      const eligibility = evaluateShiprocketTrackingEligibility({
        providerCode: booking.providerCode,
        bookingStatus: booking.status,
        deliveryStatus,
        providerOrderId: booking.providerOrderId,
        providerReference: booking.providerReference,
        quoteSnapshot: booking.quoteSnapshot,
      });
      if (!eligibility.eligible) {
        continue;
      }

      if (
        !shiprocketWebhookMatchesBookingIdentity({
          webhook: {
            awb: input.awb,
            srOrderId: input.srOrderId,
            orderId: input.orderId,
          },
          quoteSnapshot: booking.quoteSnapshot,
          providerOrderId: booking.providerOrderId,
        })
      ) {
        continue;
      }

      matches.push({
        deliveryId: booking.deliveryId,
        bookingId: booking.id,
        providerId: booking.providerId,
      });
    }

    const byDelivery = new Map<string, (typeof matches)[number]>();
    for (const match of matches) {
      byDelivery.set(match.deliveryId, match);
    }

    if (byDelivery.size === 0) {
      return { outcome: "not_found" };
    }
    if (byDelivery.size > 1) {
      return { outcome: "ambiguous", deliveryIds: [...byDelivery.keys()] };
    }

    const only = [...byDelivery.values()][0]!;
    return {
      outcome: "matched",
      deliveryId: only.deliveryId,
      bookingId: only.bookingId,
      providerId: only.providerId,
    };
  }
}

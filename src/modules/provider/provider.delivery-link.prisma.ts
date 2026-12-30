import type { Prisma } from "@prisma/client";
import { logger } from "../../config/logger.js";
import { getPrismaClient } from "../../config/database.js";
import { SHIPROCKET_PROVIDER_CODE } from "./adapters/shiprocket/shiprocket.constants.js";
import {
  evaluateShiprocketTrackingEligibility,
  shiprocketWebhookMatchesBookingIdentity,
} from "./adapters/shiprocket/shiprocket-tracking-eligibility.js";
import type { QuoteSnapshot } from "../booking/booking.types.js";
import { isValidShiprocketOrderId } from "./adapters/shiprocket/shiprocket-order-show.parse.js";
import type { ProviderDeliveryLinkResolver } from "./provider.delivery-link.js";
import type {
  ShiprocketTrackingWebhookDeliveryLink,
  ShiprocketTrackingWebhookLinkInput,
} from "./provider.delivery-link.types.js";

type BookingMatch = {
  deliveryId: string;
  bookingId: string;
  providerId: string;
};

const SHIPROCKET_WEBHOOK_BOOKING_STATUSES = ["BOOKED", "PENDING_COST", "HOLD"] as const;

type ShiprocketWebhookBookingRow = {
  id: string;
  deliveryId: string;
  providerId: string;
  status: (typeof SHIPROCKET_WEBHOOK_BOOKING_STATUSES)[number];
  providerOrderId: string | null;
  providerReference: string | null;
  quoteSnapshot: Prisma.JsonValue;
  delivery: { status: import("@prisma/client").DeliveryStatus };
};

function mapQuoteSnapshot(value: Prisma.JsonValue): QuoteSnapshot {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { amount: 0, currency: "INR" };
  }
  const row = value as Record<string, unknown>;
  return {
    amount: typeof row.amount === "number" ? row.amount : 0,
    currency: typeof row.currency === "string" ? row.currency : "INR",
    providerMetadata:
      row.providerMetadata && typeof row.providerMetadata === "object"
        ? (row.providerMetadata as Record<string, unknown>)
        : null,
  };
}

function rowEligibleForWebhookLink(
  row: ShiprocketWebhookBookingRow,
  input: ShiprocketTrackingWebhookLinkInput,
): boolean {
  const quoteSnapshot = mapQuoteSnapshot(row.quoteSnapshot);
  const eligibility = evaluateShiprocketTrackingEligibility({
    providerCode: SHIPROCKET_PROVIDER_CODE,
    bookingStatus: row.status,
    deliveryStatus: row.delivery.status,
    providerOrderId: row.providerOrderId,
    providerReference: row.providerReference,
    quoteSnapshot,
  });
  if (!eligibility.eligible) {
    return false;
  }
  return shiprocketWebhookMatchesBookingIdentity({
    webhook: {
      awb: input.awb,
      srOrderId: input.srOrderId,
      orderId: input.orderId,
    },
    quoteSnapshot,
    providerOrderId: row.providerOrderId,
  });
}

export class PrismaProviderDeliveryLinkResolver implements ProviderDeliveryLinkResolver {
  async findDeliveryIdByProviderRefs(input: {
    providerCode: string;
    providerOrderId?: string | null;
    providerDeliveryId?: string | null;
  }): Promise<string | null> {
    try {
      return await this.lookupLegacy(input);
    } catch (error) {
      logger.warn(
        { providerCode: input.providerCode, err: error },
        "provider_delivery_link_lookup_failed",
      );
      return null;
    }
  }

  async resolveShiprocketTrackingWebhook(
    input: ShiprocketTrackingWebhookLinkInput,
  ): Promise<ShiprocketTrackingWebhookDeliveryLink> {
    try {
      const matches = await this.collectShiprocketBookingMatches(input);
      const byDelivery = new Map<string, BookingMatch>();
      for (const match of matches) {
        byDelivery.set(match.deliveryId, match);
      }

      if (byDelivery.size === 0) {
        return { outcome: "not_found" };
      }
      if (byDelivery.size > 1) {
        return {
          outcome: "ambiguous",
          deliveryIds: [...byDelivery.keys()],
        };
      }

      const only = [...byDelivery.values()][0]!;
      return {
        outcome: "matched",
        deliveryId: only.deliveryId,
        bookingId: only.bookingId,
        providerId: only.providerId,
      };
    } catch (error) {
      logger.warn({ err: error }, "shiprocket_webhook_delivery_link_failed");
      return { outcome: "not_found" };
    }
  }

  private async collectShiprocketBookingMatches(
    input: ShiprocketTrackingWebhookLinkInput,
  ): Promise<BookingMatch[]> {
    const db = getPrismaClient();
    const providerCode = SHIPROCKET_PROVIDER_CODE;
    const matches: BookingMatch[] = [];
    const seenBookingIds = new Set<string>();

    const pushMatch = (row: ShiprocketWebhookBookingRow) => {
      if (seenBookingIds.has(row.id)) {
        return;
      }
      if (!rowEligibleForWebhookLink(row, input)) {
        return;
      }
      seenBookingIds.add(row.id);
      matches.push({
        bookingId: row.id,
        deliveryId: row.deliveryId,
        providerId: row.providerId,
      });
    };

    const bookingSelect = {
      id: true,
      deliveryId: true,
      providerId: true,
      status: true,
      providerOrderId: true,
      providerReference: true,
      quoteSnapshot: true,
      delivery: { select: { status: true } },
    } satisfies Prisma.ProviderBookingSelect;

    if (input.awb) {
      const byAwb = await db.providerBooking.findMany({
        where: {
          providerCode,
          status: { in: [...SHIPROCKET_WEBHOOK_BOOKING_STATUSES] },
          quoteSnapshot: {
            path: ["providerMetadata", "shiprocketAwbCode"],
            equals: input.awb,
          },
        },
        select: bookingSelect,
        orderBy: { createdAt: "desc" },
        take: 5,
      });
      for (const row of byAwb) {
        pushMatch(row as ShiprocketWebhookBookingRow);
      }
    }

    const orderIds = new Set<string>();
    if (input.srOrderId && isValidShiprocketOrderId(input.srOrderId)) {
      orderIds.add(input.srOrderId.trim());
    }
    if (
      input.orderId &&
      input.orderId !== input.srOrderId &&
      isValidShiprocketOrderId(input.orderId)
    ) {
      orderIds.add(input.orderId.trim());
    }

    for (const providerOrderId of orderIds) {
      const byOrder = await db.providerBooking.findMany({
        where: {
          providerCode,
          status: { in: [...SHIPROCKET_WEBHOOK_BOOKING_STATUSES] },
          providerOrderId,
        },
        select: bookingSelect,
        orderBy: { createdAt: "desc" },
        take: 5,
      });
      for (const row of byOrder) {
        pushMatch(row as ShiprocketWebhookBookingRow);
      }
    }

    return matches;
  }

  private async lookupLegacy(input: {
    providerCode: string;
    providerOrderId?: string | null;
    providerDeliveryId?: string | null;
  }): Promise<string | null> {
    const db = getPrismaClient();
    if (input.providerOrderId) {
      const byOrder = await db.providerBooking.findFirst({
        where: {
          providerCode: input.providerCode.toUpperCase(),
          providerOrderId: input.providerOrderId,
          status: "BOOKED",
        },
        orderBy: { createdAt: "desc" },
        select: { deliveryId: true },
      });
      if (byOrder) {
        return byOrder.deliveryId;
      }
    }

    if (input.providerDeliveryId) {
      const byReference = await db.providerBooking.findFirst({
        where: {
          providerCode: input.providerCode.toUpperCase(),
          OR: [
            { providerReference: input.providerDeliveryId },
            { correlationReference: input.providerDeliveryId },
          ],
          status: "BOOKED",
        },
        orderBy: { createdAt: "desc" },
        select: { deliveryId: true },
      });
      if (byReference) {
        return byReference.deliveryId;
      }
    }

    return null;
  }
}

export const prismaProviderDeliveryLinkResolver =
  new PrismaProviderDeliveryLinkResolver();

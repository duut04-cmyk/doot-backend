import type { DeliveryStatus, ProviderBookingStatus } from "@prisma/client";
import type { QuoteSnapshot } from "../../../booking/booking.types.js";
import { SHIPROCKET_PROVIDER_CODE } from "./shiprocket.constants.js";
import {
  hasShiprocketPostAwbCancelReferences,
  resolveShiprocketNumericOrderIdForCancel,
} from "./shiprocket-cancel.util.js";
import {
  isValidShiprocketAwbCode,
  isValidShiprocketOrderId,
} from "./shiprocket-order-show.parse.js";

export const SHIPROCKET_TRACKABLE_BOOKING_STATUSES: ProviderBookingStatus[] = [
  "BOOKED",
  "PENDING_COST",
  "HOLD",
];

const TERMINAL_DELIVERY_STATUSES: DeliveryStatus[] = [
  "CANCELLED",
  "FAILED",
  "DELIVERED",
];

export type ShiprocketTrackingEligibilityInput = {
  providerCode: string;
  bookingStatus: ProviderBookingStatus;
  deliveryStatus: DeliveryStatus;
  providerOrderId: string | null;
  providerReference?: string | null;
  quoteSnapshot: QuoteSnapshot;
};

export type ShiprocketTrackingEligibilityResult =
  { eligible: true; resolvedOrderId: string } | { eligible: false; reason: string };

export function evaluateShiprocketTrackingEligibility(
  input: ShiprocketTrackingEligibilityInput,
): ShiprocketTrackingEligibilityResult {
  if (input.providerCode.toUpperCase() !== SHIPROCKET_PROVIDER_CODE) {
    return { eligible: false, reason: "not_shiprocket" };
  }

  if (!SHIPROCKET_TRACKABLE_BOOKING_STATUSES.includes(input.bookingStatus)) {
    return { eligible: false, reason: "booking_status_not_trackable" };
  }

  if (TERMINAL_DELIVERY_STATUSES.includes(input.deliveryStatus)) {
    return { eligible: false, reason: "delivery_terminal" };
  }

  const resolvedOrderId = resolveShiprocketNumericOrderIdForCancel({
    providerOrderId: input.providerOrderId,
    quoteSnapshot: input.quoteSnapshot,
  });
  if (!resolvedOrderId) {
    return { eligible: false, reason: "missing_order_id" };
  }

  if (
    !hasShiprocketPostAwbCancelReferences({
      providerReference: input.providerReference,
      quoteSnapshot: input.quoteSnapshot,
    })
  ) {
    return { eligible: false, reason: "missing_post_awb_references" };
  }

  return { eligible: true, resolvedOrderId };
}

export function shiprocketWebhookMatchesBookingIdentity(input: {
  webhook: {
    awb?: string | null;
    srOrderId?: string | null;
    orderId?: string | null;
  };
  quoteSnapshot: QuoteSnapshot;
  providerOrderId: string | null;
}): boolean {
  const metadata = input.quoteSnapshot.providerMetadata ?? {};
  const storedAwb =
    typeof metadata.shiprocketAwbCode === "string" ? metadata.shiprocketAwbCode : null;

  if (input.webhook.awb) {
    if (!isValidShiprocketAwbCode(input.webhook.awb)) {
      return false;
    }
    return storedAwb === input.webhook.awb;
  }

  const orderKeys = new Set<string>();
  if (input.webhook.srOrderId && isValidShiprocketOrderId(input.webhook.srOrderId)) {
    orderKeys.add(input.webhook.srOrderId.trim());
  }
  if (
    input.webhook.orderId &&
    input.webhook.orderId !== input.webhook.srOrderId &&
    isValidShiprocketOrderId(input.webhook.orderId)
  ) {
    orderKeys.add(input.webhook.orderId.trim());
  }

  if (orderKeys.size === 0) {
    return false;
  }

  const resolvedOrderId = resolveShiprocketNumericOrderIdForCancel({
    providerOrderId: input.providerOrderId,
    quoteSnapshot: input.quoteSnapshot,
  });
  if (!resolvedOrderId) {
    return false;
  }

  return orderKeys.has(resolvedOrderId);
}

export function isShiprocketPreConfirmationObservation(input: {
  deliveryStatus: DeliveryStatus;
  bookingStatus: ProviderBookingStatus;
}): boolean {
  return (
    input.deliveryStatus === "BOOKING" ||
    input.bookingStatus === "PENDING_COST" ||
    input.bookingStatus === "HOLD"
  );
}

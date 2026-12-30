import type { IBookingRepository } from "../../../booking/booking.repository.js";
import { ShiprocketControlledFirstLiveOrchestrationError } from "./shiprocket-controlled-first-live-orchestration.errors.js";

const BLOCKING_BOOKING_STATUSES = new Set(["PENDING", "BOOKING", "BOOKED", "UNKNOWN"]);

export async function assertControlledFirstLiveBookingSafe(
  deliveryId: string,
  bookingRepo: IBookingRepository,
): Promise<void> {
  const latest = await bookingRepo.findLatestByDeliveryId(deliveryId);
  if (!latest) {
    return;
  }
  if (BLOCKING_BOOKING_STATUSES.has(latest.status)) {
    throw new ShiprocketControlledFirstLiveOrchestrationError(
      `Delivery has an existing or unresolved provider booking (status ${latest.status}).`,
      "PROVIDER_BOOKING_CONFLICT",
    );
  }
  if (latest.providerOrderId?.trim()) {
    throw new ShiprocketControlledFirstLiveOrchestrationError(
      "Delivery already has a provider order id on a booking record.",
      "PROVIDER_ORDER_EXISTS",
    );
  }
  const metadata = latest.quoteSnapshot?.providerMetadata as
    Record<string, unknown> | undefined;
  if (metadata?.shiprocketAwbCode || metadata?.shiprocketShipmentId) {
    throw new ShiprocketControlledFirstLiveOrchestrationError(
      "Delivery booking snapshot indicates an existing Shiprocket shipment or AWB.",
      "SHIPROCKET_ARTIFACT_EXISTS",
    );
  }
}

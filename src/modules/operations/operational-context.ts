import type { DeliveryStatus } from "@prisma/client";
import { AppError } from "../../core/errors/app-error.js";
import { ErrorCodes } from "../../core/errors/error-codes.js";
import {
  bookingRepository,
  type IBookingRepository,
} from "../booking/booking.repository.js";
import type { ProviderBookingDto } from "../booking/booking.types.js";
import { SHIPROCKET_PROVIDER_CODE } from "../provider/adapters/shiprocket/shiprocket.constants.js";
import { resolveShiprocketNumericOrderIdForCancel } from "../provider/adapters/shiprocket/shiprocket-cancel.util.js";
import { evaluateShiprocketTrackingEligibility } from "../provider/adapters/shiprocket/shiprocket-tracking-eligibility.js";

export async function requireBookedProviderBooking(
  deliveryId: string,
  bookingRepo: IBookingRepository = bookingRepository,
): Promise<ProviderBookingDto> {
  const booking = await bookingRepo.findLatestBookedByDeliveryId(deliveryId);
  if (!booking) {
    throw new AppError("Active provider booking not found.", {
      statusCode: 422,
      code: ErrorCodes.BOOKING_NOT_FOUND,
    });
  }
  if (!booking.providerOrderId) {
    throw new AppError("Provider booking reference is unavailable.", {
      statusCode: 422,
      code: ErrorCodes.BOOKING_UNKNOWN,
    });
  }
  return booking;
}

/**
 * Resolves a provider booking eligible for operational tracking refresh (poll/admin).
 * Shiprocket supports post-AWB PENDING_COST/HOLD while delivery remains BOOKING.
 */
export async function requireTrackableProviderBooking(
  deliveryId: string,
  deliveryStatus: DeliveryStatus,
  bookingRepo: IBookingRepository = bookingRepository,
): Promise<ProviderBookingDto> {
  const latest = await bookingRepo.findLatestByDeliveryId(deliveryId);
  if (!latest) {
    throw new AppError("Active provider booking not found.", {
      statusCode: 422,
      code: ErrorCodes.BOOKING_NOT_FOUND,
    });
  }

  if (latest.providerCode.toUpperCase() === SHIPROCKET_PROVIDER_CODE) {
    const eligibility = evaluateShiprocketTrackingEligibility({
      providerCode: latest.providerCode,
      bookingStatus: latest.status,
      deliveryStatus,
      providerOrderId: latest.providerOrderId,
      providerReference: latest.providerReference,
      quoteSnapshot: latest.quoteSnapshot,
    });
    if (!eligibility.eligible) {
      throw new AppError("Active provider booking not found.", {
        statusCode: 422,
        code: ErrorCodes.BOOKING_NOT_FOUND,
      });
    }

    const providerOrderId =
      latest.providerOrderId ??
      resolveShiprocketNumericOrderIdForCancel({
        providerOrderId: latest.providerOrderId,
        quoteSnapshot: latest.quoteSnapshot,
      });
    if (!providerOrderId) {
      throw new AppError("Provider booking reference is unavailable.", {
        statusCode: 422,
        code: ErrorCodes.BOOKING_UNKNOWN,
      });
    }

    return latest.providerOrderId ? latest : { ...latest, providerOrderId };
  }

  return requireBookedProviderBooking(deliveryId, bookingRepo);
}

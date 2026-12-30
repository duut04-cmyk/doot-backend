import type { UserRole } from "@prisma/client";
import type {
  AdminBookingDto,
  AdminConfirmResultDto,
  BookingConfirmResponsePayload,
  CustomerBookingConfirmationState,
  CustomerBookingDto,
  CustomerBookingQuoteDto,
  CustomerConfirmResultDto,
  ProviderBookingDto,
  QuoteSnapshot,
} from "./booking.types.js";

/**
 * Customer-safe pricing fields from a frozen quote snapshot. Only emitted when
 * the snapshot carries a persisted customer payable amount; partial legacy
 * fields without payable are intentionally not exposed as pricing authority.
 */
export function mapCustomerQuotePricingFields(
  snapshot: QuoteSnapshot,
): Omit<CustomerBookingQuoteDto, "amount" | "currency"> {
  if (
    typeof snapshot.customerPayableAmount !== "number" ||
    !Number.isFinite(snapshot.customerPayableAmount)
  ) {
    return {};
  }
  return {
    providerQuoteAmount: snapshot.providerQuoteAmount ?? snapshot.amount,
    platformFeePercent: snapshot.platformFeePercent,
    platformFeeAmount: snapshot.platformFeeAmount,
    gstAmount: snapshot.gstAmount,
    customerPayableAmount: snapshot.customerPayableAmount,
  };
}

export function customerConfirmationState(
  booking: ProviderBookingDto,
): CustomerBookingConfirmationState {
  if (booking.status === "BOOKED") {
    return "CONFIRMED";
  }
  if (booking.status === "HOLD") {
    return "UNDER_REVIEW";
  }
  if (booking.status === "PENDING_COST" || booking.status === "BOOKING") {
    return "CONFIRMING";
  }
  return "CONFIRMING";
}

function customerMessageFor(booking: ProviderBookingDto): string | null {
  if (booking.status === "BOOKED") {
    return null;
  }
  if (booking.status === "HOLD") {
    return "Your delivery is being reviewed";
  }
  if (booking.status === "PENDING_COST") {
    return "Confirming your delivery";
  }
  return null;
}

function readMetaString(
  metadata: Record<string, unknown> | null | undefined,
  key: string,
): string | null {
  if (!metadata) return null;
  const value = metadata[key];
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function mapCustomerBooking(booking: ProviderBookingDto): CustomerBookingDto {
  const metadata = booking.quoteSnapshot.providerMetadata ?? null;
  const customerPayable = booking.quoteSnapshot.customerPayableAmount;
  return {
    id: booking.id,
    providerCode: booking.providerCode,
    serviceCode: booking.providerServiceCode,
    status: booking.status,
    providerReference: booking.providerReference,
    quote: {
      amount:
        typeof customerPayable === "number" && Number.isFinite(customerPayable)
          ? customerPayable
          : (booking.quotedAmount ?? booking.quoteSnapshot.amount),
      currency:
        booking.quotedCurrency ??
        booking.bookedCurrency ??
        booking.quoteSnapshot.currency,
      ...mapCustomerQuotePricingFields(booking.quoteSnapshot),
    },
    bookedAt: booking.bookedAt?.toISOString() ?? null,
    confirmationState: customerConfirmationState(booking),
    customerMessage: customerMessageFor(booking),
    assignedCourierName: readMetaString(metadata, "shiprocketAssignedCourierName"),
    awbCode: readMetaString(metadata, "shiprocketAwbCode"),
  };
}

function mapAdminBooking(booking: ProviderBookingDto): AdminBookingDto {
  return {
    ...mapCustomerBooking(booking),
    attemptNumber: booking.attemptNumber,
    orchestrationRequestId: booking.orchestrationRequestId,
    orchestrationOptionId: booking.orchestrationOptionId,
    providerId: booking.providerId,
    providerServiceId: booking.providerServiceId,
    correlationReference: booking.correlationReference,
    providerOrderId: booking.providerOrderId,
    providerStatus: booking.providerStatus,
    quotedAmount: booking.quotedAmount,
    quotedCurrency: booking.quotedCurrency,
    bookedAmount: booking.bookedAmount,
    bookedCurrency: booking.bookedCurrency,
    providerQuoteId: booking.providerQuoteId,
    quoteSnapshot: booking.quoteSnapshot,
    unknownOutcome: booking.unknownOutcome,
    failureCode: booking.failureCode,
    failureMessage: booking.failureMessage,
    requestId: booking.requestId,
    failedAt: booking.failedAt?.toISOString() ?? null,
    absorptionDecision: booking.absorptionDecision,
    providerCostVariance: booking.providerCostVariance,
    absorbedAmount: booking.absorbedAmount,
    providerCostSource: booking.providerCostSource,
    providerCostVerifiedAt: booking.providerCostVerifiedAt?.toISOString() ?? null,
    statementDebitAmount: booking.statementDebitAmount,
    statementCreditAmount: booking.statementCreditAmount,
    holdReason: booking.holdReason,
    providerCostAudit: booking.providerCostAudit,
    createdAt: booking.createdAt.toISOString(),
    updatedAt: booking.updatedAt.toISOString(),
  };
}

export function mapConfirmResponse(
  role: UserRole,
  delivery: { id: string; reference: string; status: string },
  booking: ProviderBookingDto,
): BookingConfirmResponsePayload {
  const customer: CustomerConfirmResultDto = {
    delivery: {
      id: delivery.id,
      reference: delivery.reference,
      status: delivery.status,
    },
    booking: mapCustomerBooking(booking),
  };
  if (role === "ADMIN") {
    const admin: AdminConfirmResultDto = {
      delivery: customer.delivery,
      booking: mapAdminBooking(booking),
    };
    return admin;
  }
  return customer;
}

export function mapBookingGetResponse(
  role: UserRole,
  delivery: { id: string; reference: string; status: string },
  booking: ProviderBookingDto,
) {
  return {
    success: true as const,
    data: mapConfirmResponse(role, delivery, booking),
  };
}

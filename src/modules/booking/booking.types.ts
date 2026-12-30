import type {
  ProviderBookingStatus,
  ProviderCostAbsorptionDecision,
} from "@prisma/client";
import type { ProviderCostAuditEntry } from "./booking.provider-cost.js";

export type QuoteSnapshot = {
  /** Provider quote amount (excludes platform fee and GST). */
  amount: number;
  currency: string;
  providerQuoteId?: string | null;
  quotedAt?: string | null;
  providerQuoteAmount?: number;
  /** Platform fee percentage applied when the snapshot was enriched (frozen for payment). */
  platformFeePercent?: number;
  platformFeeAmount?: number;
  gstAmount?: number;
  customerPayableAmount?: number;
  /** Sanitized provider-specific fields (e.g. Shiprocket courier / AWB reconciliation). */
  providerMetadata?: Record<string, unknown> | null;
};

export type CustomerBookingConfirmationState =
  "CONFIRMED" | "CONFIRMING" | "UNDER_REVIEW";

export type ProviderBookingDto = {
  id: string;
  deliveryId: string;
  attemptNumber: number;
  orchestrationRequestId: string;
  orchestrationOptionId: string;
  providerId: string;
  providerServiceId: string | null;
  providerCode: string;
  providerServiceCode: string | null;
  status: ProviderBookingStatus;
  correlationReference: string;
  providerOrderId: string | null;
  providerReference: string | null;
  providerStatus: string | null;
  quotedAmount: number | null;
  quotedCurrency: string | null;
  bookedAmount: number | null;
  bookedCurrency: string | null;
  providerQuoteId: string | null;
  quoteSnapshot: QuoteSnapshot;
  unknownOutcome: boolean;
  failureCode: string | null;
  failureMessage: string | null;
  requestId: string | null;
  bookedAt: Date | null;
  failedAt: Date | null;
  absorptionDecision: ProviderCostAbsorptionDecision | null;
  providerCostVariance: number | null;
  absorbedAmount: number | null;
  providerCostSource: string | null;
  providerCostVerifiedAt: Date | null;
  statementDebitAmount: number | null;
  statementCreditAmount: number | null;
  holdReason: string | null;
  providerCostAudit: ProviderCostAuditEntry[] | null;
  createdAt: Date;
  updatedAt: Date;
};

export type CustomerBookingQuoteDto = {
  amount: number;
  currency: string;
  /** Provider quote amount stored in the frozen quote snapshot. */
  providerQuoteAmount?: number;
  platformFeePercent?: number;
  platformFeeAmount?: number;
  gstAmount?: number;
  customerPayableAmount?: number;
};

export type CustomerBookingDto = {
  id: string;
  providerCode: string;
  serviceCode: string | null;
  status: ProviderBookingStatus;
  providerReference: string | null;
  quote: CustomerBookingQuoteDto;
  bookedAt: string | null;
  confirmationState: CustomerBookingConfirmationState;
  customerMessage: string | null;
  assignedCourierName: string | null;
  awbCode: string | null;
};

export type CustomerConfirmResultDto = {
  delivery: {
    id: string;
    reference: string;
    status: string;
  };
  booking: CustomerBookingDto;
};

export type AdminBookingDto = CustomerBookingDto & {
  attemptNumber: number;
  orchestrationRequestId: string;
  orchestrationOptionId: string;
  providerId: string;
  providerServiceId: string | null;
  correlationReference: string;
  providerOrderId: string | null;
  providerStatus: string | null;
  quotedAmount: number | null;
  quotedCurrency: string | null;
  bookedAmount: number | null;
  bookedCurrency: string | null;
  providerQuoteId: string | null;
  quoteSnapshot: QuoteSnapshot;
  unknownOutcome: boolean;
  failureCode: string | null;
  failureMessage: string | null;
  requestId: string | null;
  failedAt: string | null;
  absorptionDecision: ProviderCostAbsorptionDecision | null;
  providerCostVariance: number | null;
  absorbedAmount: number | null;
  providerCostSource: string | null;
  providerCostVerifiedAt: string | null;
  statementDebitAmount: number | null;
  statementCreditAmount: number | null;
  holdReason: string | null;
  providerCostAudit: ProviderCostAuditEntry[] | null;
  createdAt: string;
  updatedAt: string;
};

export type AdminConfirmResultDto = {
  delivery: {
    id: string;
    reference: string;
    status: string;
  };
  booking: AdminBookingDto;
};

export type BookingConfirmResponsePayload =
  CustomerConfirmResultDto | AdminConfirmResultDto;

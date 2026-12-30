import type {
  CancellationStatus,
  DeliveryStatus,
  ProviderBookingStatus,
  TrackingPointSource,
} from "@prisma/client";
import type { CustomerBookingConfirmationState } from "./booking.types.js";
import type { ProviderCostAuditEntry } from "./booking.provider-cost.js";
import type { ProviderCostReviewCustomerRefund } from "./booking-provider-cost-admin.refund.js";
import type { CancellationEligibilityPath } from "../cancellation/cancellation.eligibility.js";

export const PROVIDER_COST_REVIEW_FILTERS = [
  "all",
  "pending_cost",
  "on_hold",
  "cancel_processing",
  "cancelled",
  "reconciled",
] as const;

export type ProviderCostReviewFilter = (typeof PROVIDER_COST_REVIEW_FILTERS)[number];

export type ProviderCostReviewTrackingSnapshot = {
  providerStatus: string | null;
  normalizedStatus: string | null;
  receivedAt: string | null;
  providerTimestamp: string | null;
  source: TrackingPointSource | null;
  preConfirmationObservation: boolean;
};

export type ProviderCostReviewCancellationSnapshot = {
  id: string;
  status: CancellationStatus;
  reasonCode: string;
  failureCode: string | null;
  failureMessage: string | null;
  cancelledAt: string | null;
  requestedAt: string;
  updatedAt: string;
};

export type ProviderCostAdminActionAvailability = {
  available: boolean;
  reason: string | null;
};

export type ProviderCostReviewQueueItem = {
  bookingId: string;
  deliveryId: string;
  deliveryReference: string;
  deliveryStatus: DeliveryStatus;
  createdAt: string;
  updatedAt: string;
  reviewAgeMinutes: number;
  customerConfirmationState: CustomerBookingConfirmationState;
  providerCode: string;
  providerName: string;
  bookingStatus: ProviderBookingStatus;
  absorptionDecision: string | null;
  holdReason: string | null;
  customerApprovedQuoteInr: number | null;
  quotedProviderCostInr: number | null;
  actualProviderFreightInr: number | null;
  varianceInr: number | null;
  absorptionCapInr: number | null;
  shiprocketOrderId: string | null;
  shipmentId: string | null;
  awbCode: string | null;
  quotedCourierName: string | null;
  assignedCourierName: string | null;
  latestTracking: ProviderCostReviewTrackingSnapshot | null;
  cancellation: ProviderCostReviewCancellationSnapshot | null;
  cancellationProcessing: boolean;
  queueBucket:
    | "pending_cost"
    | "on_hold"
    | "cancel_processing"
    | "cancelled"
    | "reconciled"
    | "other";
};

export type ProviderCostTrackingHistoryItem = {
  id: string;
  providerStatus: string | null;
  normalizedStatus: string | null;
  receivedAt: string;
  providerTimestamp: string | null;
  source: TrackingPointSource;
  preConfirmationObservation: boolean;
  trackingUrl: string | null;
};

export type ProviderCostReviewAuditHistoryItem = {
  at: string;
  source: string;
  decision: string;
  quotedProviderCost: string;
  actualProviderCost: string | null;
  variance: string | null;
  absorptionAmount: string | null;
  holdReason: string | null;
  note: string | null;
  operatorUserId: string | null;
};

export type ProviderCostReviewDetail = ProviderCostReviewQueueItem & {
  providerCostSource: string | null;
  providerCostVerifiedAt: string | null;
  absorbedAmountInr: number | null;
  providerCostAudit: ProviderCostAuditEntry[] | null;
  providerCostAuditHistory: ProviderCostReviewAuditHistoryItem[];
  customerRefund: ProviderCostReviewCustomerRefund;
  trackingHistory: ProviderCostTrackingHistoryItem[];
  cancellationPath: CancellationEligibilityPath | null;
  actions: {
    reconcileFromStatement: ProviderCostAdminActionAvailability;
    resolveHold: ProviderCostAdminActionAvailability;
    adminCancel: ProviderCostAdminActionAvailability;
  };
};

export type ProviderCostReviewQueueResponse = {
  items: ProviderCostReviewQueueItem[];
  page: number;
  limit: number;
  total: number;
  filter: ProviderCostReviewFilter;
  absorptionCapInr: number | null;
};

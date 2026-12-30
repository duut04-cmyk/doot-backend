import type {
  CancellationStatus,
  DeliveryStatus,
  Prisma,
  ProviderBookingStatus,
} from "@prisma/client";
import { getPrismaClient } from "../../config/database.js";
import { SHIPROCKET_PROVIDER_CODE } from "../provider/adapters/shiprocket/shiprocket.constants.js";
import {
  hasShiprocketPostAwbCancelReferences,
  resolveShiprocketNumericOrderIdForCancel,
} from "../provider/adapters/shiprocket/shiprocket-cancel.util.js";
import { getConfiguredShiprocketProviderCostAbsorptionMaxInr } from "../provider/adapters/shiprocket/shiprocket-provider-cost-absorption.js";
import { customerConfirmationState } from "./booking.mapper.js";
import type { ProviderBookingDto } from "./booking.types.js";
import { canCancelWithBooking } from "../cancellation/cancellation.eligibility.js";
import type {
  ProviderCostAdminActionAvailability,
  ProviderCostReviewAuditHistoryItem,
  ProviderCostReviewDetail,
  ProviderCostReviewFilter,
  ProviderCostReviewQueueItem,
} from "./booking-provider-cost-admin.types.js";
import type { ProviderCostAuditEntry } from "./booking.provider-cost.js";
import { mapBooking } from "./booking.repository.js";

const MAX_LIMIT = 50;

export function clampProviderCostReviewPagination(input: {
  page?: number;
  limit?: number;
}): { page: number; limit: number } {
  const page = Math.max(1, input.page ?? 1);
  const limit = Math.min(MAX_LIMIT, Math.max(1, input.limit ?? 20));
  return { page, limit };
}

function readMetaString(
  metadata: Record<string, unknown> | null | undefined,
  key: string,
): string | null {
  if (!metadata) return null;
  const value = metadata[key];
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function decimalToNumber(
  value: Prisma.Decimal | number | null | undefined,
): number | null {
  if (value == null) return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const asNumber = Number(value.toString());
  return Number.isFinite(asNumber) ? asNumber : null;
}

function buildBaseWhere(): Prisma.ProviderBookingWhereInput {
  return {
    providerCode: SHIPROCKET_PROVIDER_CODE,
    OR: [
      { status: { in: ["PENDING_COST", "HOLD", "BOOKING"] } },
      { absorptionDecision: { in: ["HOLD", "PENDING_CHARGE"] } },
      { delivery: { status: "CANCELLED" } },
      {
        AND: [
          { status: "BOOKED" },
          {
            absorptionDecision: {
              in: ["ABSORBED", "RECONCILED", "PENDING_CHARGE", "HOLD"],
            },
          },
        ],
      },
    ],
  };
}

function filterWhere(
  filter: ProviderCostReviewFilter,
): Prisma.ProviderBookingWhereInput {
  const base = buildBaseWhere();
  switch (filter) {
    case "pending_cost":
      return { AND: [base, { status: "PENDING_COST" }] };
    case "on_hold":
      return {
        AND: [base, { OR: [{ status: "HOLD" }, { absorptionDecision: "HOLD" }] }],
      };
    case "cancel_processing":
      return {
        AND: [
          base,
          { delivery: { cancellations: { some: { status: "PROCESSING" } } } },
        ],
      };
    case "cancelled":
      return { AND: [base, { delivery: { status: "CANCELLED" } }] };
    case "reconciled":
      return {
        AND: [
          base,
          {
            OR: [
              {
                status: "BOOKED",
                absorptionDecision: { in: ["ABSORBED", "RECONCILED"] },
              },
            ],
          },
        ],
      };
    case "all":
    default:
      return base;
  }
}

function classifyQueueBucket(input: {
  bookingStatus: ProviderBookingStatus;
  absorptionDecision: string | null;
  deliveryStatus: DeliveryStatus;
  cancellationProcessing: boolean;
}): ProviderCostReviewQueueItem["queueBucket"] {
  if (input.deliveryStatus === "CANCELLED") {
    return "cancelled";
  }
  if (input.cancellationProcessing) {
    return "cancel_processing";
  }
  if (input.bookingStatus === "PENDING_COST") {
    return "pending_cost";
  }
  if (input.bookingStatus === "HOLD" || input.absorptionDecision === "HOLD") {
    return "on_hold";
  }
  if (
    input.bookingStatus === "BOOKED" &&
    (input.absorptionDecision === "ABSORBED" ||
      input.absorptionDecision === "RECONCILED")
  ) {
    return "reconciled";
  }
  return "other";
}

export function mapProviderCostReviewRow(input: {
  booking: ProviderBookingDto;
  delivery: {
    id: string;
    reference: string;
    status: DeliveryStatus;
    createdAt: Date;
    updatedAt: Date;
  };
  latestTracking: {
    providerStatus: string | null;
    normalizedStatus: string | null;
    receivedAt: Date;
    providerTimestamp: Date | null;
    source: string;
    metadata: Record<string, unknown> | null;
  } | null;
  cancellation: {
    id: string;
    status: CancellationStatus;
    reasonCode: string;
    failureCode: string | null;
    failureMessage: string | null;
    cancelledAt: Date | null;
    requestedAt: Date;
    updatedAt: Date;
  } | null;
  cancellationProcessing: boolean;
  absorptionCapInr: number | null;
  now?: Date;
}): ProviderCostReviewQueueItem {
  const metadata = input.booking.quoteSnapshot.providerMetadata ?? null;
  const now = input.now ?? new Date();
  const reviewAgeMinutes = Math.max(
    0,
    Math.floor((now.getTime() - input.booking.updatedAt.getTime()) / 60_000),
  );

  const shipmentId =
    readMetaString(metadata, "shiprocketShipmentId") ??
    (input.booking.providerReference &&
    /^\d+$/.test(input.booking.providerReference.trim())
      ? input.booking.providerReference.trim()
      : null);

  return {
    bookingId: input.booking.id,
    deliveryId: input.delivery.id,
    deliveryReference: input.delivery.reference,
    deliveryStatus: input.delivery.status,
    createdAt: input.delivery.createdAt.toISOString(),
    updatedAt: input.booking.updatedAt.toISOString(),
    reviewAgeMinutes,
    customerConfirmationState: customerConfirmationState(input.booking),
    providerCode: input.booking.providerCode,
    providerName: "Shiprocket",
    bookingStatus: input.booking.status,
    absorptionDecision: input.booking.absorptionDecision,
    holdReason: input.booking.holdReason,
    customerApprovedQuoteInr:
      input.booking.quoteSnapshot.customerPayableAmount ??
      input.booking.quotedAmount ??
      input.booking.quoteSnapshot.amount,
    quotedProviderCostInr:
      input.booking.quotedAmount ?? input.booking.quoteSnapshot.amount,
    actualProviderFreightInr: input.booking.bookedAmount,
    varianceInr: input.booking.providerCostVariance,
    absorptionCapInr: input.absorptionCapInr,
    shiprocketOrderId: resolveShiprocketNumericOrderIdForCancel({
      providerOrderId: input.booking.providerOrderId,
      quoteSnapshot: input.booking.quoteSnapshot,
    }),
    shipmentId,
    awbCode: readMetaString(metadata, "shiprocketAwbCode"),
    quotedCourierName: readMetaString(metadata, "shiprocketCourierName"),
    assignedCourierName: readMetaString(metadata, "shiprocketAssignedCourierName"),
    latestTracking: input.latestTracking
      ? {
          providerStatus: input.latestTracking.providerStatus,
          normalizedStatus: input.latestTracking.normalizedStatus,
          receivedAt: input.latestTracking.receivedAt.toISOString(),
          providerTimestamp:
            input.latestTracking.providerTimestamp?.toISOString() ?? null,
          source: input.latestTracking.source as "PROVIDER_POLL" | "PROVIDER_WEBHOOK",
          preConfirmationObservation:
            input.latestTracking.metadata?.preConfirmationObservation === true,
        }
      : null,
    cancellation: input.cancellation
      ? {
          id: input.cancellation.id,
          status: input.cancellation.status,
          reasonCode: input.cancellation.reasonCode,
          failureCode: input.cancellation.failureCode,
          failureMessage: input.cancellation.failureMessage,
          cancelledAt: input.cancellation.cancelledAt?.toISOString() ?? null,
          requestedAt: input.cancellation.requestedAt.toISOString(),
          updatedAt: input.cancellation.updatedAt.toISOString(),
        }
      : null,
    cancellationProcessing: input.cancellationProcessing,
    queueBucket: classifyQueueBucket({
      bookingStatus: input.booking.status,
      absorptionDecision: input.booking.absorptionDecision,
      deliveryStatus: input.delivery.status,
      cancellationProcessing: input.cancellationProcessing,
    }),
  };
}

export async function listProviderCostReviewFromDb(input: {
  filter: ProviderCostReviewFilter;
  page: number;
  limit: number;
}): Promise<{
  items: ProviderBookingDto[];
  deliveryById: Map<
    string,
    {
      id: string;
      reference: string;
      status: DeliveryStatus;
      createdAt: Date;
      updatedAt: Date;
    }
  >;
  total: number;
}> {
  const db = getPrismaClient();
  const where = filterWhere(input.filter);
  const skip = (input.page - 1) * input.limit;

  const [total, rows] = await Promise.all([
    db.providerBooking.count({ where }),
    db.providerBooking.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      skip,
      take: input.limit,
      include: {
        delivery: {
          select: {
            id: true,
            reference: true,
            status: true,
            createdAt: true,
            updatedAt: true,
          },
        },
      },
    }),
  ]);

  const deliveryById = new Map<
    string,
    {
      id: string;
      reference: string;
      status: DeliveryStatus;
      createdAt: Date;
      updatedAt: Date;
    }
  >();

  const items: ProviderBookingDto[] = [];
  for (const row of rows) {
    deliveryById.set(row.delivery.id, row.delivery);
    items.push(mapBooking(row));
  }

  return { items, deliveryById, total };
}

export function getReviewAbsorptionCapInr(): number | null {
  const configured = getConfiguredShiprocketProviderCostAbsorptionMaxInr();
  return configured ? decimalToNumber(configured) : null;
}

export function mapProviderCostAuditHistory(
  audit: ProviderCostAuditEntry[] | null | undefined,
): ProviderCostReviewAuditHistoryItem[] {
  if (!audit?.length) {
    return [];
  }
  return [...audit]
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
    .map((entry) => ({
      at: entry.at,
      source: String(entry.source),
      decision: String(entry.decision),
      quotedProviderCost: entry.quotedProviderCost,
      actualProviderCost: entry.actualProviderCost,
      variance: entry.variance,
      absorptionAmount: entry.absorptionAmount,
      holdReason: entry.holdReason,
      note: entry.note ?? null,
      operatorUserId: entry.operatorUserId ?? null,
    }));
}

export function hasPostAwbIdentity(booking: ProviderBookingDto): boolean {
  return hasShiprocketPostAwbCancelReferences({
    providerReference: booking.providerReference,
    quoteSnapshot: booking.quoteSnapshot,
  });
}

export function buildProviderCostAdminActions(input: {
  booking: ProviderBookingDto;
  deliveryStatus: DeliveryStatus;
  cancellationProcessing: boolean;
}): ProviderCostReviewDetail["actions"] {
  const postAwb = hasPostAwbIdentity(input.booking);
  const orderId = resolveShiprocketNumericOrderIdForCancel({
    providerOrderId: input.booking.providerOrderId,
    quoteSnapshot: input.booking.quoteSnapshot,
  });
  const terminal =
    input.deliveryStatus === "CANCELLED" ||
    input.deliveryStatus === "FAILED" ||
    input.deliveryStatus === "DELIVERED";

  let reconcile: ProviderCostAdminActionAvailability = {
    available: true,
    reason: null,
  };
  if (terminal) {
    reconcile = { available: false, reason: "Delivery is in a terminal state." };
  } else if (input.cancellationProcessing) {
    reconcile = {
      available: false,
      reason: "Cancellation is in progress.",
    };
  } else if (input.deliveryStatus === "CANCELLED") {
    reconcile = { available: false, reason: "Delivery is cancelled." };
  } else if (!postAwb || !orderId) {
    reconcile = {
      available: false,
      reason: "Shiprocket order id and post-AWB references are required.",
    };
  } else if (
    input.booking.status !== "PENDING_COST" &&
    input.booking.absorptionDecision !== "PENDING_CHARGE"
  ) {
    reconcile = {
      available: false,
      reason: "Reconciliation is only for pending provider cost review.",
    };
  }

  let resolveHold: ProviderCostAdminActionAvailability = {
    available: false,
    reason: "Booking is not on provider-cost hold.",
  };
  if (
    (input.booking.status === "HOLD" || input.booking.absorptionDecision === "HOLD") &&
    !terminal &&
    !input.cancellationProcessing
  ) {
    resolveHold = { available: true, reason: null };
  } else if (input.cancellationProcessing) {
    resolveHold = {
      available: false,
      reason: "Cancellation is in progress.",
    };
  }

  let adminCancel: ProviderCostAdminActionAvailability = {
    available: false,
    reason: "Admin post-AWB cancel is not eligible for this booking.",
  };
  const cancelEligibility = canCancelWithBooking({
    deliveryStatus: input.deliveryStatus,
    bookingStatus: input.booking.status,
    role: "ADMIN",
    providerCode: input.booking.providerCode,
    hasResolvableShiprocketOrderId: Boolean(orderId),
    hasPostAwbReference: postAwb,
  });
  if (cancelEligibility.allowed && !input.cancellationProcessing) {
    adminCancel = { available: true, reason: null };
  } else if (input.cancellationProcessing) {
    adminCancel = {
      available: false,
      reason: "Cancellation is already processing.",
    };
  }

  return {
    reconcileFromStatement: reconcile,
    resolveHold,
    adminCancel,
  };
}

import type {
  Prisma,
  ProviderBookingStatus,
  ProviderCostAbsorptionDecision,
} from "@prisma/client";
import { Prisma as PrismaNamespace } from "@prisma/client";
import { getPrismaClient } from "../../config/database.js";
import type { ProviderCostAuditEntry } from "./booking.provider-cost.js";
import type {
  BookingConfirmResponsePayload,
  ProviderBookingDto,
  QuoteSnapshot,
} from "./booking.types.js";

export type BookingDbClient =
  Prisma.TransactionClient | ReturnType<typeof getPrismaClient>;

function toDecimal(value: number | null): PrismaNamespace.Decimal | null {
  if (value == null) return null;
  return new PrismaNamespace.Decimal(value);
}

function fromDecimal(value: PrismaNamespace.Decimal | null): number | null {
  return value == null ? null : Number(value.toString());
}

function mapAudit(value: unknown): ProviderCostAuditEntry[] | null {
  if (!Array.isArray(value)) {
    return null;
  }
  return value as ProviderCostAuditEntry[];
}

export function mapBooking(row: {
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
  quotedAmount: PrismaNamespace.Decimal | null;
  quotedCurrency: string | null;
  bookedAmount: PrismaNamespace.Decimal | null;
  bookedCurrency: string | null;
  providerQuoteId: string | null;
  quoteSnapshot: unknown;
  unknownOutcome: boolean;
  failureCode: string | null;
  failureMessage: string | null;
  requestId: string | null;
  bookedAt: Date | null;
  failedAt: Date | null;
  absorptionDecision?: ProviderCostAbsorptionDecision | null;
  providerCostVariance?: PrismaNamespace.Decimal | null;
  absorbedAmount?: PrismaNamespace.Decimal | null;
  providerCostSource?: string | null;
  providerCostVerifiedAt?: Date | null;
  statementDebitAmount?: PrismaNamespace.Decimal | null;
  statementCreditAmount?: PrismaNamespace.Decimal | null;
  holdReason?: string | null;
  providerCostAudit?: unknown;
  createdAt: Date;
  updatedAt: Date;
}): ProviderBookingDto {
  return {
    id: row.id,
    deliveryId: row.deliveryId,
    attemptNumber: row.attemptNumber,
    orchestrationRequestId: row.orchestrationRequestId,
    orchestrationOptionId: row.orchestrationOptionId,
    providerId: row.providerId,
    providerServiceId: row.providerServiceId,
    providerCode: row.providerCode,
    providerServiceCode: row.providerServiceCode,
    status: row.status,
    correlationReference: row.correlationReference,
    providerOrderId: row.providerOrderId,
    providerReference: row.providerReference,
    providerStatus: row.providerStatus,
    quotedAmount: fromDecimal(row.quotedAmount),
    quotedCurrency: row.quotedCurrency,
    bookedAmount: fromDecimal(row.bookedAmount),
    bookedCurrency: row.bookedCurrency,
    providerQuoteId: row.providerQuoteId,
    quoteSnapshot: row.quoteSnapshot as QuoteSnapshot,
    unknownOutcome: row.unknownOutcome,
    failureCode: row.failureCode,
    failureMessage: row.failureMessage,
    requestId: row.requestId,
    bookedAt: row.bookedAt,
    failedAt: row.failedAt,
    absorptionDecision: row.absorptionDecision ?? null,
    providerCostVariance: fromDecimal(row.providerCostVariance ?? null),
    absorbedAmount: fromDecimal(row.absorbedAmount ?? null),
    providerCostSource: row.providerCostSource ?? null,
    providerCostVerifiedAt: row.providerCostVerifiedAt ?? null,
    statementDebitAmount: fromDecimal(row.statementDebitAmount ?? null),
    statementCreditAmount: fromDecimal(row.statementCreditAmount ?? null),
    holdReason: row.holdReason ?? null,
    providerCostAudit: mapAudit(row.providerCostAudit),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export type BookingConfirmIdempotencyRecord = {
  customerId: string;
  key: string;
  requestHash: string;
  deliveryId: string;
  responsePayload: BookingConfirmResponsePayload;
};

export type FinalizeBookingInput = {
  bookingId: string;
  status: ProviderBookingStatus;
  providerOrderId?: string | null;
  providerReference?: string | null;
  providerStatus?: string | null;
  bookedAmount?: number | null;
  bookedCurrency?: string | null;
  quotedAmount?: number | null;
  quotedCurrency?: string | null;
  providerQuoteId?: string | null;
  quoteSnapshot?: QuoteSnapshot;
  unknownOutcome?: boolean;
  failureCode?: string | null;
  failureMessage?: string | null;
  bookedAt?: Date | null;
  failedAt?: Date | null;
  absorptionDecision?: ProviderCostAbsorptionDecision | null;
  providerCostVariance?: number | null;
  absorbedAmount?: number | null;
  providerCostSource?: string | null;
  providerCostVerifiedAt?: Date | null;
  statementDebitAmount?: number | null;
  statementCreditAmount?: number | null;
  holdReason?: string | null;
  providerCostAudit?: ProviderCostAuditEntry[] | null;
};

export interface IBookingRepository {
  withTransaction<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T>;
  getNextAttemptNumber(deliveryId: string): Promise<number>;
  findActiveByDeliveryId(deliveryId: string): Promise<ProviderBookingDto | null>;
  findLatestBookedByDeliveryId(deliveryId: string): Promise<ProviderBookingDto | null>;
  findLatestByDeliveryId(deliveryId: string): Promise<ProviderBookingDto | null>;
  findById(bookingId: string): Promise<ProviderBookingDto | null>;
  findByOrchestrationRequestId(
    orchestrationRequestId: string,
  ): Promise<ProviderBookingDto | null>;
  listByAbsorptionDecision(
    decision: ProviderCostAbsorptionDecision,
    limit?: number,
  ): Promise<ProviderBookingDto[]>;
  createBookingAttempt(
    input: {
      deliveryId: string;
      attemptNumber: number;
      orchestrationRequestId: string;
      orchestrationOptionId: string;
      providerId: string;
      providerServiceId: string | null;
      providerCode: string;
      providerServiceCode: string | null;
      correlationReference: string;
      quotedAmount: number | null;
      quotedCurrency: string | null;
      providerQuoteId: string | null;
      quoteSnapshot: QuoteSnapshot;
      requestId: string;
    },
    client?: BookingDbClient,
  ): Promise<ProviderBookingDto>;
  finalizeBooking(
    input: FinalizeBookingInput,
    client?: BookingDbClient,
  ): Promise<ProviderBookingDto>;
  findConfirmIdempotency(
    customerId: string,
    key: string,
  ): Promise<BookingConfirmIdempotencyRecord | null>;
  saveConfirmIdempotency(
    input: {
      customerId: string;
      key: string;
      requestHash: string;
      deliveryId: string;
      responsePayload: BookingConfirmResponsePayload;
    },
    client?: BookingDbClient,
  ): Promise<void>;
}

const ACTIVE_BOOKING_STATUSES: ProviderBookingStatus[] = [
  "PENDING",
  "BOOKING",
  "PENDING_COST",
  "HOLD",
];

export class PrismaBookingRepository implements IBookingRepository {
  private db(client?: BookingDbClient) {
    return client ?? getPrismaClient();
  }

  withTransaction<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return getPrismaClient().$transaction(fn);
  }

  async getNextAttemptNumber(deliveryId: string): Promise<number> {
    const latest = await getPrismaClient().providerBooking.findFirst({
      where: { deliveryId },
      orderBy: { attemptNumber: "desc" },
      select: { attemptNumber: true },
    });
    return (latest?.attemptNumber ?? 0) + 1;
  }

  async findActiveByDeliveryId(deliveryId: string): Promise<ProviderBookingDto | null> {
    const row = await getPrismaClient().providerBooking.findFirst({
      where: {
        deliveryId,
        status: { in: ACTIVE_BOOKING_STATUSES },
      },
      orderBy: { attemptNumber: "desc" },
    });
    return row ? mapBooking(row) : null;
  }

  async findLatestBookedByDeliveryId(
    deliveryId: string,
  ): Promise<ProviderBookingDto | null> {
    const row = await getPrismaClient().providerBooking.findFirst({
      where: { deliveryId, status: "BOOKED" },
      orderBy: { attemptNumber: "desc" },
    });
    return row ? mapBooking(row) : null;
  }

  async findLatestByDeliveryId(deliveryId: string): Promise<ProviderBookingDto | null> {
    const row = await getPrismaClient().providerBooking.findFirst({
      where: { deliveryId },
      orderBy: { attemptNumber: "desc" },
    });
    return row ? mapBooking(row) : null;
  }

  async findById(bookingId: string): Promise<ProviderBookingDto | null> {
    const row = await getPrismaClient().providerBooking.findUnique({
      where: { id: bookingId },
    });
    return row ? mapBooking(row) : null;
  }

  async findByOrchestrationRequestId(
    orchestrationRequestId: string,
  ): Promise<ProviderBookingDto | null> {
    const row = await getPrismaClient().providerBooking.findFirst({
      where: { orchestrationRequestId },
      orderBy: { createdAt: "desc" },
    });
    return row ? mapBooking(row) : null;
  }

  async listByAbsorptionDecision(
    decision: ProviderCostAbsorptionDecision,
    limit = 50,
  ): Promise<ProviderBookingDto[]> {
    const rows = await getPrismaClient().providerBooking.findMany({
      where: { absorptionDecision: decision },
      orderBy: { updatedAt: "desc" },
      take: limit,
    });
    return rows.map(mapBooking);
  }

  async createBookingAttempt(
    input: {
      deliveryId: string;
      attemptNumber: number;
      orchestrationRequestId: string;
      orchestrationOptionId: string;
      providerId: string;
      providerServiceId: string | null;
      providerCode: string;
      providerServiceCode: string | null;
      correlationReference: string;
      quotedAmount: number | null;
      quotedCurrency: string | null;
      providerQuoteId: string | null;
      quoteSnapshot: QuoteSnapshot;
      requestId: string;
    },
    client?: BookingDbClient,
  ): Promise<ProviderBookingDto> {
    const row = await this.db(client).providerBooking.create({
      data: {
        deliveryId: input.deliveryId,
        attemptNumber: input.attemptNumber,
        orchestrationRequestId: input.orchestrationRequestId,
        orchestrationOptionId: input.orchestrationOptionId,
        providerId: input.providerId,
        providerServiceId: input.providerServiceId,
        providerCode: input.providerCode,
        providerServiceCode: input.providerServiceCode,
        status: "BOOKING",
        correlationReference: input.correlationReference,
        quotedAmount: toDecimal(input.quotedAmount),
        quotedCurrency: input.quotedCurrency,
        providerQuoteId: input.providerQuoteId,
        quoteSnapshot: input.quoteSnapshot as unknown as Prisma.InputJsonValue,
        requestId: input.requestId,
      },
    });
    return mapBooking(row);
  }

  async finalizeBooking(
    input: FinalizeBookingInput,
    client?: BookingDbClient,
  ): Promise<ProviderBookingDto> {
    const row = await this.db(client).providerBooking.update({
      where: { id: input.bookingId },
      data: {
        status: input.status,
        providerOrderId: input.providerOrderId,
        providerReference: input.providerReference,
        providerStatus: input.providerStatus,
        bookedAmount: toDecimal(input.bookedAmount ?? null),
        bookedCurrency: input.bookedCurrency,
        quotedAmount:
          input.quotedAmount !== undefined ? toDecimal(input.quotedAmount) : undefined,
        quotedCurrency: input.quotedCurrency,
        providerQuoteId: input.providerQuoteId,
        quoteSnapshot: input.quoteSnapshot
          ? (input.quoteSnapshot as unknown as Prisma.InputJsonValue)
          : undefined,
        unknownOutcome: input.unknownOutcome,
        failureCode: input.failureCode,
        failureMessage: input.failureMessage,
        bookedAt: input.bookedAt,
        failedAt: input.failedAt,
        absorptionDecision: input.absorptionDecision,
        providerCostVariance:
          input.providerCostVariance !== undefined
            ? toDecimal(input.providerCostVariance)
            : undefined,
        absorbedAmount:
          input.absorbedAmount !== undefined
            ? toDecimal(input.absorbedAmount)
            : undefined,
        providerCostSource: input.providerCostSource,
        providerCostVerifiedAt: input.providerCostVerifiedAt,
        statementDebitAmount:
          input.statementDebitAmount !== undefined
            ? toDecimal(input.statementDebitAmount)
            : undefined,
        statementCreditAmount:
          input.statementCreditAmount !== undefined
            ? toDecimal(input.statementCreditAmount)
            : undefined,
        holdReason: input.holdReason,
        providerCostAudit: input.providerCostAudit
          ? (input.providerCostAudit as unknown as Prisma.InputJsonValue)
          : undefined,
      },
    });
    return mapBooking(row);
  }

  async findConfirmIdempotency(
    customerId: string,
    key: string,
  ): Promise<BookingConfirmIdempotencyRecord | null> {
    const row = await getPrismaClient().bookingConfirmIdempotencyKey.findUnique({
      where: { customerId_key: { customerId, key } },
    });
    if (!row) return null;
    return {
      customerId: row.customerId,
      key: row.key,
      requestHash: row.requestHash,
      deliveryId: row.deliveryId,
      responsePayload: row.responsePayload as BookingConfirmResponsePayload,
    };
  }

  async saveConfirmIdempotency(
    input: {
      customerId: string;
      key: string;
      requestHash: string;
      deliveryId: string;
      responsePayload: BookingConfirmResponsePayload;
    },
    client?: BookingDbClient,
  ): Promise<void> {
    await this.db(client).bookingConfirmIdempotencyKey.create({
      data: {
        customerId: input.customerId,
        key: input.key,
        requestHash: input.requestHash,
        deliveryId: input.deliveryId,
        responsePayload: input.responsePayload as unknown as Prisma.InputJsonValue,
      },
    });
  }
}

export const bookingRepository = new PrismaBookingRepository();

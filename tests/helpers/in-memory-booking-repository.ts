import { randomUUID } from "node:crypto";
import { Prisma, type ProviderCostAbsorptionDecision } from "@prisma/client";
import type {
  BookingConfirmResponsePayload,
  ProviderBookingDto,
  QuoteSnapshot,
} from "../../src/modules/booking/booking.types.js";
import type {
  BookingConfirmIdempotencyRecord,
  FinalizeBookingInput,
  IBookingRepository,
} from "../../src/modules/booking/booking.repository.js";

export class InMemoryBookingRepository implements IBookingRepository {
  bookings: ProviderBookingDto[] = [];
  idempotency: BookingConfirmIdempotencyRecord[] = [];

  async withTransaction<T>(
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    const snapBookings = structuredClone(this.bookings);
    const snapIdempotency = structuredClone(this.idempotency);
    try {
      return await fn({} as Prisma.TransactionClient);
    } catch (error) {
      this.bookings = snapBookings;
      this.idempotency = snapIdempotency;
      throw error;
    }
  }

  async getNextAttemptNumber(deliveryId: string): Promise<number> {
    const latest = this.bookings
      .filter((booking) => booking.deliveryId === deliveryId)
      .sort((a, b) => b.attemptNumber - a.attemptNumber)[0];
    return (latest?.attemptNumber ?? 0) + 1;
  }

  async findActiveByDeliveryId(deliveryId: string): Promise<ProviderBookingDto | null> {
    return (
      this.bookings.find(
        (booking) =>
          booking.deliveryId === deliveryId &&
          (booking.status === "PENDING" ||
            booking.status === "BOOKING" ||
            booking.status === "PENDING_COST" ||
            booking.status === "HOLD"),
      ) ?? null
    );
  }

  async listByAbsorptionDecision(
    decision: ProviderCostAbsorptionDecision,
    limit = 50,
  ): Promise<ProviderBookingDto[]> {
    return this.bookings
      .filter((booking) => booking.absorptionDecision === decision)
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
      .slice(0, limit);
  }

  async findLatestBookedByDeliveryId(
    deliveryId: string,
  ): Promise<ProviderBookingDto | null> {
    return (
      this.bookings
        .filter(
          (booking) => booking.deliveryId === deliveryId && booking.status === "BOOKED",
        )
        .sort((a, b) => b.attemptNumber - a.attemptNumber)[0] ?? null
    );
  }

  async findLatestByDeliveryId(deliveryId: string): Promise<ProviderBookingDto | null> {
    return (
      this.bookings
        .filter((booking) => booking.deliveryId === deliveryId)
        .sort((a, b) => b.attemptNumber - a.attemptNumber)[0] ?? null
    );
  }

  async findById(bookingId: string): Promise<ProviderBookingDto | null> {
    return this.bookings.find((booking) => booking.id === bookingId) ?? null;
  }

  async findByOrchestrationRequestId(
    orchestrationRequestId: string,
  ): Promise<ProviderBookingDto | null> {
    return (
      this.bookings.find(
        (booking) => booking.orchestrationRequestId === orchestrationRequestId,
      ) ?? null
    );
  }

  async createBookingAttempt(input: {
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
  }): Promise<ProviderBookingDto> {
    const active = await this.findActiveByDeliveryId(input.deliveryId);
    if (active) {
      throw new Error("Active booking already exists for delivery.");
    }

    const now = new Date();
    const booking: ProviderBookingDto = {
      id: randomUUID(),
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
      providerOrderId: null,
      providerReference: null,
      providerStatus: null,
      quotedAmount: input.quotedAmount,
      quotedCurrency: input.quotedCurrency,
      bookedAmount: null,
      bookedCurrency: null,
      providerQuoteId: input.providerQuoteId,
      quoteSnapshot: input.quoteSnapshot,
      unknownOutcome: false,
      failureCode: null,
      failureMessage: null,
      requestId: input.requestId,
      bookedAt: null,
      failedAt: null,
      absorptionDecision: null,
      providerCostVariance: null,
      absorbedAmount: null,
      providerCostSource: null,
      providerCostVerifiedAt: null,
      statementDebitAmount: null,
      statementCreditAmount: null,
      holdReason: null,
      providerCostAudit: null,
      createdAt: now,
      updatedAt: now,
    };
    this.bookings.push(booking);
    return booking;
  }

  async finalizeBooking(input: FinalizeBookingInput): Promise<ProviderBookingDto> {
    const booking = this.bookings.find((item) => item.id === input.bookingId);
    if (!booking) {
      throw new Error("Booking not found.");
    }
    booking.status = input.status;
    booking.providerOrderId = input.providerOrderId ?? null;
    booking.providerReference = input.providerReference ?? null;
    booking.providerStatus = input.providerStatus ?? null;
    booking.bookedAmount = input.bookedAmount ?? null;
    booking.bookedCurrency = input.bookedCurrency ?? null;
    if (input.quotedAmount !== undefined) booking.quotedAmount = input.quotedAmount;
    if (input.quotedCurrency !== undefined) {
      booking.quotedCurrency = input.quotedCurrency;
    }
    if (input.providerQuoteId !== undefined) {
      booking.providerQuoteId = input.providerQuoteId;
    }
    if (input.quoteSnapshot) booking.quoteSnapshot = input.quoteSnapshot;
    booking.unknownOutcome = input.unknownOutcome ?? false;
    booking.failureCode = input.failureCode ?? null;
    booking.failureMessage = input.failureMessage ?? null;
    booking.bookedAt = input.bookedAt ?? null;
    booking.failedAt = input.failedAt ?? null;
    if (input.absorptionDecision !== undefined) {
      booking.absorptionDecision = input.absorptionDecision;
    }
    if (input.providerCostVariance !== undefined) {
      booking.providerCostVariance = input.providerCostVariance;
    }
    if (input.absorbedAmount !== undefined) {
      booking.absorbedAmount = input.absorbedAmount;
    }
    if (input.providerCostSource !== undefined) {
      booking.providerCostSource = input.providerCostSource;
    }
    if (input.providerCostVerifiedAt !== undefined) {
      booking.providerCostVerifiedAt = input.providerCostVerifiedAt;
    }
    if (input.statementDebitAmount !== undefined) {
      booking.statementDebitAmount = input.statementDebitAmount;
    }
    if (input.statementCreditAmount !== undefined) {
      booking.statementCreditAmount = input.statementCreditAmount;
    }
    if (input.holdReason !== undefined) {
      booking.holdReason = input.holdReason;
    }
    if (input.providerCostAudit !== undefined) {
      booking.providerCostAudit = input.providerCostAudit;
    }
    booking.updatedAt = new Date();
    return booking;
  }

  async findConfirmIdempotency(
    customerId: string,
    key: string,
  ): Promise<BookingConfirmIdempotencyRecord | null> {
    return (
      this.idempotency.find(
        (item) => item.customerId === customerId && item.key === key,
      ) ?? null
    );
  }

  async saveConfirmIdempotency(input: {
    customerId: string;
    key: string;
    requestHash: string;
    deliveryId: string;
    responsePayload: BookingConfirmResponsePayload;
  }): Promise<void> {
    const existing = await this.findConfirmIdempotency(input.customerId, input.key);
    if (existing) {
      throw new Prisma.PrismaClientKnownRequestError(
        "Unique constraint failed on the fields: (`customerId`,`key`)",
        {
          code: "P2002",
          clientVersion: "test",
          meta: { target: ["customerId", "key"] },
        },
      );
    }
    this.idempotency.push(input);
  }
}

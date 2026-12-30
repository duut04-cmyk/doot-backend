/**
 * Optional PostgreSQL integration for provider-cost review queue filters.
 * Requires TEST_DATABASE_URL validated to disposable local `doot_pg_concurrency_test`.
 */
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { tryPostgresConcurrencyTestDatabaseUrl } from "./helpers/postgres-concurrency-test-database.js";

const rawTestDatabaseUrl = process.env.TEST_DATABASE_URL;
const validatedTestDatabaseUrl =
  tryPostgresConcurrencyTestDatabaseUrl(rawTestDatabaseUrl);
const describeIntegration = validatedTestDatabaseUrl ? describe : describe.skip;

type SeedIds = {
  customerId: string;
  pendingCost: { deliveryId: string; bookingId: string };
  onHold: { deliveryId: string; bookingId: string };
  cancelProcessing: { deliveryId: string; bookingId: string };
  cancelled: { deliveryId: string; bookingId: string };
  reconciled: { deliveryId: string; bookingId: string };
  ineligibleFailed: { deliveryId: string; bookingId: string };
  otherProvider: { deliveryId: string; bookingId: string };
};

function quoteSnapshot(awb?: string) {
  return {
    amount: 100,
    currency: "INR",
    customerPayableAmount: 150,
    providerMetadata: awb ? { shiprocketAwbCode: awb } : {},
  };
}

async function createDeliveryBooking(
  prisma: PrismaClient,
  input: {
    customerId: string;
    referencePrefix: string;
    deliveryStatus: "BOOKING" | "CANCELLED" | "BOOKED";
    bookingStatus: "PENDING_COST" | "HOLD" | "BOOKING" | "BOOKED" | "FAILED";
    providerCode: string;
    absorptionDecision?: "PENDING_CHARGE" | "HOLD" | "ABSORBED" | "RECONCILED" | null;
    withProcessingCancellation?: boolean;
    awb?: string;
    updatedAt?: Date;
  },
): Promise<{ deliveryId: string; bookingId: string }> {
  const deliveryId = randomUUID();
  const bookingId = randomUUID();
  const providerId = randomUUID();
  const now = input.updatedAt ?? new Date();

  await prisma.delivery.create({
    data: {
      id: deliveryId,
      reference: `PC-${input.referencePrefix}-${deliveryId.slice(0, 6)}`,
      customerId: input.customerId,
      status: input.deliveryStatus,
      updatedAt: now,
    },
  });

  await prisma.providerBooking.create({
    data: {
      id: bookingId,
      deliveryId,
      attemptNumber: 1,
      orchestrationRequestId: randomUUID(),
      orchestrationOptionId: randomUUID(),
      providerId,
      providerCode: input.providerCode,
      status: input.bookingStatus,
      correlationReference: `corr-${input.referencePrefix}-${bookingId.slice(0, 8)}`,
      providerOrderId: `9${bookingId.replace(/-/g, "").slice(0, 7)}`,
      quoteSnapshot: quoteSnapshot(input.awb),
      absorptionDecision: input.absorptionDecision ?? null,
      updatedAt: now,
    },
  });

  if (input.withProcessingCancellation) {
    await prisma.deliveryCancellation.create({
      data: {
        id: randomUUID(),
        deliveryId,
        providerBookingId: bookingId,
        reasonCode: "ADMIN_CANCEL",
        status: "PROCESSING",
        correlationReference: `cancel-${bookingId.slice(0, 8)}`,
      },
    });
  }

  return { deliveryId, bookingId };
}

describeIntegration("provider cost review queue (Prisma)", () => {
  let prisma: PrismaClient;
  let ids: SeedIds;
  let listProviderCostReviewFromDb: typeof import("../src/modules/booking/booking-provider-cost-admin.review.js").listProviderCostReviewFromDb;
  let mapProviderCostReviewRow: typeof import("../src/modules/booking/booking-provider-cost-admin.review.js").mapProviderCostReviewRow;
  let clampProviderCostReviewPagination: typeof import("../src/modules/booking/booking-provider-cost-admin.review.js").clampProviderCostReviewPagination;

  beforeAll(async () => {
    const url = validatedTestDatabaseUrl!;
    process.env.DATABASE_URL = url;
    process.env.DIRECT_URL = url;

    const reviewMod =
      await import("../src/modules/booking/booking-provider-cost-admin.review.js");
    listProviderCostReviewFromDb = reviewMod.listProviderCostReviewFromDb;
    mapProviderCostReviewRow = reviewMod.mapProviderCostReviewRow;
    clampProviderCostReviewPagination = reviewMod.clampProviderCostReviewPagination;

    prisma = new PrismaClient({ datasources: { db: { url } } });

    const customerId = randomUUID();
    await prisma.user.create({
      data: {
        id: customerId,
        name: "Provider Cost Queue Test",
        email: `pc-queue-${customerId}@example.test`,
      },
    });

    const pendingCost = await createDeliveryBooking(prisma, {
      customerId,
      referencePrefix: "pend",
      deliveryStatus: "BOOKING",
      bookingStatus: "PENDING_COST",
      providerCode: "SHIPROCKET",
      absorptionDecision: "PENDING_CHARGE",
      awb: "SR111111111IN",
    });

    const onHold = await createDeliveryBooking(prisma, {
      customerId,
      referencePrefix: "hold",
      deliveryStatus: "BOOKING",
      bookingStatus: "HOLD",
      providerCode: "SHIPROCKET",
      absorptionDecision: "HOLD",
      awb: "SR222222222IN",
    });

    const cancelProcessing = await createDeliveryBooking(prisma, {
      customerId,
      referencePrefix: "cproc",
      deliveryStatus: "BOOKING",
      bookingStatus: "HOLD",
      providerCode: "SHIPROCKET",
      absorptionDecision: "HOLD",
      withProcessingCancellation: true,
      awb: "SR333333333IN",
    });

    const cancelled = await createDeliveryBooking(prisma, {
      customerId,
      referencePrefix: "canc",
      deliveryStatus: "CANCELLED",
      bookingStatus: "BOOKED",
      providerCode: "SHIPROCKET",
      absorptionDecision: "ABSORBED",
    });

    const reconciled = await createDeliveryBooking(prisma, {
      customerId,
      referencePrefix: "recon",
      deliveryStatus: "BOOKED",
      bookingStatus: "BOOKED",
      providerCode: "SHIPROCKET",
      absorptionDecision: "RECONCILED",
      awb: "SR444444444IN",
    });

    const ineligibleFailed = await createDeliveryBooking(prisma, {
      customerId,
      referencePrefix: "fail",
      deliveryStatus: "BOOKING",
      bookingStatus: "FAILED",
      providerCode: "SHIPROCKET",
    });

    const otherProvider = await createDeliveryBooking(prisma, {
      customerId,
      referencePrefix: "delh",
      deliveryStatus: "BOOKING",
      bookingStatus: "PENDING_COST",
      providerCode: "DELHIVERY",
      absorptionDecision: "PENDING_CHARGE",
    });

    await prisma.deliveryTrackingPoint.create({
      data: {
        id: randomUUID(),
        deliveryId: pendingCost.deliveryId,
        providerBookingId: pendingCost.bookingId,
        providerId: randomUUID(),
        receivedAt: new Date("2026-03-01T12:00:00.000Z"),
        providerStatus: "In Transit",
        normalizedStatus: "IN_TRANSIT",
        source: "PROVIDER_WEBHOOK",
        metadata: { preConfirmationObservation: true },
      },
    });

    ids = {
      customerId,
      pendingCost,
      onHold,
      cancelProcessing,
      cancelled,
      reconciled,
      ineligibleFailed,
      otherProvider,
    };
  });

  afterAll(async () => {
    if (!prisma || !ids) {
      return;
    }
    const deliveryIds = [
      ids.pendingCost.deliveryId,
      ids.onHold.deliveryId,
      ids.cancelProcessing.deliveryId,
      ids.cancelled.deliveryId,
      ids.reconciled.deliveryId,
      ids.ineligibleFailed.deliveryId,
      ids.otherProvider.deliveryId,
    ];
    await prisma.deliveryCancellation.deleteMany({
      where: { deliveryId: { in: deliveryIds } },
    });
    await prisma.deliveryTrackingPoint.deleteMany({
      where: { deliveryId: { in: deliveryIds } },
    });
    await prisma.providerBooking.deleteMany({
      where: { deliveryId: { in: deliveryIds } },
    });
    await prisma.delivery.deleteMany({ where: { id: { in: deliveryIds } } });
    await prisma.user.deleteMany({ where: { id: ids.customerId } });
    await prisma.$disconnect();
  });

  function bookingIdSet(
    rows: Awaited<ReturnType<typeof listProviderCostReviewFromDb>>["items"],
  ): Set<string> {
    return new Set(rows.map((row) => row.id));
  }

  it("returns only eligible Shiprocket queue rows for filter=all", async () => {
    const { items, total } = await listProviderCostReviewFromDb({
      filter: "all",
      page: 1,
      limit: 50,
    });
    const set = bookingIdSet(items);
    expect(set.has(ids.pendingCost.bookingId)).toBe(true);
    expect(set.has(ids.onHold.bookingId)).toBe(true);
    expect(set.has(ids.cancelProcessing.bookingId)).toBe(true);
    expect(set.has(ids.cancelled.bookingId)).toBe(true);
    expect(set.has(ids.reconciled.bookingId)).toBe(true);
    expect(set.has(ids.ineligibleFailed.bookingId)).toBe(false);
    expect(set.has(ids.otherProvider.bookingId)).toBe(false);
    expect(total).toBeGreaterThanOrEqual(5);
  });

  it("applies queue filters", async () => {
    const pending = await listProviderCostReviewFromDb({
      filter: "pending_cost",
      page: 1,
      limit: 50,
    });
    expect(bookingIdSet(pending.items).has(ids.pendingCost.bookingId)).toBe(true);
    expect(bookingIdSet(pending.items).has(ids.onHold.bookingId)).toBe(false);

    const hold = await listProviderCostReviewFromDb({
      filter: "on_hold",
      page: 1,
      limit: 50,
    });
    const holdSet = bookingIdSet(hold.items);
    expect(holdSet.has(ids.onHold.bookingId)).toBe(true);
    expect(holdSet.has(ids.cancelProcessing.bookingId)).toBe(true);

    const processing = await listProviderCostReviewFromDb({
      filter: "cancel_processing",
      page: 1,
      limit: 50,
    });
    expect(bookingIdSet(processing.items).has(ids.cancelProcessing.bookingId)).toBe(
      true,
    );

    const cancelled = await listProviderCostReviewFromDb({
      filter: "cancelled",
      page: 1,
      limit: 50,
    });
    expect(bookingIdSet(cancelled.items).has(ids.cancelled.bookingId)).toBe(true);

    const reconciled = await listProviderCostReviewFromDb({
      filter: "reconciled",
      page: 1,
      limit: 50,
    });
    expect(bookingIdSet(reconciled.items).has(ids.reconciled.bookingId)).toBe(true);
  });

  it("paginates and enforces limit boundaries", async () => {
    const page1 = await listProviderCostReviewFromDb({
      filter: "all",
      page: 1,
      limit: 2,
    });
    expect(page1.items).toHaveLength(2);
    const page2 = await listProviderCostReviewFromDb({
      filter: "all",
      page: 2,
      limit: 2,
    });
    expect(page2.items.length).toBeGreaterThan(0);
    expect(page1.items[0]?.id).not.toBe(page2.items[0]?.id);

    const { limit } = clampProviderCostReviewPagination({ limit: 999 });
    expect(limit).toBe(50);
  });

  it("maps row with tracking snapshot and missing optional AWB metadata", async () => {
    const { items, deliveryById } = await listProviderCostReviewFromDb({
      filter: "pending_cost",
      page: 1,
      limit: 10,
    });
    const booking = items.find((row) => row.id === ids.pendingCost.bookingId);
    expect(booking).toBeDefined();
    const delivery = deliveryById.get(ids.pendingCost.deliveryId);
    expect(delivery).toBeDefined();

    const latestTracking = await prisma.deliveryTrackingPoint.findFirst({
      where: { deliveryId: ids.pendingCost.deliveryId },
      orderBy: { receivedAt: "desc" },
    });

    const row = mapProviderCostReviewRow({
      booking: booking!,
      delivery: delivery!,
      latestTracking,
      cancellation: null,
      cancellationProcessing: false,
      absorptionCapInr: 28,
      now: new Date("2026-03-01T14:00:00.000Z"),
    });

    expect(row.awbCode).toBe("SR111111111IN");
    expect(row.latestTracking?.preConfirmationObservation).toBe(true);
    expect(row.reviewAgeMinutes).toBeGreaterThanOrEqual(0);

    const allRows = await listProviderCostReviewFromDb({
      filter: "cancelled",
      page: 1,
      limit: 10,
    });
    const cancelledBooking = allRows.items.find(
      (row) => row.id === ids.cancelled.bookingId,
    );
    expect(cancelledBooking).toBeDefined();
    const cancelledDelivery = allRows.deliveryById.get(ids.cancelled.deliveryId)!;
    const cancelledRow = mapProviderCostReviewRow({
      booking: cancelledBooking!,
      delivery: cancelledDelivery,
      latestTracking: null,
      cancellation: null,
      cancellationProcessing: false,
      absorptionCapInr: 28,
    });
    expect(cancelledRow.awbCode).toBeNull();
  });
});

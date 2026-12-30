import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ErrorCodes } from "../src/core/errors/error-codes.js";
import { PaymentService } from "../src/modules/payment/payment.service.js";
import { InMemoryDeliveryRepository } from "./helpers/in-memory-delivery-repository.js";
import { InMemoryOrchestrationRepository } from "./helpers/in-memory-orchestration-repository.js";
import { InMemoryPaymentRepository } from "./helpers/in-memory-payment-repository.js";
import { InMemoryProviderRepository } from "./helpers/in-memory-provider-repository.js";
import { seedOptionReadyDelivery } from "./helpers/booking-test-helpers.js";

describe("PaymentService payment-create idempotency", () => {
  let deliveryRepo: InMemoryDeliveryRepository;
  let orchestrationRepo: InMemoryOrchestrationRepository;
  let providerRepo: InMemoryProviderRepository;
  let paymentRepo: InMemoryPaymentRepository;
  let customerId: string;
  let deliveryId: string;

  beforeEach(async () => {
    deliveryRepo = new InMemoryDeliveryRepository();
    orchestrationRepo = new InMemoryOrchestrationRepository();
    providerRepo = new InMemoryProviderRepository();
    paymentRepo = new InMemoryPaymentRepository();
    customerId = randomUUID();
    const seeded = await seedOptionReadyDelivery({
      deliveryRepo,
      orchestrationRepo,
      providerRepo,
      customerId,
    });
    deliveryId = seeded.deliveryId;
  });

  function buildService() {
    return new PaymentService(paymentRepo, deliveryRepo, orchestrationRepo, "STUB");
  }

  function uniqueError(field: string) {
    return new Prisma.PrismaClientKnownRequestError(
      `Unique constraint failed on ${field}`,
      {
        code: "P2002",
        clientVersion: "test",
        meta: { target: [field] },
      },
    );
  }

  it("replays the same payment for a repeated idempotency key", async () => {
    const service = buildService();
    const key = "payment-key-1";

    const first = await service.createPaymentForDelivery({
      deliveryId,
      userId: customerId,
      role: "CUSTOMER",
      requestId: randomUUID(),
      idempotencyKey: key,
      requestHash: "hash",
    });
    const second = await service.createPaymentForDelivery({
      deliveryId,
      userId: customerId,
      role: "CUSTOMER",
      requestId: randomUUID(),
      idempotencyKey: key,
      requestHash: "hash",
    });

    expect(second.data.payment.id).toBe(first.data.payment.id);
    expect(paymentRepo.payments.size).toBe(1);
    expect(paymentRepo.ledger.size).toBe(1);
  });

  it("returns the current payment state instead of a stale cached snapshot", async () => {
    const service = buildService();
    const key = "payment-key-fresh";

    const first = await service.createPaymentForDelivery({
      deliveryId,
      userId: customerId,
      role: "CUSTOMER",
      requestId: randomUUID(),
      idempotencyKey: key,
      requestHash: "hash",
    });
    expect(first.data.payment.status).toBe("PAID");

    const cached = paymentRepo.idempotency.get(`${customerId}:${key}`);
    expect(cached).toBeTruthy();
    cached!.responsePayload = {
      payment: {
        ...cached!.responsePayload.payment,
        status: "PENDING",
        paidAt: null,
      },
    };

    const second = await service.createPaymentForDelivery({
      deliveryId,
      userId: customerId,
      role: "CUSTOMER",
      requestId: randomUUID(),
      idempotencyKey: key,
      requestHash: "hash",
    });

    expect(second.data.payment.status).toBe("PAID");
    expect(second.data.payment.id).toBe(first.data.payment.id);
  });

  it("rejects reusing an idempotency key for a different delivery", async () => {
    const service = buildService();
    const key = "payment-key-conflict";

    await service.createPaymentForDelivery({
      deliveryId,
      userId: customerId,
      role: "CUSTOMER",
      requestId: randomUUID(),
      idempotencyKey: key,
      requestHash: "hash",
    });

    const secondDelivery = await seedOptionReadyDelivery({
      deliveryRepo,
      orchestrationRepo,
      providerRepo,
      customerId,
      providerCode: "MOCK2",
    });

    await expect(
      service.createPaymentForDelivery({
        deliveryId: secondDelivery.deliveryId,
        userId: customerId,
        role: "CUSTOMER",
        requestId: randomUUID(),
        idempotencyKey: key,
        requestHash: "hash",
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.IDEMPOTENCY_CONFLICT });
  });

  it("resolves a concurrent payment create unique violation to the winning payment", async () => {
    const service = buildService();

    const first = await service.createPaymentForDelivery({
      deliveryId,
      userId: customerId,
      role: "CUSTOMER",
      requestId: randomUUID(),
      idempotencyKey: "key-winner",
      requestHash: "hash",
    });

    // Simulate the race: this request misses the cached/existing lookup, then
    // loses the unique(deliveryId) insert to the winning request.
    const findSpy = vi
      .spyOn(paymentRepo, "findByDeliveryId")
      .mockResolvedValueOnce(null);
    vi.spyOn(paymentRepo, "createPayment").mockRejectedValueOnce(
      uniqueError("deliveryId"),
    );

    const second = await service.createPaymentForDelivery({
      deliveryId,
      userId: customerId,
      role: "CUSTOMER",
      requestId: randomUUID(),
      idempotencyKey: "key-loser",
      requestHash: "hash",
    });

    findSpy.mockRestore();
    expect(second.data.payment.id).toBe(first.data.payment.id);
    expect(paymentRepo.payments.size).toBe(1);
  });

  it("deduplicates concurrent requests with the same idempotency key", async () => {
    const service = buildService();
    const key = "payment-key-concurrent";

    const originalCreatePayment = paymentRepo.createPayment.bind(paymentRepo);
    vi.spyOn(paymentRepo, "createPayment").mockImplementation(async (input, tx) => {
      if (paymentRepo.paymentsByDelivery.has(input.deliveryId)) {
        throw uniqueError("deliveryId");
      }
      return originalCreatePayment(input, tx);
    });

    const results = await Promise.all([
      service.createPaymentForDelivery({
        deliveryId,
        userId: customerId,
        role: "CUSTOMER",
        requestId: randomUUID(),
        idempotencyKey: key,
        requestHash: "hash",
      }),
      service.createPaymentForDelivery({
        deliveryId,
        userId: customerId,
        role: "CUSTOMER",
        requestId: randomUUID(),
        idempotencyKey: key,
        requestHash: "hash",
      }),
    ]);

    expect(paymentRepo.payments.size).toBe(1);
    expect(results[0]!.data.payment.id).toBe(results[1]!.data.payment.id);
  });
});

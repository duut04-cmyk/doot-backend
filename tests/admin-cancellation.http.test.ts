import express from "express";
import request from "supertest";
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ErrorCodes } from "../src/core/errors/error-codes.js";
import { createAuthenticateMiddleware } from "../src/core/middleware/authenticate.js";
import { errorHandlerMiddleware } from "../src/core/middleware/error-handler.js";
import { requestIdMiddleware } from "../src/core/middleware/request-id.js";
import { generateAccessToken } from "../src/modules/auth/auth.crypto.js";
import { CancellationController } from "../src/modules/cancellation/cancellation.controller.js";
import { CancellationService } from "../src/modules/cancellation/cancellation.service.js";
import { DeliveryLifecycleService } from "../src/modules/delivery/delivery-lifecycle.service.js";
import { createAdminOperationalRouter } from "../src/modules/operations/operational.routes.js";
import { ProviderAdapterExecutor } from "../src/modules/provider/adapters/provider-adapter-executor.js";
import { initializeProviderAdapters } from "../src/modules/provider/adapters/bootstrap.js";
import { seedOptionReadyDelivery } from "./helpers/booking-test-helpers.js";
import { InMemoryAuthRepository } from "./helpers/in-memory-auth-repository.js";
import { InMemoryBookingRepository } from "./helpers/in-memory-booking-repository.js";
import { InMemoryCancellationRepository } from "./helpers/in-memory-cancellation-repository.js";
import { InMemoryDeliveryRepository } from "./helpers/in-memory-delivery-repository.js";
import { InMemoryOrchestrationRepository } from "./helpers/in-memory-orchestration-repository.js";
import { InMemoryPaymentRepository } from "./helpers/in-memory-payment-repository.js";
import { InMemoryProviderRepository } from "./helpers/in-memory-provider-repository.js";

describe("Admin cancellation HTTP route", () => {
  let deliveryRepo: InMemoryDeliveryRepository;
  let bookingRepo: InMemoryBookingRepository;
  let providerRepo: InMemoryProviderRepository;
  let cancellationRepo: InMemoryCancellationRepository;
  let orchestrationRepo: InMemoryOrchestrationRepository;
  let paymentRepo: InMemoryPaymentRepository;
  let authRepo: InMemoryAuthRepository;
  let customerId: string;
  let customerToken: string;
  let adminToken: string;
  let executeMock: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    initializeProviderAdapters();
    deliveryRepo = new InMemoryDeliveryRepository();
    bookingRepo = new InMemoryBookingRepository();
    providerRepo = new InMemoryProviderRepository();
    cancellationRepo = new InMemoryCancellationRepository();
    orchestrationRepo = new InMemoryOrchestrationRepository();
    paymentRepo = new InMemoryPaymentRepository();
    authRepo = new InMemoryAuthRepository();
    executeMock = vi.fn();

    const customer = await authRepo.createUser({
      name: "Customer",
      email: "admin-cancel-customer@example.com",
      passwordHash: "hash",
      emailVerified: true,
    });
    customer.role = "CUSTOMER";
    customerId = customer.id;
    customerToken = generateAccessToken(customerId);

    const admin = await authRepo.createUser({
      name: "Admin",
      email: "admin-cancel-operator@example.com",
      passwordHash: "hash",
      emailVerified: true,
    });
    admin.role = "ADMIN";
    adminToken = generateAccessToken(admin.id);
  });

  function buildApp() {
    const lifecycle = new DeliveryLifecycleService(deliveryRepo);
    const cancellationController = new CancellationController(
      new CancellationService(
        deliveryRepo,
        bookingRepo,
        providerRepo,
        cancellationRepo,
        lifecycle,
        { execute: executeMock } as unknown as ProviderAdapterExecutor,
        paymentRepo,
      ),
    );

    const app = express();
    app.use(express.json());
    app.use(requestIdMiddleware);
    app.use(
      "/api/v1/admin/deliveries",
      createAdminOperationalRouter({
        authenticateMiddleware: createAuthenticateMiddleware(authRepo),
        cancellationController,
      }),
    );
    app.use(errorHandlerMiddleware);
    return app;
  }

  it("requires authentication on the admin cancellation route", async () => {
    const app = buildApp();
    const res = await request(app)
      .post(`/api/v1/admin/deliveries/${randomUUID()}/cancel`)
      .send({ reasonCode: "OTHER", reasonMessage: "Operator cancellation" });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe(ErrorCodes.UNAUTHORIZED);
    expect(executeMock).not.toHaveBeenCalled();
  });

  it("forbids CUSTOMER accounts from using the admin cancellation route", async () => {
    const seeded = await seedOptionReadyDelivery({
      deliveryRepo,
      orchestrationRepo,
      providerRepo,
      customerId,
    });
    const app = buildApp();
    const res = await request(app)
      .post(`/api/v1/admin/deliveries/${seeded.deliveryId}/cancel`)
      .set("Authorization", `Bearer ${customerToken}`)
      .send({ reasonCode: "OTHER", reasonMessage: "Operator cancellation" });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe(ErrorCodes.FORBIDDEN);
    expect(executeMock).not.toHaveBeenCalled();
  });

  it("allows ADMIN to cancel another customer's eligible delivery through the admin route", async () => {
    const seeded = await seedOptionReadyDelivery({
      deliveryRepo,
      orchestrationRepo,
      providerRepo,
      customerId,
    });
    const app = buildApp();
    const res = await request(app)
      .post(`/api/v1/admin/deliveries/${seeded.deliveryId}/cancel`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        reasonCode: "OTHER",
        reasonMessage: "Operator post-AWB cancellation review",
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.delivery).toMatchObject({
      id: seeded.deliveryId,
      status: "CANCELLED",
    });
    expect(res.body.data.cancellation).toMatchObject({
      status: "CANCELLED",
      reasonCode: "OTHER",
    });
    expect((await deliveryRepo.findById(seeded.deliveryId))?.status).toBe("CANCELLED");
    expect(executeMock).not.toHaveBeenCalled();
  });

  it("rejects invalid cancellation bodies and ids on the admin route", async () => {
    const app = buildApp();
    const invalidBody = await request(app)
      .post(`/api/v1/admin/deliveries/${randomUUID()}/cancel`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ reasonCode: "NOT_A_REASON" });
    expect(invalidBody.status).toBe(400);
    expect(invalidBody.body.error.code).toBe(ErrorCodes.VALIDATION_ERROR);

    const invalidId = await request(app)
      .post("/api/v1/admin/deliveries/not-a-uuid/cancel")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ reasonCode: "OTHER" });
    expect(invalidId.status).toBe(400);
    expect(invalidId.body.error.code).toBe(ErrorCodes.VALIDATION_ERROR);
  });
});

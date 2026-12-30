import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PaymentService } from "../src/modules/payment/payment.service.js";
import * as paymentGatewayConfig from "../src/modules/payment/payment-gateway.config.js";
import {
  assertControlledFirstLiveApprovedDatabase,
  ControlledFirstLiveDatabaseGuardError,
} from "../src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live-database-guard.js";
import { SHIPROCKET_FIRST_LIVE_BOOK_CONFIRM_PHRASE } from "../src/modules/provider/adapters/shiprocket/shiprocket-live-lifecycle.guards.js";
import {
  runControlledFirstLiveStubPayment,
  validateControlledFirstLiveStubPayment,
} from "../src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live-stub-payment.lib.js";
import {
  seedControlledFirstLiveOptionReadyDelivery,
  randomCustomerId,
} from "./helpers/controlled-first-live-test-helpers.js";
import { seedOptionReadyDelivery } from "./helpers/booking-test-helpers.js";
import { InMemoryDeliveryRepository } from "./helpers/in-memory-delivery-repository.js";
import { InMemoryOrchestrationRepository } from "./helpers/in-memory-orchestration-repository.js";
import { InMemoryPaymentRepository } from "./helpers/in-memory-payment-repository.js";
import { InMemoryProviderRepository } from "./helpers/in-memory-provider-repository.js";

const resolveGatewayMock = vi.spyOn(
  paymentGatewayConfig,
  "resolveActivePaymentGatewayCode",
);

vi.mock(
  "../src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live-database-guard.js",
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import("../src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live-database-guard.js")
      >();
    return {
      ...actual,
      assertControlledFirstLiveApprovedDatabase: vi.fn(() => ({
        id: "mock:test",
        kind: "postgres" as const,
        summary: "mock",
      })),
    };
  },
);

vi.mock("../src/config/env.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/config/env.js")>();
  return {
    ...actual,
    env: {
      ...actual.env,
      NODE_ENV: "test",
      PAYMENT_GATEWAY: "cashfree",
      SHIPROCKET_ENABLED: true,
      SHIPROCKET_BOOKING_ENABLED: false,
      SHIPROCKET_AWB_COURIER_POLICY: "ALLOW_PROVIDER_DEFAULT_ASSIGN",
    },
  };
});

describe("controlled STUB payment gateway isolation (3E.1)", () => {
  let deliveryRepo: InMemoryDeliveryRepository;
  let orchestrationRepo: InMemoryOrchestrationRepository;
  let providerRepo: InMemoryProviderRepository;
  let paymentRepo: InMemoryPaymentRepository;
  let customerId: string;

  beforeEach(() => {
    resolveGatewayMock.mockReturnValue("CASHFREE");
    deliveryRepo = new InMemoryDeliveryRepository();
    orchestrationRepo = new InMemoryOrchestrationRepository();
    providerRepo = new InMemoryProviderRepository();
    paymentRepo = new InMemoryPaymentRepository();
    customerId = randomCustomerId();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  function validCliInput(deliveryId: string) {
    return {
      deliveryId,
      execute: false,
      validateOnly: true,
      confirmFirstLiveBook: SHIPROCKET_FIRST_LIVE_BOOK_CONFIRM_PHRASE,
      requestId: "stub-validate",
      requestHash: `ctrl-stub:${deliveryId}`,
    };
  }

  it("passes validation with CASHFREE customer gateway when prerequisites are satisfied", async () => {
    const seeded = await seedControlledFirstLiveOptionReadyDelivery({
      deliveryRepo,
      orchestrationRepo,
      providerRepo,
      customerId,
    });

    const result = await validateControlledFirstLiveStubPayment(
      validCliInput(seeded.deliveryId),
      {
        deliveryRepo,
        orchestrationRepo,
      },
    );

    expect(result.ok).toBe(true);
    expect(result.canExecute).toBe(true);
    expect(result.activeCustomerGateway).toBe("CASHFREE");
    expect(result.executeGateway).toBe("STUB");
    expect(result.reasons).toHaveLength(0);
  });

  it("rejects missing controlled selection", async () => {
    const seeded = await seedOptionReadyDelivery({
      deliveryRepo,
      orchestrationRepo,
      providerRepo,
      customerId,
    });

    const result = await validateControlledFirstLiveStubPayment(
      validCliInput(seeded.deliveryId),
      {
        deliveryRepo,
        orchestrationRepo,
      },
    );

    expect(result.ok).toBe(false);
    expect(result.controlledSelection).toBe(false);
    expect(result.activeCustomerGateway).toBe("CASHFREE");
    expect(result.executeGateway).toBe("STUB");
  });

  it("rejects missing confirmation phrase", async () => {
    const seeded = await seedControlledFirstLiveOptionReadyDelivery({
      deliveryRepo,
      orchestrationRepo,
      providerRepo,
      customerId,
    });

    const result = await validateControlledFirstLiveStubPayment(
      {
        ...validCliInput(seeded.deliveryId),
        confirmFirstLiveBook: undefined,
      },
      { deliveryRepo, orchestrationRepo },
    );

    expect(result.ok).toBe(false);
    expect(result.reasons.some((r) => r.includes("confirm-first-live-book"))).toBe(
      true,
    );
  });

  it("rejects production NODE_ENV", async () => {
    const envMock = await import("../src/config/env.js");
    const original = envMock.env.NODE_ENV;
    envMock.env.NODE_ENV = "production";

    const seeded = await seedControlledFirstLiveOptionReadyDelivery({
      deliveryRepo,
      orchestrationRepo,
      providerRepo,
      customerId,
    });

    try {
      const result = await validateControlledFirstLiveStubPayment(
        validCliInput(seeded.deliveryId),
        { deliveryRepo, orchestrationRepo },
      );
      expect(result.ok).toBe(false);
      expect(result.reasons).toContain("NODE_ENV must not be production.");
    } finally {
      envMock.env.NODE_ENV = original;
    }
  });

  it("instantiates dedicated STUB PaymentService on execute when not injected", async () => {
    const seeded = await seedControlledFirstLiveOptionReadyDelivery({
      deliveryRepo,
      orchestrationRepo,
      providerRepo,
      customerId,
    });

    const gateways: Array<"STUB" | "CASHFREE"> = [];
    const Original = PaymentService;
    const ctorSpy = vi
      .spyOn(
        await import("../src/modules/payment/payment.service.js"),
        "PaymentService",
      )
      .mockImplementation(function (
        a: ConstructorParameters<typeof PaymentService>[0],
        b: ConstructorParameters<typeof PaymentService>[1],
        c: ConstructorParameters<typeof PaymentService>[2],
        g: ConstructorParameters<typeof PaymentService>[3],
      ) {
        gateways.push(g);
        return new Original(a, b, c, g);
      });

    const stubCreateSpy = vi
      .spyOn(Original.prototype, "createStubPaymentForControlledFirstLiveOperator")
      .mockResolvedValue({
        success: true,
        data: {
          payment: {
            id: randomUUID(),
            deliveryId: seeded.deliveryId,
            status: "PAID",
            gateway: "STUB",
            amount: 100,
            currency: "INR",
          },
        },
      } as never);

    await runControlledFirstLiveStubPayment({
      cli: {
        ...validCliInput(seeded.deliveryId),
        execute: true,
        validateOnly: false,
      },
      deliveryRepo,
      orchestrationRepo,
      paymentRepo,
    });

    expect(gateways).toEqual(["STUB"]);
    ctorSpy.mockRestore();
    stubCreateSpy.mockRestore();
  });

  it("application payment singleton resolves active customer gateway from env", async () => {
    resolveGatewayMock.mockReturnValue("CASHFREE");
    vi.resetModules();
    const { paymentService } =
      await import("../src/modules/payment/payment.service.js");
    const singletonGateway = (
      paymentService as unknown as { gatewayCode: "STUB" | "CASHFREE" }
    ).gatewayCode;
    expect(singletonGateway).toBe("CASHFREE");
    expect(resolveGatewayMock()).toBe("CASHFREE");
    vi.resetModules();
  });

  it("marks operator finance test on in-memory stub payment execute", async () => {
    const seeded = await seedControlledFirstLiveOptionReadyDelivery({
      deliveryRepo,
      orchestrationRepo,
      providerRepo,
      customerId,
    });

    const stubService = new PaymentService(
      paymentRepo,
      deliveryRepo,
      orchestrationRepo,
      "STUB",
    );

    const result = await stubService.createStubPaymentForControlledFirstLiveOperator({
      deliveryId: seeded.deliveryId,
      userId: customerId,
      role: "ADMIN",
      requestId: "stub-classify",
      confirmFirstLiveBook: SHIPROCKET_FIRST_LIVE_BOOK_CONFIRM_PHRASE,
      requestHash: `ctrl-stub:${seeded.deliveryId}`,
    });

    expect(result.success).toBe(true);
    const stored = await paymentRepo.findByDeliveryId(seeded.deliveryId);
    expect(stored?.isOperatorFinanceTest).toBe(true);
    expect(stored?.gateway).toBe("STUB");
  });

  it("blocks duplicate payment for the same delivery", async () => {
    const seeded = await seedControlledFirstLiveOptionReadyDelivery({
      deliveryRepo,
      orchestrationRepo,
      providerRepo,
      customerId,
    });

    const stubService = new PaymentService(
      paymentRepo,
      deliveryRepo,
      orchestrationRepo,
      "STUB",
    );

    const first = await stubService.createStubPaymentForControlledFirstLiveOperator({
      deliveryId: seeded.deliveryId,
      userId: customerId,
      role: "ADMIN",
      requestId: "dup-1",
      confirmFirstLiveBook: SHIPROCKET_FIRST_LIVE_BOOK_CONFIRM_PHRASE,
      requestHash: `ctrl-stub:${seeded.deliveryId}`,
    });
    expect(first.success).toBe(true);

    const second = await stubService.createStubPaymentForControlledFirstLiveOperator({
      deliveryId: seeded.deliveryId,
      userId: customerId,
      role: "ADMIN",
      requestId: "dup-2",
      confirmFirstLiveBook: SHIPROCKET_FIRST_LIVE_BOOK_CONFIRM_PHRASE,
      requestHash: "different-hash",
    });
    expect(second.success).toBe(true);
    expect(second.data.payment.id).toBe(first.data.payment.id);
    expect(paymentRepo.payments.size).toBe(1);
  });

  it("fails when database identity guard rejects", async () => {
    vi.mocked(assertControlledFirstLiveApprovedDatabase).mockImplementation(() => {
      throw new ControlledFirstLiveDatabaseGuardError(
        "APPROVED_DATABASE_ID_MISMATCH",
        "Approved database id does not match.",
      );
    });

    const seeded = await seedControlledFirstLiveOptionReadyDelivery({
      deliveryRepo,
      orchestrationRepo,
      providerRepo,
      customerId,
    });

    await expect(
      runControlledFirstLiveStubPayment({
        cli: validCliInput(seeded.deliveryId),
        deliveryRepo,
        orchestrationRepo,
        paymentRepo,
      }),
    ).rejects.toBeInstanceOf(ControlledFirstLiveDatabaseGuardError);
  });
});

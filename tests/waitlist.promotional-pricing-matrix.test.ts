import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { ErrorCodes } from "../src/core/errors/error-codes.js";
import { confirmDeliveryBodySchema } from "../src/modules/booking/booking.schema.js";
import { InMemoryDeliveryRepository } from "./helpers/in-memory-delivery-repository.js";
import { InMemoryOrchestrationRepository } from "./helpers/in-memory-orchestration-repository.js";
import { InMemoryPaymentRepository } from "./helpers/in-memory-payment-repository.js";
import { InMemoryProviderRepository } from "./helpers/in-memory-provider-repository.js";
import { seedOptionReadyDelivery } from "./helpers/booking-test-helpers.js";
import { orchestrateBodySchema } from "../src/modules/orchestration/orchestration.schema.js";
import {
  calculateCustomerDeliveryPricing,
  enrichQuoteSnapshotWithCustomerPricing,
  resolveCustomerPayableAmount,
} from "../src/modules/pricing/customer-delivery-pricing.js";
import { PaymentService } from "../src/modules/payment/payment.service.js";
import {
  normalizeWaitlistEmail,
  resolveWaitlistPricingPolicy,
  resolveWaitlistRegistrationEligibilityStatus,
} from "../src/modules/waitlist/waitlist.policy.js";
import { registerWaitlistSchema } from "../src/modules/waitlist/waitlist.schema.js";
import { resolveWaitlistPromotionWindow } from "../src/modules/waitlist/waitlist.time.js";
import type { WaitlistEligibilityStatus } from "@prisma/client";
import type { WaitlistRegistrationPolicyRecord } from "../src/modules/waitlist/waitlist.types.js";

const IN_PROMOTION = new Date("2027-02-15T00:00:00.000Z");

function makeRegistration(
  overrides: Partial<WaitlistRegistrationPolicyRecord> = {},
): WaitlistRegistrationPolicyRecord {
  const promotion = resolveWaitlistPromotionWindow();
  return {
    id: "11111111-1111-4111-8111-111111111111",
    email: "waitlist.customer@example.com",
    status: "REGISTERED",
    eligibilityStatus: "ELIGIBLE",
    registeredAt: new Date("2026-12-20T00:00:00.000Z"),
    promotionStartsAt: promotion.startsAt,
    promotionEndsAt: promotion.endsAt,
    ...overrides,
  };
}

function evaluatePolicy(input: {
  registration: WaitlistRegistrationPolicyRecord | null;
  at?: Date;
  regularPlatformFeePercent?: number;
}) {
  return resolveWaitlistPricingPolicy({
    registration: input.registration,
    customerEmail: "waitlist.customer@example.com",
    at: input.at ?? IN_PROMOTION,
    regularPlatformFeePercent: input.regularPlatformFeePercent ?? 10,
  });
}

describe("Phase 6 promotional pricing deterministic matrix", () => {
  it("prices a Rs 1,000 provider quote at 5% for an eligible waitlist customer", () => {
    const policy = evaluatePolicy({ registration: makeRegistration() });
    expect(policy).toMatchObject({
      eligible: true,
      promotionApplied: true,
      platformFeePercent: 5,
      regularPlatformFeePercent: 10,
      reason: "PROMOTION_APPLIED",
    });
    expect(calculateCustomerDeliveryPricing(1000, policy.platformFeePercent)).toEqual({
      providerQuoteAmount: 1000,
      platformFeePercent: 5,
      platformFeeAmount: 50,
      subtotal: 1050,
      gstPercent: 18,
      gstAmount: 189,
      customerPayableAmount: 1239,
    });
  });

  it("prices a Rs 1,000 provider quote at the regular 10% for non-eligible customers", () => {
    const policy = evaluatePolicy({ registration: null });
    expect(policy).toMatchObject({
      eligible: false,
      promotionApplied: false,
      platformFeePercent: 10,
      regularPlatformFeePercent: 10,
      reason: "NO_REGISTRATION",
    });
    expect(calculateCustomerDeliveryPricing(1000, policy.platformFeePercent)).toEqual({
      providerQuoteAmount: 1000,
      platformFeePercent: 10,
      platformFeeAmount: 100,
      subtotal: 1100,
      gstPercent: 18,
      gstAmount: 198,
      customerPayableAmount: 1298,
    });
  });

  it.each([
    [150, 5, 7.5, 157.5, 28.35, 185.85],
    [200, 5, 10, 210, 37.8, 247.8],
    [250, 10, 25, 275, 49.5, 324.5],
  ])(
    "computes percentages on the provider quote for quote %s at %s%%",
    (providerQuote, feePercent, platformFee, subtotal, gst, payable) => {
      expect(calculateCustomerDeliveryPricing(providerQuote, feePercent)).toEqual({
        providerQuoteAmount: providerQuote,
        platformFeePercent: feePercent,
        platformFeeAmount: platformFee,
        subtotal,
        gstPercent: 18,
        gstAmount: gst,
        customerPayableAmount: payable,
      });
    },
  );

  it("rounds fractional provider quotes to two decimals at each step", () => {
    expect(calculateCustomerDeliveryPricing(99.99, 5)).toEqual({
      providerQuoteAmount: 99.99,
      platformFeePercent: 5,
      platformFeeAmount: 5,
      subtotal: 104.99,
      gstPercent: 18,
      gstAmount: 18.9,
      customerPayableAmount: 123.89,
    });
    expect(calculateCustomerDeliveryPricing(12.34, 10)).toEqual({
      providerQuoteAmount: 12.34,
      platformFeePercent: 10,
      platformFeeAmount: 1.23,
      subtotal: 13.57,
      gstPercent: 18,
      gstAmount: 2.44,
      customerPayableAmount: 16.01,
    });
    expect(calculateCustomerDeliveryPricing(1.11, 5)).toEqual({
      providerQuoteAmount: 1.11,
      platformFeePercent: 5,
      platformFeeAmount: 0.06,
      subtotal: 1.17,
      gstPercent: 18,
      gstAmount: 0.21,
      customerPayableAmount: 1.38,
    });
  });

  it("uses runtime-configured standard commission when the promotion does not apply", () => {
    const policy = evaluatePolicy({
      registration: makeRegistration({ eligibilityStatus: "INELIGIBLE" }),
      regularPlatformFeePercent: 12,
    });
    expect(policy.platformFeePercent).toBe(12);
    expect(calculateCustomerDeliveryPricing(1000, policy.platformFeePercent)).toEqual({
      providerQuoteAmount: 1000,
      platformFeePercent: 12,
      platformFeeAmount: 120,
      subtotal: 1120,
      gstPercent: 18,
      gstAmount: 201.6,
      customerPayableAmount: 1321.6,
    });
  });

  it("computes zero for a zero provider quote and rejects it before payment creation", async () => {
    expect(calculateCustomerDeliveryPricing(0, 5)).toEqual({
      providerQuoteAmount: 0,
      platformFeePercent: 5,
      platformFeeAmount: 0,
      subtotal: 0,
      gstPercent: 18,
      gstAmount: 0,
      customerPayableAmount: 0,
    });
    expect(resolveCustomerPayableAmount({ amount: 0, currency: "INR" })).toBe(0);

    const deliveryRepo = new InMemoryDeliveryRepository();
    const orchestrationRepo = new InMemoryOrchestrationRepository();
    const providerRepo = new InMemoryProviderRepository();
    const paymentRepo = new InMemoryPaymentRepository();
    const customerId = randomUUID();
    const seeded = await seedOptionReadyDelivery({
      deliveryRepo,
      orchestrationRepo,
      providerRepo,
      customerId,
      quoteSnapshot: {
        amount: 0,
        currency: "INR",
        quotedAt: new Date().toISOString(),
      },
    });
    const paymentService = new PaymentService(
      paymentRepo,
      deliveryRepo,
      orchestrationRepo,
      "STUB",
    );
    await expect(
      paymentService.createPaymentForDelivery({
        deliveryId: seeded.deliveryId,
        userId: customerId,
        role: "CUSTOMER",
        requestId: "req-zero-quote",
        requestHash: "hash-zero-quote",
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.PAYMENT_INVALID_AMOUNT });
    expect(paymentRepo.payments.size).toBe(0);
  });

  it("rejects a missing quote snapshot before payment creation", async () => {
    const deliveryRepo = new InMemoryDeliveryRepository();
    const orchestrationRepo = new InMemoryOrchestrationRepository();
    const providerRepo = new InMemoryProviderRepository();
    const paymentRepo = new InMemoryPaymentRepository();
    const customerId = randomUUID();
    const seeded = await seedOptionReadyDelivery({
      deliveryRepo,
      orchestrationRepo,
      providerRepo,
      customerId,
      quoteSnapshot: {
        currency: "INR",
        quotedAt: new Date().toISOString(),
      },
    });
    const paymentService = new PaymentService(
      paymentRepo,
      deliveryRepo,
      orchestrationRepo,
      "STUB",
    );
    await expect(
      paymentService.createPaymentForDelivery({
        deliveryId: seeded.deliveryId,
        userId: customerId,
        role: "CUSTOMER",
        requestId: "req-missing-quote",
        requestHash: "hash-missing-quote",
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.PAYMENT_NOT_ALLOWED });
    expect(paymentRepo.payments.size).toBe(0);
  });

  it.each([
    ["persisted INELIGIBLE", "INELIGIBLE"],
    ["invalid runtime value", "UNKNOWN"],
    ["missing runtime value", undefined],
  ])("fails closed to regular fee for %s eligibility", (_label, rawStatus) => {
    const eligibilityStatus = rawStatus as unknown as WaitlistEligibilityStatus;
    const policy = evaluatePolicy({
      registration: makeRegistration({ eligibilityStatus }),
      regularPlatformFeePercent: 10,
    });
    expect(policy).toMatchObject({
      eligible: false,
      promotionApplied: false,
      platformFeePercent: 10,
      reason: "REGISTRATION_INELIGIBLE",
    });
  });

  it("re-evaluates a persisted eligibility transition on the next server pricing resolution", () => {
    const eligiblePolicy = evaluatePolicy({ registration: makeRegistration() });
    const revokedPolicy = evaluatePolicy({
      registration: makeRegistration({ eligibilityStatus: "INELIGIBLE" }),
    });
    expect(eligiblePolicy.platformFeePercent).toBe(5);
    expect(revokedPolicy.platformFeePercent).toBe(10);
    expect(revokedPolicy.promotionApplied).toBe(false);
  });

  it.each([
    ["one millisecond before promotion start", "2027-01-12T18:29:59.999Z", 10],
    ["at promotion start (launch)", "2027-01-12T18:30:00.000Z", 5],
    ["last included millisecond", "2027-04-12T18:29:59.999Z", 5],
    ["at exclusive promotion end boundary", "2027-04-12T18:30:00.000Z", 10],
    ["one millisecond after promotion end", "2027-04-12T18:30:00.001Z", 10],
  ])("resolves %s to the %s%% fee", (_label, instant, expectedPercent) => {
    const policy = evaluatePolicy({
      registration: makeRegistration(),
      at: new Date(instant),
    });
    expect(policy.platformFeePercent).toBe(expectedPercent);
    expect(policy.promotionApplied).toBe(expectedPercent === 5);
  });

  it("enforces the inclusive registration cutoff at exact millisecond boundaries", () => {
    expect(
      resolveWaitlistRegistrationEligibilityStatus({
        registeredAt: new Date("2027-01-12T18:29:59.000Z"),
      }),
    ).toBe("ELIGIBLE");
    expect(
      resolveWaitlistRegistrationEligibilityStatus({
        registeredAt: new Date("2027-01-12T18:29:59.001Z"),
      }),
    ).toBe("INELIGIBLE");
    expect(
      resolveWaitlistRegistrationEligibilityStatus({
        registeredAt: new Date("2027-01-12T18:29:59.000Z"),
        status: "UNSUBSCRIBED",
      }),
    ).toBe("INELIGIBLE");

    expect(
      evaluatePolicy({
        registration: makeRegistration({
          registeredAt: new Date("2027-01-12T18:29:59.000Z"),
        }),
      }).platformFeePercent,
    ).toBe(5);
    expect(
      evaluatePolicy({
        registration: makeRegistration({
          registeredAt: new Date("2027-01-12T18:29:59.001Z"),
        }),
      }),
    ).toMatchObject({
      eligible: false,
      platformFeePercent: 10,
      reason: "REGISTERED_AFTER_CUTOFF",
    });
    expect(normalizeWaitlistEmail("  Waitlist.Customer@Example.COM ")).toBe(
      "waitlist.customer@example.com",
    );
  });

  it("does not accept client-supplied eligibility, fee, or promotion flags", () => {
    const parsedRegistration = registerWaitlistSchema.parse({
      name: "Waitlist Customer",
      email: "Waitlist.Customer@Example.COM",
      eligibilityStatus: "ELIGIBLE",
      promotionApplied: true,
      platformFeePercent: 5,
      registeredAt: "2026-12-20T00:00:00.000Z",
      promotionStartsAt: "2027-01-12T18:30:00.000Z",
    });
    expect(parsedRegistration).toEqual({
      name: "Waitlist Customer",
      email: "waitlist.customer@example.com",
    });
    expect(parsedRegistration).not.toHaveProperty("eligibilityStatus");
    expect(parsedRegistration).not.toHaveProperty("platformFeePercent");

    expect(() =>
      orchestrateBodySchema.parse({
        eligibilityStatus: "ELIGIBLE",
        platformFeePercent: 5,
      }),
    ).toThrow();
    expect(() =>
      confirmDeliveryBodySchema.parse({
        promotionApplied: true,
        platformFeePercent: 5,
      }),
    ).toThrow();
  });

  it("retains the persisted fee snapshot when returned as authoritative customer payload", () => {
    const snapshot = enrichQuoteSnapshotWithCustomerPricing(
      { amount: 1000, currency: "INR" },
      5,
    );
    expect(resolveCustomerPayableAmount(snapshot)).toBe(1239);
    expect(
      resolveCustomerPayableAmount({
        ...snapshot,
        platformFeePercent: 12,
        customerPayableAmount: 1239,
      }),
    ).toBe(1239);
  });
});

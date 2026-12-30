import { describe, expect, it } from "vitest";
import {
  canCancelWithBooking,
  isDeliveryCancellable,
  isProviderCancellationEligible,
} from "../src/modules/cancellation/cancellation.eligibility.js";
import type { ProviderWithRelations } from "../src/modules/provider/provider.repository.js";
import { initializeProviderAdapters } from "../src/modules/provider/adapters/bootstrap.js";

describe("cancellation eligibility", () => {
  initializeProviderAdapters();

  describe("isDeliveryCancellable", () => {
    it.each([
      "CREATED",
      "ORCHESTRATING",
      "OPTION_READY",
      "BOOKED",
      "DRIVER_ASSIGNED",
      "PICKUP_OTP_PENDING",
    ] as const)("allows %s", (status) => {
      expect(isDeliveryCancellable(status)).toBe(true);
    });

    it.each([
      "BOOKING",
      "PICKED_UP",
      "IN_TRANSIT",
      "DELIVERY_OTP_PENDING",
      "DELIVERED",
      "CANCELLED",
      "FAILED",
    ] as const)("rejects %s", (status) => {
      expect(isDeliveryCancellable(status)).toBe(false);
    });
  });

  describe("canCancelWithBooking", () => {
    it("allows local-only cancel before booking", () => {
      expect(
        canCancelWithBooking({
          deliveryStatus: "OPTION_READY",
          bookingStatus: null,
        }),
      ).toEqual({ allowed: true, localOnly: true, path: "PRE_BOOKING_LOCAL" });
    });

    it("allows provider cancel when booked", () => {
      expect(
        canCancelWithBooking({
          deliveryStatus: "BOOKED",
          bookingStatus: "BOOKED",
        }),
      ).toEqual({ allowed: true, localOnly: false, path: "PROVIDER_BOOKED" });
    });

    it("allows provider cancel after driver assignment", () => {
      expect(
        canCancelWithBooking({
          deliveryStatus: "DRIVER_ASSIGNED",
          bookingStatus: "BOOKED",
        }),
      ).toEqual({ allowed: true, localOnly: false, path: "PROVIDER_BOOKED" });
    });

    it("blocks cancel when booking outcome is unknown", () => {
      expect(
        canCancelWithBooking({
          deliveryStatus: "BOOKED",
          bookingStatus: "UNKNOWN",
        }),
      ).toEqual({ allowed: false, localOnly: false, path: null });
    });

    it("blocks cancel after pickup even with booked booking", () => {
      expect(
        canCancelWithBooking({
          deliveryStatus: "IN_TRANSIT",
          bookingStatus: "BOOKED",
        }),
      ).toEqual({ allowed: false, localOnly: false, path: null });
    });

    it("blocks cancel during active booking attempt", () => {
      expect(
        canCancelWithBooking({
          deliveryStatus: "BOOKING",
          bookingStatus: "BOOKING",
        }),
      ).toEqual({ allowed: false, localOnly: false, path: null });
    });

    it("blocks customer cancel for BOOKING + PENDING_COST", () => {
      expect(
        canCancelWithBooking({
          deliveryStatus: "BOOKING",
          bookingStatus: "PENDING_COST",
          role: "CUSTOMER",
          providerCode: "SHIPROCKET",
          hasResolvableShiprocketOrderId: true,
          hasPostAwbReference: true,
        }),
      ).toEqual({ allowed: false, localOnly: false, path: null });
    });

    it("blocks customer cancel for BOOKING + HOLD", () => {
      expect(
        canCancelWithBooking({
          deliveryStatus: "BOOKING",
          bookingStatus: "HOLD",
          role: "CUSTOMER",
          providerCode: "SHIPROCKET",
          hasResolvableShiprocketOrderId: true,
          hasPostAwbReference: true,
        }),
      ).toEqual({ allowed: false, localOnly: false, path: null });
    });

    it("allows admin cancel for BOOKING + PENDING_COST with Shiprocket refs", () => {
      expect(
        canCancelWithBooking({
          deliveryStatus: "BOOKING",
          bookingStatus: "PENDING_COST",
          role: "ADMIN",
          providerCode: "SHIPROCKET",
          hasResolvableShiprocketOrderId: true,
          hasPostAwbReference: true,
        }),
      ).toEqual({
        allowed: true,
        localOnly: false,
        path: "ADMIN_POST_AWB_COST_HOLD",
      });
    });

    it("allows admin cancel for BOOKING + HOLD with Shiprocket refs", () => {
      expect(
        canCancelWithBooking({
          deliveryStatus: "BOOKING",
          bookingStatus: "HOLD",
          role: "ADMIN",
          providerCode: "SHIPROCKET",
          hasResolvableShiprocketOrderId: true,
          hasPostAwbReference: true,
        }),
      ).toEqual({
        allowed: true,
        localOnly: false,
        path: "ADMIN_POST_AWB_COST_HOLD",
      });
    });

    it("rejects admin path without resolvable Shiprocket order id", () => {
      expect(
        canCancelWithBooking({
          deliveryStatus: "BOOKING",
          bookingStatus: "HOLD",
          role: "ADMIN",
          providerCode: "SHIPROCKET",
          hasResolvableShiprocketOrderId: false,
          hasPostAwbReference: true,
        }),
      ).toEqual({ allowed: false, localOnly: false, path: null });
    });

    it("rejects admin path without post-AWB reference", () => {
      expect(
        canCancelWithBooking({
          deliveryStatus: "BOOKING",
          bookingStatus: "PENDING_COST",
          role: "ADMIN",
          providerCode: "SHIPROCKET",
          hasResolvableShiprocketOrderId: true,
          hasPostAwbReference: false,
        }),
      ).toEqual({ allowed: false, localOnly: false, path: null });
    });

    it("rejects admin path for non-Shiprocket provider", () => {
      expect(
        canCancelWithBooking({
          deliveryStatus: "BOOKING",
          bookingStatus: "HOLD",
          role: "ADMIN",
          providerCode: "MOCK",
          hasResolvableShiprocketOrderId: true,
          hasPostAwbReference: true,
        }),
      ).toEqual({ allowed: false, localOnly: false, path: null });
    });

    it("rejects admin special path once delivery leaves BOOKING", () => {
      expect(
        canCancelWithBooking({
          deliveryStatus: "BOOKED",
          bookingStatus: "HOLD",
          role: "ADMIN",
          providerCode: "SHIPROCKET",
          hasResolvableShiprocketOrderId: true,
          hasPostAwbReference: true,
        }),
      ).toEqual({ allowed: false, localOnly: false, path: null });
    });
  });

  describe("isProviderCancellationEligible", () => {
    function mockProvider(
      overrides: Partial<ProviderWithRelations> = {},
    ): ProviderWithRelations {
      return {
        id: "provider-1",
        code: "MOCK",
        name: "Mock",
        displayName: "Mock",
        description: null,
        environment: "SANDBOX",
        enabled: true,
        status: "ACTIVE",
        orchestrationEnabled: true,
        priority: 1,
        integrationStatus: "READY",
        settings: {},
        createdAt: new Date(),
        updatedAt: new Date(),
        capabilities: [{ capability: "CANCELLATION" }],
        services: [],
        credentials: [],
        ...overrides,
      } as ProviderWithRelations;
    }

    it("accepts active MOCK provider with cancellation capability", () => {
      expect(isProviderCancellationEligible(mockProvider())).toBe(true);
    });

    it("rejects disabled provider", () => {
      expect(isProviderCancellationEligible(mockProvider({ enabled: false }))).toBe(
        false,
      );
    });

    it("rejects provider without cancellation capability", () => {
      expect(
        isProviderCancellationEligible(
          mockProvider({ capabilities: [{ capability: "BOOKING" }] }),
        ),
      ).toBe(false);
    });
  });
});

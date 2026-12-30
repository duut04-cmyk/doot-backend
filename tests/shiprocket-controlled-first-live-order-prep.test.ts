import { describe, expect, it, vi } from "vitest";
import { SHIPROCKET_FIRST_LIVE_ROUTE_MOH70_CHD22 } from "../src/modules/provider/adapters/shiprocket/shiprocket-first-live-fixture.js";
import { redactShiprocketAdhocOrderPayloadForReport } from "../src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live-order-prep.lib.js";
import { buildShiprocketAdhocOrderPayload } from "../src/modules/provider/adapters/shiprocket/shiprocket-booking-payload.js";
import type { BookingRequest } from "../src/modules/provider/contracts/booking.js";

vi.mock("../src/config/env.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/config/env.js")>();
  return {
    ...actual,
    env: {
      ...actual.env,
      SHIPROCKET_PICKUP_LOCATION: "Panel Mohali Sec70",
      SHIPROCKET_BOOKING_ENABLED: true,
      SHIPROCKET_AWB_COURIER_POLICY: "ALLOW_PROVIDER_DEFAULT_ASSIGN",
      SHIPROCKET_CONTROLLED_FIRST_LIVE_ORCHESTRATION_ENABLED: true,
      PAYMENT_GATEWAY: "stub",
    },
  };
});

const route = SHIPROCKET_FIRST_LIVE_ROUTE_MOH70_CHD22;

describe("controlled first-live order prep", () => {
  it("redacts phones and keeps billing_address distinct from pickup_location", () => {
    const request: BookingRequest = {
      deliveryReference: "DOOT-PREP-1",
      pickup: {
        addressText: route.pickup.addressText,
        contactName: "Pickup Person",
        contactPhoneCountryCode: "+91",
        contactPhoneNumber: "9876543210",
        latitude: route.pickup.latitude,
        longitude: route.pickup.longitude,
      },
      drop: {
        addressText: route.drop.addressText,
        contactName: "Drop Person",
        contactPhoneCountryCode: "+91",
        contactPhoneNumber: "9811122233",
        latitude: route.drop.latitude,
        longitude: route.drop.longitude,
      },
      package: {
        packageType: "OTHER",
        weightKg: 1,
        lengthCm: 10,
        widthCm: 10,
        heightCm: 10,
        quantity: 1,
      },
      schedule: { mode: "ASAP", timezone: "Asia/Kolkata" },
      providerQuoteId: null,
      providerMetadata: {
        shiprocketHyperlocalRate: { courier_name: "Shiprocket Quick", rates: 105 },
        shiprocketPickupPostcode: "160071",
        shiprocketDeliveryPostcode: "160022",
        shiprocketPickupCity: route.pickup.city,
        shiprocketPickupState: route.pickup.state,
        shiprocketDeliveryCity: route.drop.city,
        shiprocketDeliveryState: route.drop.state,
        shiprocketBillingEmail: "ops@example.test",
      },
    };

    const payload = buildShiprocketAdhocOrderPayload({ request, strictLive: true });
    expect(payload.billing_address).toBe(route.pickup.addressText);
    expect(payload.shipping_address).toBe(route.drop.addressText);
    expect(payload.pickup_location).toBe("Panel Mohali Sec70");
    expect(payload.pickup_location).not.toBe(payload.billing_address);
    expect(payload.payment_method).toBe("Prepaid");
    expect(payload.sub_total).toBe(105);

    const redacted = redactShiprocketAdhocOrderPayloadForReport(payload);
    expect(String(redacted.billing_phone)).toMatch(/^\*\*\*/);
    expect(redacted.billing_address).toBe(route.pickup.addressText);
  });
});

import { describe, expect, it, vi } from "vitest";
import type { BookingRequest } from "../src/modules/provider/contracts/booking.js";
import {
  buildShiprocketAdhocOrderPayload,
  resolveShiprocketBookingContactPhones,
  SHIPROCKET_DEVELOPMENT_BOOKING_CONTACT_PHONE,
} from "../src/modules/provider/adapters/shiprocket/shiprocket-booking-payload.js";
import { ProviderAdapterError } from "../src/modules/provider/contracts/provider-error.js";

const envState = vi.hoisted(() => ({
  nodeEnv: "production" as "development" | "production" | "test",
  pickupLocation: "Doot Test Pickup",
  devContactOverride: false,
  apiBaseUrl: "https://api-sandbox.shiprocket.in",
}));

vi.mock("../src/config/env.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/config/env.js")>();
  return {
    ...actual,
    get env() {
      return {
        ...actual.env,
        NODE_ENV: envState.nodeEnv,
        SHIPROCKET_PICKUP_LOCATION: envState.pickupLocation,
        SHIPROCKET_BOOKING_DEV_CONTACT_OVERRIDE: envState.devContactOverride,
        SHIPROCKET_API_BASE_URL: envState.apiBaseUrl,
      };
    },
  };
});

const devTestPhone = Number.parseInt(SHIPROCKET_DEVELOPMENT_BOOKING_CONTACT_PHONE, 10);

function makeRequest(
  overrides?: Partial<BookingRequest> & {
    pickup?: Partial<BookingRequest["pickup"]>;
    drop?: Partial<BookingRequest["drop"]>;
  },
): BookingRequest {
  const base: BookingRequest = {
    deliveryReference: "DOOT-PHONE-REF",
    pickup: {
      addressText: "Pickup line",
      contactName: "Pickup Contact",
      contactPhoneCountryCode: "+91",
      contactPhoneNumber: "9876543210",
      latitude: 19.076,
      longitude: 72.8777,
    },
    drop: {
      addressText: "Drop line",
      contactName: "Drop Contact",
      contactPhoneCountryCode: "+91",
      contactPhoneNumber: "9811122233",
      latitude: 19.08,
      longitude: 72.88,
    },
    package: {
      packageType: "PARCEL",
      weightKg: 1,
      quantity: 1,
    },
    schedule: { mode: "ASAP", timezone: "Asia/Kolkata" },
    providerQuoteId: "501",
    providerMetadata: {
      shiprocketHyperlocalRate: { courier_id: 501, rates: 120 },
    },
  };
  if (!overrides) {
    return base;
  }
  return {
    ...base,
    ...overrides,
    pickup: { ...base.pickup, ...overrides.pickup },
    drop: { ...base.drop, ...overrides.drop },
  };
}

describe("resolveShiprocketBookingContactPhones", () => {
  it("development without explicit override uses customer numbers", () => {
    envState.nodeEnv = "development";
    envState.devContactOverride = false;
    const request = makeRequest();
    const phones = resolveShiprocketBookingContactPhones(request);
    expect(phones.billingPhone).toBe(9876543210);
    expect(phones.shippingPhone).toBe(9811122233);
  });

  it("development with override on sandbox uses test number for pickup and delivery", () => {
    envState.nodeEnv = "development";
    envState.devContactOverride = true;
    envState.apiBaseUrl = "https://api-sandbox.shiprocket.in";
    const request = makeRequest();
    const phones = resolveShiprocketBookingContactPhones(request);
    expect(phones.billingPhone).toBe(devTestPhone);
    expect(phones.shippingPhone).toBe(devTestPhone);
  });

  it("development with override on sandbox replaces different user-entered numbers", () => {
    envState.nodeEnv = "development";
    envState.devContactOverride = true;
    envState.apiBaseUrl = "https://api-sandbox.shiprocket.in";
    const request = makeRequest({
      pickup: { contactPhoneNumber: "9000000001" },
      drop: { contactPhoneNumber: "9000000002" },
    });
    const phones = resolveShiprocketBookingContactPhones(request);
    expect(phones.billingPhone).toBe(devTestPhone);
    expect(phones.shippingPhone).toBe(devTestPhone);
    expect(request.pickup.contactPhoneNumber).toBe("9000000001");
    expect(request.drop.contactPhoneNumber).toBe("9000000002");
  });

  it("development override is ignored against live production host", () => {
    envState.nodeEnv = "development";
    envState.devContactOverride = true;
    envState.apiBaseUrl = "https://apiv2.shiprocket.in";
    const phones = resolveShiprocketBookingContactPhones(makeRequest());
    expect(phones.billingPhone).toBe(9876543210);
    expect(phones.shippingPhone).toBe(9811122233);
  });

  it("production preserves pickup and delivery numbers independently", () => {
    envState.nodeEnv = "production";
    envState.devContactOverride = false;
    const request = makeRequest();
    const phones = resolveShiprocketBookingContactPhones(request);
    expect(phones.billingPhone).toBe(9876543210);
    expect(phones.shippingPhone).toBe(9811122233);
    expect(phones.billingPhone).not.toBe(devTestPhone);
    expect(phones.shippingPhone).not.toBe(devTestPhone);
  });

  it("production rejects missing pickup phone", () => {
    envState.nodeEnv = "production";
    const request = makeRequest({
      pickup: { contactPhoneNumber: "   " },
    });
    expect(() => resolveShiprocketBookingContactPhones(request)).toThrow(
      ProviderAdapterError,
    );
    expect(() => resolveShiprocketBookingContactPhones(request)).toThrow(
      /Pickup contact phone/,
    );
  });

  it("production rejects missing delivery phone", () => {
    envState.nodeEnv = "production";
    const request = makeRequest({
      drop: { contactPhoneNumber: "" },
    });
    expect(() => resolveShiprocketBookingContactPhones(request)).toThrow(
      /Delivery contact phone/,
    );
  });

  it("production does not fall back to development test number", () => {
    envState.nodeEnv = "production";
    const request = makeRequest({
      pickup: { contactPhoneNumber: "invalid" },
    });
    expect(() => resolveShiprocketBookingContactPhones(request)).toThrow(
      /valid 10-digit Indian mobile/,
    );
  });
});

describe("buildShiprocketAdhocOrderPayload contact phones", () => {
  it("embeds development override phones in adhoc payload when enabled on sandbox", () => {
    envState.nodeEnv = "development";
    envState.devContactOverride = true;
    envState.apiBaseUrl = "https://api-sandbox.shiprocket.in";
    const request = makeRequest({
      pickup: { contactPhoneNumber: "9111111111" },
      drop: { contactPhoneNumber: "9222222222" },
    });
    const payload = buildShiprocketAdhocOrderPayload({
      request,
      strictLive: false,
    });
    expect(payload.billing_phone).toBe(devTestPhone);
    expect(payload.shipping_phone).toBe(devTestPhone);
    expect(request.pickup.contactPhoneNumber).toBe("9111111111");
  });

  it("embeds production phones in adhoc payload", () => {
    envState.nodeEnv = "production";
    const payload = buildShiprocketAdhocOrderPayload({
      request: makeRequest(),
      strictLive: false,
    });
    expect(payload.billing_phone).toBe(9876543210);
    expect(payload.shipping_phone).toBe(9811122233);
  });
});

import { describe, expect, it } from "vitest";
import {
  buildShiprocketAssignAwbRequestBody,
  resolveShiprocketBookingCourierAssignment,
  resolveShiprocketAwbCourierPolicyFromEnv,
} from "../src/modules/provider/adapters/shiprocket/shiprocket-awb-courier-policy.js";
import { ProviderAdapterError } from "../src/modules/provider/contracts/provider-error.js";

describe("Shiprocket AWB courier policy", () => {
  it("defaults missing policy to REQUIRE_QUOTE_COURIER_ID", () => {
    expect(resolveShiprocketAwbCourierPolicyFromEnv(undefined)).toBe(
      "REQUIRE_QUOTE_COURIER_ID",
    );
  });

  it("rejects unknown policy values", () => {
    expect(() => resolveShiprocketAwbCourierPolicyFromEnv("INVALID")).toThrow();
  });

  it("omits courier_id under ALLOW_PROVIDER_DEFAULT_ASSIGN when quote has no id", () => {
    const resolved = resolveShiprocketBookingCourierAssignment({
      policy: "ALLOW_PROVIDER_DEFAULT_ASSIGN",
      providerMetadata: {
        shiprocketHyperlocalRate: { courier_name: "Shiprocket Quick", rates: 105 },
      },
      providerQuoteId: "Shiprocket Quick-0",
    });
    expect(resolved.courierId).toBeNull();
    expect(resolved.assignMode).toBe("PROVIDER_DEFAULT_OMIT_COURIER_ID");
    const body = buildShiprocketAssignAwbRequestBody({
      shipmentId: "12345",
      courierId: null,
      assignMode: "PROVIDER_DEFAULT_OMIT_COURIER_ID",
    });
    expect(body).toEqual({ shipment_id: 12345 });
    expect(body).not.toHaveProperty("courier_id");
  });

  it("includes courier_id when numeric id exists", () => {
    const body = buildShiprocketAssignAwbRequestBody({
      shipmentId: "99",
      courierId: 501,
      assignMode: "QUOTE_COURIER_ID",
    });
    expect(body).toEqual({ shipment_id: 99, courier_id: 501 });
  });

  it("rejects REQUIRE policy without courier id", () => {
    const resolved = resolveShiprocketBookingCourierAssignment({
      policy: "REQUIRE_QUOTE_COURIER_ID",
      providerQuoteId: "Shiprocket Quick-0",
      providerMetadata: { shiprocketHyperlocalRate: { rates: 105 } },
    });
    expect(resolved.assignMode).toBeNull();
  });

  it("never treats synthetic providerQuoteId as courier id", () => {
    const resolved = resolveShiprocketBookingCourierAssignment({
      policy: "REQUIRE_QUOTE_COURIER_ID",
      providerQuoteId: "Shiprocket Quick-0",
    });
    expect(resolved.courierId).toBeNull();
  });

  it("rejects assign body without courier id in QUOTE_COURIER_ID mode", () => {
    expect(() =>
      buildShiprocketAssignAwbRequestBody({
        shipmentId: "1",
        courierId: null,
        assignMode: "QUOTE_COURIER_ID",
      }),
    ).toThrow(ProviderAdapterError);
  });
});

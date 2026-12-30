import { describe, expect, it } from "vitest";
import { reconcilePostAssignCourier } from "../src/modules/provider/adapters/shiprocket/shiprocket-post-assign-courier-reconciliation.js";

describe("Shiprocket post-assign courier reconciliation", () => {
  const quotedMeta = {
    shiprocketCourierName: "Shiprocket Quick",
    shiprocketHyperlocalRate: { courier_name: "Shiprocket Quick", rates: 105 },
  };

  it("marks matching assigned courier", () => {
    const result = reconcilePostAssignCourier({
      assignMode: "PROVIDER_DEFAULT_OMIT_COURIER_ID",
      providerMetadata: quotedMeta,
      orderShow: {
        orderId: "1",
        channelOrderId: "ref",
        status: "NEW",
        statusCode: null,
        subStatus: null,
        shipmentId: "10",
        awbCode: "AWB123456",
        courierName: "Shiprocket Quick",
        courierId: "501",
        shipmentStatus: null,
        estimatedDelivery: null,
        deliveredDate: null,
      },
    });
    expect(result.status).toBe("MATCHED");
  });

  it("marks ambiguous when courier differs", () => {
    const result = reconcilePostAssignCourier({
      assignMode: "PROVIDER_DEFAULT_OMIT_COURIER_ID",
      providerMetadata: quotedMeta,
      orderShow: {
        orderId: "1",
        channelOrderId: "ref",
        status: "NEW",
        statusCode: null,
        subStatus: null,
        shipmentId: "10",
        awbCode: "AWB123456",
        courierName: "Other Courier",
        courierId: "999",
        shipmentStatus: null,
        estimatedDelivery: null,
        deliveredDate: null,
      },
    });
    expect(result.status).toBe("AMBIGUOUS_COURIER_ASSIGNMENT");
  });

  it("marks unknown when identity missing", () => {
    const result = reconcilePostAssignCourier({
      assignMode: "PROVIDER_DEFAULT_OMIT_COURIER_ID",
      providerMetadata: quotedMeta,
      orderShow: {
        orderId: "1",
        channelOrderId: "ref",
        status: "NEW",
        statusCode: null,
        subStatus: null,
        shipmentId: "10",
        awbCode: "AWB123456",
        courierName: null,
        courierId: null,
        shipmentStatus: null,
        estimatedDelivery: null,
        deliveredDate: null,
      },
    });
    expect(result.status).toBe("ASSIGNED_COURIER_UNKNOWN");
  });

  it("is not applicable for quote courier id assignment", () => {
    const result = reconcilePostAssignCourier({
      assignMode: "QUOTE_COURIER_ID",
      providerMetadata: quotedMeta,
      orderShow: null,
    });
    expect(result.status).toBe("NOT_APPLICABLE");
  });
});

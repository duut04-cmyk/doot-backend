export type ExtractedProviderHttpIds = {
  providerOrderId: string | null;
  shipmentId: string | null;
  awb: string | null;
  courierId: string | null;
};

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function pickString(...candidates: unknown[]): string | null {
  for (const value of candidates) {
    if (typeof value === "string" && value.trim().length > 0) {
      return value.trim();
    }
    if (typeof value === "number" && Number.isFinite(value)) {
      return String(value);
    }
  }
  return null;
}

export function extractIdsFromHttpBodies(input: {
  requestBody: unknown;
  responseBody: unknown;
}): ExtractedProviderHttpIds {
  const req = asRecord(input.requestBody);
  const res = asRecord(input.responseBody);
  const data = asRecord(res.data);

  const shipmentFromReq = req.shipment_id;
  const courierFromReq = req.courier_id;

  return {
    providerOrderId: pickString(res.order_id, data.id, res.id),
    shipmentId: pickString(res.shipment_id, data.shipment_id, shipmentFromReq),
    awb: pickString(res.awb_code, res.awb, data.awb_code),
    courierId: pickString(res.courier_id, data.courier_id, courierFromReq),
  };
}

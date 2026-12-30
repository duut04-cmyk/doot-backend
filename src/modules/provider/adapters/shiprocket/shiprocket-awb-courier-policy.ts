import { env } from "../../../../config/env.js";
import { ProviderAdapterError } from "../../contracts/provider-error.js";
import { resolveShiprocketCourierId } from "./shiprocket-metadata.util.js";
import { SHIPROCKET_PROVIDER_CODE } from "./shiprocket.constants.js";

export const SHIPROCKET_AWB_COURIER_POLICY_VALUES = [
  "REQUIRE_QUOTE_COURIER_ID",
  "ALLOW_PROVIDER_DEFAULT_ASSIGN",
] as const;

export type ShiprocketAwbCourierPolicy =
  (typeof SHIPROCKET_AWB_COURIER_POLICY_VALUES)[number];

export const DEFAULT_SHIPROCKET_AWB_COURIER_POLICY: ShiprocketAwbCourierPolicy =
  "REQUIRE_QUOTE_COURIER_ID";

export type ShiprocketAssignAwbMode =
  "QUOTE_COURIER_ID" | "PROVIDER_DEFAULT_OMIT_COURIER_ID";

export function resolveShiprocketAwbCourierPolicyFromEnv(
  value: string | undefined,
): ShiprocketAwbCourierPolicy {
  if (!value || value.trim().length === 0) {
    return DEFAULT_SHIPROCKET_AWB_COURIER_POLICY;
  }
  const normalized = value.trim() as ShiprocketAwbCourierPolicy;
  if (!SHIPROCKET_AWB_COURIER_POLICY_VALUES.includes(normalized)) {
    throw new Error(
      `SHIPROCKET_AWB_COURIER_POLICY must be one of: ${SHIPROCKET_AWB_COURIER_POLICY_VALUES.join(", ")}`,
    );
  }
  return normalized;
}

export function getShiprocketAwbCourierPolicy(): ShiprocketAwbCourierPolicy {
  return env.SHIPROCKET_AWB_COURIER_POLICY;
}

export function resolveShiprocketBookingCourierAssignment(input: {
  providerMetadata?: Record<string, unknown> | null;
  providerQuoteId?: string | null;
  policy?: ShiprocketAwbCourierPolicy;
}): {
  policy: ShiprocketAwbCourierPolicy;
  courierId: number | null;
  assignMode: ShiprocketAssignAwbMode | null;
  allowsDefaultAssign: boolean;
} {
  const policy = input.policy ?? getShiprocketAwbCourierPolicy();
  const courierId = resolveShiprocketCourierId({
    providerMetadata: input.providerMetadata,
    providerQuoteId: input.providerQuoteId,
  });

  if (courierId != null) {
    return {
      policy,
      courierId,
      assignMode: "QUOTE_COURIER_ID",
      allowsDefaultAssign: policy === "ALLOW_PROVIDER_DEFAULT_ASSIGN",
    };
  }

  if (policy === "ALLOW_PROVIDER_DEFAULT_ASSIGN") {
    return {
      policy,
      courierId: null,
      assignMode: "PROVIDER_DEFAULT_OMIT_COURIER_ID",
      allowsDefaultAssign: true,
    };
  }

  return {
    policy,
    courierId: null,
    assignMode: null,
    allowsDefaultAssign: false,
  };
}

export function assertShiprocketBookingCourierAssignmentReady(input: {
  providerMetadata?: Record<string, unknown> | null;
  providerQuoteId?: string | null;
  policy?: ShiprocketAwbCourierPolicy;
  operation?: string;
}): {
  policy: ShiprocketAwbCourierPolicy;
  courierId: number | null;
  assignMode: ShiprocketAssignAwbMode;
} {
  const resolved = resolveShiprocketBookingCourierAssignment(input);
  if (resolved.assignMode == null) {
    throw new ProviderAdapterError({
      providerCode: SHIPROCKET_PROVIDER_CODE,
      operation: (input.operation ?? "createBooking") as "createBooking",
      category: "PROVIDER_VALIDATION_ERROR",
      safeMessage:
        "Shiprocket courier id could not be determined from the selected hyperlocal rate.",
      retryable: false,
    });
  }
  return {
    policy: resolved.policy,
    courierId: resolved.courierId,
    assignMode: resolved.assignMode,
  };
}

export function buildShiprocketAssignAwbRequestBody(input: {
  shipmentId: string;
  courierId: number | null;
  assignMode: ShiprocketAssignAwbMode;
}): Record<string, unknown> {
  const shipment_id = Number.parseInt(input.shipmentId, 10);
  if (!Number.isFinite(shipment_id) || shipment_id <= 0) {
    throw new ProviderAdapterError({
      providerCode: SHIPROCKET_PROVIDER_CODE,
      operation: "createBooking",
      category: "PROVIDER_VALIDATION_ERROR",
      safeMessage: "Shiprocket shipment id is invalid for AWB assignment.",
      retryable: false,
    });
  }

  if (input.assignMode === "QUOTE_COURIER_ID") {
    if (input.courierId == null) {
      throw new ProviderAdapterError({
        providerCode: SHIPROCKET_PROVIDER_CODE,
        operation: "createBooking",
        category: "PROVIDER_VALIDATION_ERROR",
        safeMessage: "Shiprocket courier id is required for AWB assignment.",
        retryable: false,
      });
    }
    return {
      shipment_id,
      courier_id: input.courierId,
    };
  }

  return { shipment_id };
}

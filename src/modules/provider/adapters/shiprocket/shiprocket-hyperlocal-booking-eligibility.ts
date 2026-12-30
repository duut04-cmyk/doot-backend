import type { NormalizedQuote } from "../../contracts/quote.js";
import { env } from "../../../../config/env.js";
import {
  getShiprocketAwbCourierPolicy,
  type ShiprocketAwbCourierPolicy,
} from "./shiprocket-awb-courier-policy.js";
import { resolveShiprocketCourierId } from "./shiprocket-metadata.util.js";
import { isShiprocketProviderCostAbsorptionCapConfigured } from "./shiprocket-provider-cost-absorption.js";
import { SHIPROCKET_PROVIDER_CODE } from "./shiprocket.constants.js";

export type ShiprocketHyperlocalBookingEligibilityReason =
  | "NUMERIC_COURIER_ID"
  | "NAME_AND_RATE_CUSTOMER_GATE"
  | "NOT_SHIPROCKET"
  | "QUOTE_UNAVAILABLE"
  | "MISSING_COURIER_ID"
  | "NAME_RATE_GATE_DISABLED"
  | "MISSING_COURIER_NAME"
  | "INVALID_RATE"
  | "AWB_POLICY_NOT_DEFAULT_ASSIGN"
  | "ABSORPTION_CAP_INVALID";

export type ShiprocketHyperlocalBookingEligibilityResult = {
  bookable: boolean;
  reason: ShiprocketHyperlocalBookingEligibilityReason;
};

function resolveCourierName(input: {
  providerMetadata?: Record<string, unknown> | null;
}): string | null {
  const rate = input.providerMetadata?.shiprocketHyperlocalRate;
  if (!rate || typeof rate !== "object") {
    return null;
  }
  const name = (rate as Record<string, unknown>).courier_name;
  if (typeof name !== "string") {
    return null;
  }
  const trimmed = name.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function resolvePositiveRateInr(input: {
  providerMetadata?: Record<string, unknown> | null;
  quote?: NormalizedQuote | null;
}): number | null {
  const quoteAmount = input.quote?.amount?.amount;
  if (
    typeof quoteAmount === "number" &&
    Number.isFinite(quoteAmount) &&
    quoteAmount > 0
  ) {
    return quoteAmount;
  }

  const rate = input.providerMetadata?.shiprocketHyperlocalRate;
  if (rate && typeof rate === "object") {
    const raw = (rate as Record<string, unknown>).rates;
    const parsed =
      typeof raw === "number"
        ? raw
        : typeof raw === "string"
          ? Number.parseFloat(raw)
          : NaN;
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
  }
  return null;
}

/**
 * Live hyperlocal serviceability for Shiprocket Quick often returns courier_name
 * and rates without courier_id. Production customer booking of those quotes is gated by
 * SHIPROCKET_CUSTOMER_NAME_RATE_BOOKING_ENABLED (+ AWB default-assign policy + absorption cap).
 * Never treat a synthetic quote id as a Shiprocket courier id.
 */
export function evaluateShiprocketHyperlocalBookingEligibility(input: {
  providerCode: string;
  providerMetadata?: Record<string, unknown> | null;
  quote?: NormalizedQuote | null;
  customerNameRateBookingEnabled?: boolean;
  awbCourierPolicy?: ShiprocketAwbCourierPolicy;
  absorptionCapConfigured?: boolean;
}): ShiprocketHyperlocalBookingEligibilityResult {
  if (input.providerCode !== SHIPROCKET_PROVIDER_CODE) {
    return { bookable: true, reason: "NOT_SHIPROCKET" };
  }
  if (!input.quote?.available) {
    return { bookable: false, reason: "QUOTE_UNAVAILABLE" };
  }

  const courierId = resolveShiprocketCourierId({
    providerMetadata: input.providerMetadata,
    providerQuoteId: input.quote.providerQuoteId,
  });
  if (courierId != null) {
    return { bookable: true, reason: "NUMERIC_COURIER_ID" };
  }

  const nameRateEnabled =
    input.customerNameRateBookingEnabled ??
    env.SHIPROCKET_CUSTOMER_NAME_RATE_BOOKING_ENABLED === true;
  if (!nameRateEnabled) {
    return { bookable: false, reason: "NAME_RATE_GATE_DISABLED" };
  }

  const policy = input.awbCourierPolicy ?? getShiprocketAwbCourierPolicy();
  if (policy !== "ALLOW_PROVIDER_DEFAULT_ASSIGN") {
    return { bookable: false, reason: "AWB_POLICY_NOT_DEFAULT_ASSIGN" };
  }

  const capOk =
    input.absorptionCapConfigured ?? isShiprocketProviderCostAbsorptionCapConfigured();
  if (!capOk) {
    return { bookable: false, reason: "ABSORPTION_CAP_INVALID" };
  }

  if (resolveCourierName(input) == null) {
    return { bookable: false, reason: "MISSING_COURIER_NAME" };
  }

  if (resolvePositiveRateInr(input) == null) {
    return { bookable: false, reason: "INVALID_RATE" };
  }

  return { bookable: true, reason: "NAME_AND_RATE_CUSTOMER_GATE" };
}

export function isShiprocketHyperlocalRateBookable(input: {
  providerCode: string;
  providerMetadata?: Record<string, unknown> | null;
  quote?: NormalizedQuote | null;
  customerNameRateBookingEnabled?: boolean;
  awbCourierPolicy?: ShiprocketAwbCourierPolicy;
  absorptionCapConfigured?: boolean;
}): boolean {
  return evaluateShiprocketHyperlocalBookingEligibility(input).bookable;
}

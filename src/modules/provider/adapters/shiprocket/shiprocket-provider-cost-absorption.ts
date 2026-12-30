import { Prisma } from "@prisma/client";
import { env } from "../../../../config/env.js";

export const PROVIDER_COST_ABSORPTION_DECISIONS = [
  "PENDING_CHARGE",
  "ABSORBED",
  "HOLD",
  "RECONCILED",
] as const;

export type ProviderCostAbsorptionDecision =
  (typeof PROVIDER_COST_ABSORPTION_DECISIONS)[number];

export const PROVIDER_COST_SOURCES = [
  "ORDER_SHOW_FREIGHT_CHARGES",
  "ORDER_SHOW_APPLIED_WEIGHT_AMOUNT",
  "ACCOUNT_STATEMENT",
  "OPERATOR_OVERRIDE",
] as const;

export type ProviderCostSource = (typeof PROVIDER_COST_SOURCES)[number];

export type ProviderCostAbsorptionResult = {
  quotedProviderCost: Prisma.Decimal;
  actualProviderCost: Prisma.Decimal | null;
  variance: Prisma.Decimal | null;
  absorptionAmount: Prisma.Decimal | null;
  decision: ProviderCostAbsorptionDecision;
  maxAbsorptionInr: Prisma.Decimal | null;
  holdReason: string | null;
  costSource: ProviderCostSource | null;
};

/**
 * Parse SHIPROCKET_PROVIDER_COST_ABSORPTION_MAX_INR.
 * Fail closed: missing, invalid, negative, or non-finite → null (not bookable for name-rate).
 */
export function parseShiprocketProviderCostAbsorptionMaxInr(
  raw: string | number | undefined | null,
): Prisma.Decimal | null {
  if (raw == null) {
    return null;
  }
  const text = typeof raw === "number" ? String(raw) : raw.trim();
  if (text.length === 0) {
    return null;
  }
  try {
    const value = new Prisma.Decimal(text);
    if (!value.isFinite() || value.isNeg()) {
      return null;
    }
    return value;
  } catch {
    return null;
  }
}

export function getConfiguredShiprocketProviderCostAbsorptionMaxInr(): Prisma.Decimal | null {
  return parseShiprocketProviderCostAbsorptionMaxInr(
    env.SHIPROCKET_PROVIDER_COST_ABSORPTION_MAX_INR,
  );
}

export function isShiprocketProviderCostAbsorptionCapConfigured(): boolean {
  return getConfiguredShiprocketProviderCostAbsorptionMaxInr() != null;
}

/**
 * variance = actual - quoted
 * absorptionAmount = max(0, variance)
 * Missing actual → PENDING_CHARGE (never treat as zero).
 */
export function evaluateProviderCostAbsorption(input: {
  quotedProviderCost: number | string | Prisma.Decimal;
  actualProviderCost: number | string | Prisma.Decimal | null | undefined;
  maxAbsorptionInr?: Prisma.Decimal | null;
  costSource?: ProviderCostSource | null;
}): ProviderCostAbsorptionResult {
  const quoted = toDecimalStrict(input.quotedProviderCost);
  const maxCap =
    input.maxAbsorptionInr !== undefined
      ? input.maxAbsorptionInr
      : getConfiguredShiprocketProviderCostAbsorptionMaxInr();

  if (input.actualProviderCost == null) {
    return {
      quotedProviderCost: quoted,
      actualProviderCost: null,
      variance: null,
      absorptionAmount: null,
      decision: "PENDING_CHARGE",
      maxAbsorptionInr: maxCap,
      holdReason: "Provider freight charge is not yet available.",
      costSource: input.costSource ?? null,
    };
  }

  const actual = toDecimalStrict(input.actualProviderCost);
  const variance = actual.sub(quoted);
  const absorptionAmount = Prisma.Decimal.max(variance, new Prisma.Decimal(0));

  if (maxCap == null) {
    return {
      quotedProviderCost: quoted,
      actualProviderCost: actual,
      variance,
      absorptionAmount,
      decision: "HOLD",
      maxAbsorptionInr: null,
      holdReason:
        "Provider cost absorption cap is missing or invalid; booking held for operator review.",
      costSource: input.costSource ?? null,
    };
  }

  if (absorptionAmount.gt(maxCap)) {
    return {
      quotedProviderCost: quoted,
      actualProviderCost: actual,
      variance,
      absorptionAmount,
      decision: "HOLD",
      maxAbsorptionInr: maxCap,
      holdReason: `Provider cost variance ${absorptionAmount.toFixed(2)} INR exceeds absorption cap ${maxCap.toFixed(2)} INR.`,
      costSource: input.costSource ?? null,
    };
  }

  return {
    quotedProviderCost: quoted,
    actualProviderCost: actual,
    variance,
    absorptionAmount,
    decision: absorptionAmount.eq(0) ? "RECONCILED" : "ABSORBED",
    maxAbsorptionInr: maxCap,
    holdReason: null,
    costSource: input.costSource ?? null,
  };
}

function toDecimalStrict(value: number | string | Prisma.Decimal): Prisma.Decimal {
  if (value instanceof Prisma.Decimal) {
    if (!value.isFinite()) {
      throw new Error("Provider cost amount must be finite.");
    }
    return value;
  }
  const decimal = new Prisma.Decimal(value);
  if (!decimal.isFinite()) {
    throw new Error("Provider cost amount must be finite.");
  }
  return decimal;
}

export function decimalToInrNumber(value: Prisma.Decimal | null): number | null {
  if (value == null) {
    return null;
  }
  return Number(value.toFixed(2));
}

import { Prisma } from "@prisma/client";
import type { ProviderCostSource } from "./shiprocket-provider-cost-absorption.js";

/**
 * Order-show AWB charge fields (Shiprocket Postman / API docs).
 * Missing or empty → null (never coerce to 0).
 * `others.shipping_charges` is seller-supplied and is NOT wallet freight.
 */
export type ShiprocketOrderShowAwbCharges = {
  freightCharges: Prisma.Decimal | null;
  appliedWeightAmount: Prisma.Decimal | null;
  chargedWeightAmount: Prisma.Decimal | null;
  codCharges: Prisma.Decimal | null;
  freightChargesRto: Prisma.Decimal | null;
  appliedWeightAmountRto: Prisma.Decimal | null;
  chargedWeightAmountRto: Prisma.Decimal | null;
  /** Near-real-time booked freight candidate (not final invoice). */
  bookedFreightCandidate: Prisma.Decimal | null;
  bookedFreightSource: ProviderCostSource | null;
};

function readMoney(value: unknown): Prisma.Decimal | null {
  if (value == null) {
    return null;
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      return null;
    }
    return new Prisma.Decimal(value);
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      return null;
    }
    try {
      const decimal = new Prisma.Decimal(trimmed);
      return decimal.isFinite() ? decimal : null;
    } catch {
      return null;
    }
  }
  return null;
}

function rawOrderShowData(body: unknown): Record<string, unknown> | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return null;
  }
  const data = (body as Record<string, unknown>).data;
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return null;
  }
  return data as Record<string, unknown>;
}

function extractAwbChargesObject(
  row: Record<string, unknown>,
): Record<string, unknown> | null {
  const awbData = row.awb_data;
  if (!awbData || typeof awbData !== "object" || Array.isArray(awbData)) {
    return null;
  }
  const charges = (awbData as Record<string, unknown>).charges;
  if (!charges || typeof charges !== "object" || Array.isArray(charges)) {
    return null;
  }
  return charges as Record<string, unknown>;
}

export function parseShiprocketOrderShowAwbCharges(
  body: unknown,
): ShiprocketOrderShowAwbCharges {
  const empty: ShiprocketOrderShowAwbCharges = {
    freightCharges: null,
    appliedWeightAmount: null,
    chargedWeightAmount: null,
    codCharges: null,
    freightChargesRto: null,
    appliedWeightAmountRto: null,
    chargedWeightAmountRto: null,
    bookedFreightCandidate: null,
    bookedFreightSource: null,
  };

  const row = rawOrderShowData(body);
  if (!row) {
    return empty;
  }

  const charges = extractAwbChargesObject(row);
  if (!charges) {
    return empty;
  }

  const freightCharges = readMoney(charges.freight_charges);
  const appliedWeightAmount = readMoney(charges.applied_weight_amount);
  const chargedWeightAmount = readMoney(charges.charged_weight_amount);
  const codCharges = readMoney(charges.cod_charges);
  const freightChargesRto = readMoney(charges.freight_charges_rto);
  const appliedWeightAmountRto = readMoney(charges.applied_weight_amount_rto);
  const chargedWeightAmountRto = readMoney(charges.charged_weight_amount_rto);

  let bookedFreightCandidate: Prisma.Decimal | null = null;
  let bookedFreightSource: ProviderCostSource | null = null;
  if (freightCharges != null) {
    bookedFreightCandidate = freightCharges;
    bookedFreightSource = "ORDER_SHOW_FREIGHT_CHARGES";
  } else if (appliedWeightAmount != null) {
    bookedFreightCandidate = appliedWeightAmount;
    bookedFreightSource = "ORDER_SHOW_APPLIED_WEIGHT_AMOUNT";
  }

  return {
    freightCharges,
    appliedWeightAmount,
    chargedWeightAmount,
    codCharges,
    freightChargesRto,
    appliedWeightAmountRto,
    chargedWeightAmountRto,
    bookedFreightCandidate,
    bookedFreightSource,
  };
}

export function shiprocketOrderShowChargesToJson(
  charges: ShiprocketOrderShowAwbCharges,
): Record<string, unknown> {
  const money = (value: Prisma.Decimal | null) =>
    value == null ? null : value.toFixed(2);
  return {
    freightCharges: money(charges.freightCharges),
    appliedWeightAmount: money(charges.appliedWeightAmount),
    chargedWeightAmount: money(charges.chargedWeightAmount),
    codCharges: money(charges.codCharges),
    freightChargesRto: money(charges.freightChargesRto),
    appliedWeightAmountRto: money(charges.appliedWeightAmountRto),
    chargedWeightAmountRto: money(charges.chargedWeightAmountRto),
    bookedFreightCandidate: money(charges.bookedFreightCandidate),
    bookedFreightSource: charges.bookedFreightSource,
  };
}

import { Prisma } from "@prisma/client";
import type { ProviderCostAbsorptionDecision } from "@prisma/client";
import {
  decimalToInrNumber,
  evaluateProviderCostAbsorption,
  type ProviderCostAbsorptionResult,
  type ProviderCostSource,
} from "../provider/adapters/shiprocket/shiprocket-provider-cost-absorption.js";
import { parseShiprocketOrderShowAwbCharges } from "../provider/adapters/shiprocket/shiprocket-order-show-charges.parse.js";
import {
  matchShiprocketStatementEntries,
  summarizeShiprocketStatementNet,
  type ShiprocketStatementEntry,
} from "../provider/adapters/shiprocket/shiprocket-account-statement.parse.js";

export type ProviderCostAuditEntry = {
  at: string;
  source: ProviderCostSource | "OPERATOR_OVERRIDE" | string;
  decision: ProviderCostAbsorptionDecision;
  quotedProviderCost: string;
  actualProviderCost: string | null;
  variance: string | null;
  absorptionAmount: string | null;
  holdReason: string | null;
  note?: string;
  operatorUserId?: string;
};

export type BookingProviderCostGate = {
  bookingStatus: "BOOKED" | "PENDING_COST" | "HOLD";
  customerConfirmationState: "CONFIRMED" | "CONFIRMING" | "UNDER_REVIEW";
  customerMessage: string;
  absorption: ProviderCostAbsorptionResult;
  bookedAmount: number | null;
  bookedCurrency: "INR" | null;
  auditEntry: ProviderCostAuditEntry;
};

function moneyString(value: Prisma.Decimal | null): string | null {
  return value == null ? null : value.toFixed(2);
}

export function resolveActualProviderCostFromOrderShowBody(body: unknown): {
  actual: Prisma.Decimal | null;
  source: ProviderCostSource | null;
  chargesJson: Record<string, unknown>;
} {
  const charges = parseShiprocketOrderShowAwbCharges(body);
  return {
    actual: charges.bookedFreightCandidate,
    source: charges.bookedFreightSource,
    chargesJson: {
      freightCharges: moneyString(charges.freightCharges),
      appliedWeightAmount: moneyString(charges.appliedWeightAmount),
      chargedWeightAmount: moneyString(charges.chargedWeightAmount),
      codCharges: moneyString(charges.codCharges),
      freightChargesRto: moneyString(charges.freightChargesRto),
      appliedWeightAmountRto: moneyString(charges.appliedWeightAmountRto),
      chargedWeightAmountRto: moneyString(charges.chargedWeightAmountRto),
      bookedFreightCandidate: moneyString(charges.bookedFreightCandidate),
      bookedFreightSource: charges.bookedFreightSource,
    },
  };
}

export function resolveActualProviderCostFromStatement(input: {
  entries: ShiprocketStatementEntry[];
  awbCode?: string | null;
  orderId?: string | null;
  channelOrderId?: string | null;
}): {
  actual: Prisma.Decimal | null;
  debitTotal: Prisma.Decimal;
  creditTotal: Prisma.Decimal;
  matchedCount: number;
} {
  const matched = matchShiprocketStatementEntries(input.entries, {
    awbCode: input.awbCode,
    orderId: input.orderId,
    channelOrderId: input.channelOrderId,
  });
  const summary = summarizeShiprocketStatementNet({ entries: matched });
  if (summary.entryCount === 0) {
    return {
      actual: null,
      debitTotal: summary.debitTotal,
      creditTotal: summary.creditTotal,
      matchedCount: 0,
    };
  }
  return {
    actual: summary.netDebit,
    debitTotal: summary.debitTotal,
    creditTotal: summary.creditTotal,
    matchedCount: summary.entryCount,
  };
}

/**
 * Gate customer BOOKED confirmation on provider-cost absorption.
 * AWB/order may already exist; customer success requires ABSORBED/RECONCILED only.
 */
export function applyProviderCostGate(input: {
  quotedProviderCost: number | string | Prisma.Decimal;
  actualProviderCost: number | string | Prisma.Decimal | null | undefined;
  costSource?: ProviderCostSource | null;
  now?: Date;
}): BookingProviderCostGate {
  const absorption = evaluateProviderCostAbsorption({
    quotedProviderCost: input.quotedProviderCost,
    actualProviderCost: input.actualProviderCost,
    costSource: input.costSource,
  });
  const at = (input.now ?? new Date()).toISOString();
  const auditEntry: ProviderCostAuditEntry = {
    at,
    source: absorption.costSource ?? "ORDER_SHOW_FREIGHT_CHARGES",
    decision: absorption.decision,
    quotedProviderCost: absorption.quotedProviderCost.toFixed(2),
    actualProviderCost: moneyString(absorption.actualProviderCost),
    variance: moneyString(absorption.variance),
    absorptionAmount: moneyString(absorption.absorptionAmount),
    holdReason: absorption.holdReason,
  };

  if (absorption.decision === "PENDING_CHARGE") {
    return {
      bookingStatus: "PENDING_COST",
      customerConfirmationState: "CONFIRMING",
      customerMessage: "Confirming your delivery",
      absorption,
      bookedAmount: null,
      bookedCurrency: null,
      auditEntry,
    };
  }

  if (absorption.decision === "HOLD") {
    return {
      bookingStatus: "HOLD",
      customerConfirmationState: "UNDER_REVIEW",
      customerMessage: "Your delivery is being reviewed",
      absorption,
      bookedAmount: decimalToInrNumber(absorption.actualProviderCost),
      bookedCurrency: absorption.actualProviderCost != null ? "INR" : null,
      auditEntry,
    };
  }

  return {
    bookingStatus: "BOOKED",
    customerConfirmationState: "CONFIRMED",
    customerMessage: "Your delivery has been booked",
    absorption,
    bookedAmount: decimalToInrNumber(absorption.actualProviderCost),
    bookedCurrency: "INR",
    auditEntry,
  };
}

export function appendProviderCostAudit(
  existing: unknown,
  entry: ProviderCostAuditEntry,
): ProviderCostAuditEntry[] {
  const prior = Array.isArray(existing)
    ? (existing as ProviderCostAuditEntry[])
    : existing &&
        typeof existing === "object" &&
        Array.isArray((existing as { entries?: unknown }).entries)
      ? (existing as { entries: ProviderCostAuditEntry[] }).entries
      : [];
  return [...prior, entry];
}

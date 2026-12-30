import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { Prisma } from "@prisma/client";
import { parseShiprocketOrderShowAwbCharges } from "../src/modules/provider/adapters/shiprocket/shiprocket-order-show-charges.parse.js";
import {
  matchShiprocketStatementEntries,
  parseShiprocketAccountStatement,
  summarizeShiprocketStatementNet,
} from "../src/modules/provider/adapters/shiprocket/shiprocket-account-statement.parse.js";
import {
  evaluateProviderCostAbsorption,
  parseShiprocketProviderCostAbsorptionMaxInr,
} from "../src/modules/provider/adapters/shiprocket/shiprocket-provider-cost-absorption.js";
import { applyProviderCostGate } from "../src/modules/booking/booking.provider-cost.js";

const fixtureDir = join(dirname(fileURLToPath(import.meta.url)), "fixtures/shiprocket");

describe("Shiprocket provider cost absorption", () => {
  it("parses order-show freight and ignores seller shipping_charges", () => {
    const body = JSON.parse(
      readFileSync(join(fixtureDir, "order-show-with-freight-charges.json"), "utf8"),
    );
    const charges = parseShiprocketOrderShowAwbCharges(body);
    expect(charges.freightCharges?.toFixed(2)).toBe("120.00");
    expect(charges.bookedFreightCandidate?.toFixed(2)).toBe("120.00");
    expect(charges.bookedFreightSource).toBe("ORDER_SHOW_FREIGHT_CHARGES");
  });

  it("keeps empty freight as null (never zero)", () => {
    const body = JSON.parse(
      readFileSync(join(fixtureDir, "order-show-charges-empty.json"), "utf8"),
    );
    const charges = parseShiprocketOrderShowAwbCharges(body);
    expect(charges.freightCharges).toBeNull();
    expect(charges.bookedFreightCandidate).toBeNull();
  });

  it("dedupes statement debit rows by transaction id", () => {
    const body = JSON.parse(
      readFileSync(join(fixtureDir, "account-statement-debit.json"), "utf8"),
    );
    const parsed = parseShiprocketAccountStatement(body);
    const matched = matchShiprocketStatementEntries(parsed.entries, {
      awbCode: "SR123456789IN",
    });
    const summary = summarizeShiprocketStatementNet({ entries: matched });
    expect(summary.entryCount).toBe(1);
    expect(summary.debitTotal.toFixed(2)).toBe("120.00");
  });

  it("nets statement credits against debits", () => {
    const body = JSON.parse(
      readFileSync(join(fixtureDir, "account-statement-credit.json"), "utf8"),
    );
    const parsed = parseShiprocketAccountStatement(body);
    const matched = matchShiprocketStatementEntries(parsed.entries, {
      awbCode: "SR123456789IN",
    });
    const summary = summarizeShiprocketStatementNet({ entries: matched });
    expect(summary.netDebit.toFixed(2)).toBe("0.00");
  });

  it("marks missing freight as PENDING_CHARGE", () => {
    const result = evaluateProviderCostAbsorption({
      quotedProviderCost: 105,
      actualProviderCost: null,
      maxAbsorptionInr: new Prisma.Decimal(28),
    });
    expect(result.decision).toBe("PENDING_CHARGE");
  });

  it("absorbs variance within ₹28 cap", () => {
    const result = evaluateProviderCostAbsorption({
      quotedProviderCost: 105,
      actualProviderCost: 133,
      maxAbsorptionInr: new Prisma.Decimal(28),
    });
    expect(result.decision).toBe("ABSORBED");
    expect(result.absorptionAmount?.toFixed(2)).toBe("28.00");
  });

  it("holds when variance exceeds ₹28", () => {
    const result = evaluateProviderCostAbsorption({
      quotedProviderCost: 105,
      actualProviderCost: 133.01,
      maxAbsorptionInr: new Prisma.Decimal(28),
    });
    expect(result.decision).toBe("HOLD");
  });

  it("treats equal freight as RECONCILED", () => {
    const result = evaluateProviderCostAbsorption({
      quotedProviderCost: 105,
      actualProviderCost: 105,
      maxAbsorptionInr: new Prisma.Decimal(28),
    });
    expect(result.decision).toBe("RECONCILED");
    expect(result.absorptionAmount?.toFixed(2)).toBe("0.00");
  });

  it("fails closed on invalid absorption cap parse", () => {
    expect(parseShiprocketProviderCostAbsorptionMaxInr(undefined)).toBeNull();
    expect(parseShiprocketProviderCostAbsorptionMaxInr("-1")).toBeNull();
    expect(parseShiprocketProviderCostAbsorptionMaxInr("abc")).toBeNull();
    expect(parseShiprocketProviderCostAbsorptionMaxInr("28")?.toFixed(2)).toBe("28.00");
  });

  it("gates customer confirmation states", () => {
    expect(
      applyProviderCostGate({
        quotedProviderCost: 105,
        actualProviderCost: null,
      }).customerConfirmationState,
    ).toBe("CONFIRMING");
    expect(
      applyProviderCostGate({
        quotedProviderCost: 105,
        actualProviderCost: 200,
      }).customerConfirmationState,
    ).toBe("UNDER_REVIEW");
  });
});

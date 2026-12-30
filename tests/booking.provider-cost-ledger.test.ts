import { describe, expect, it } from "vitest";
import { Prisma } from "@prisma/client";
import {
  providerCostAbsorptionLedgerKey,
  recordProviderCostAbsorptionLedger,
} from "../src/modules/booking/booking.provider-cost-ledger.js";

describe("provider cost absorption ledger", () => {
  it("uses stable idempotency key per booking", () => {
    expect(providerCostAbsorptionLedgerKey("b1")).toBe("provider-cost-absorption:b1");
  });

  it("skips non-positive absorption amounts", async () => {
    const result = await recordProviderCostAbsorptionLedger({
      paymentRepo: {
        findLedgerByIdempotencyKey: async () => null,
        createLedgerEntry: async () => {
          throw new Error("should not create");
        },
      },
      deliveryId: "d1",
      paymentId: "p1",
      bookingId: "b1",
      absorbedAmount: 0,
    });
    expect(result.created).toBe(false);
  });

  it("creates DEBIT PROVIDER_COST_ABSORPTION once", async () => {
    const created: Array<Record<string, unknown>> = [];
    const paymentRepo = {
      findLedgerByIdempotencyKey: async () =>
        created.length > 0 ? { id: "ledger-1" } : null,
      createLedgerEntry: async (input: Record<string, unknown>) => {
        created.push(input);
        return { id: "ledger-1" };
      },
    };

    const first = await recordProviderCostAbsorptionLedger({
      paymentRepo: paymentRepo as never,
      deliveryId: "d1",
      paymentId: "p1",
      bookingId: "b1",
      absorbedAmount: new Prisma.Decimal("15.00"),
    });
    expect(first.created).toBe(true);
    expect(created[0]?.type).toBe("PROVIDER_COST_ABSORPTION");
    expect(created[0]?.direction).toBe("DEBIT");
    expect(created[0]?.amount).toBe(15);

    const second = await recordProviderCostAbsorptionLedger({
      paymentRepo: paymentRepo as never,
      deliveryId: "d1",
      paymentId: "p1",
      bookingId: "b1",
      absorbedAmount: 15,
    });
    expect(second.created).toBe(false);
    expect(created).toHaveLength(1);
  });
});

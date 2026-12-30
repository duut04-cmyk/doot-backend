import { Prisma } from "@prisma/client";
import type { IPaymentRepository } from "../payment/payment.repository.js";

/**
 * Records Doot-absorbed provider-cost variance as PROVIDER_COST_ABSORPTION (DEBIT).
 * Does not alter customer payment amount. Idempotent per booking id.
 */
export function providerCostAbsorptionLedgerKey(bookingId: string): string {
  return `provider-cost-absorption:${bookingId}`;
}

export async function recordProviderCostAbsorptionLedger(input: {
  paymentRepo: Pick<
    IPaymentRepository,
    "findLedgerByIdempotencyKey" | "createLedgerEntry"
  >;
  deliveryId: string;
  paymentId: string;
  bookingId: string;
  absorbedAmount: number | string | Prisma.Decimal;
  isOperatorFinanceTest?: boolean;
  metadata?: Record<string, unknown>;
  client?: Parameters<IPaymentRepository["createLedgerEntry"]>[1];
}): Promise<{ created: boolean; ledgerId: string | null }> {
  const amount =
    input.absorbedAmount instanceof Prisma.Decimal
      ? input.absorbedAmount
      : new Prisma.Decimal(input.absorbedAmount);
  if (!amount.isFinite() || amount.lte(0)) {
    return { created: false, ledgerId: null };
  }

  const idempotencyKey = providerCostAbsorptionLedgerKey(input.bookingId);
  const existing = await input.paymentRepo.findLedgerByIdempotencyKey(
    idempotencyKey,
    input.client,
  );
  if (existing) {
    return { created: false, ledgerId: existing.id };
  }

  const ledger = await input.paymentRepo.createLedgerEntry(
    {
      deliveryId: input.deliveryId,
      paymentId: input.paymentId,
      refundId: null,
      type: "PROVIDER_COST_ABSORPTION",
      direction: "DEBIT",
      amount: Number(amount.toFixed(2)),
      currency: "INR",
      description: "Doot absorbed Shiprocket provider-cost variance",
      idempotencyKey,
      metadata: {
        bookingId: input.bookingId,
        kind: "PROVIDER_COST_ABSORPTION",
        ...(input.metadata ?? {}),
      },
      isOperatorFinanceTest: input.isOperatorFinanceTest ?? false,
    },
    input.client,
  );

  return { created: true, ledgerId: ledger.id };
}

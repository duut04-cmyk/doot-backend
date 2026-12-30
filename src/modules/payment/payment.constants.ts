import type { PaymentCurrency } from "@prisma/client";

export const DEFAULT_PAYMENT_CURRENCY: PaymentCurrency = "INR";

export const PAYMENT_READY_DELIVERY_STATUSES = ["OPTION_READY"] as const;

export function ledgerIdempotencyKeyForPaymentSuccess(paymentId: string): string {
  return `payment-paid:${paymentId}`;
}

export function ledgerIdempotencyKeyForRefund(refundId: string): string {
  return `refund:${refundId}`;
}

/** Refund reconciliation retry/backoff defaults. */
export const DEFAULT_REFUND_RECONCILIATION_RETRY_BASE_MS = 60_000;
export const DEFAULT_REFUND_RECONCILIATION_RETRY_MAX_MS = 3_600_000;
export const DEFAULT_REFUND_RECONCILIATION_BATCH_SIZE = 20;
export const MAX_REFUND_RECONCILIATION_BATCH_SIZE = 25;

/**
 * Exponential backoff for refund reconciliation attempts:
 * attempt 1 -> base, attempt 2 -> 2*base ... capped at maxDelayMs.
 */
export function computeRefundReconciliationNextAttemptAt(input: {
  attemptsAfter: number;
  now: Date;
  baseDelayMs: number;
  maxDelayMs: number;
}): Date {
  const base = Math.max(1, input.baseDelayMs);
  const max = Math.max(base, input.maxDelayMs);
  const exponent = Math.max(0, Math.min(input.attemptsAfter - 1, 20));
  const delayMs = Math.min(base * 2 ** exponent, max);
  return new Date(input.now.getTime() + delayMs);
}

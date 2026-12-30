import type { CancellationStatus } from "@prisma/client";
import type { PaymentDto, RefundDto } from "../payment/payment.types.js";

export type ProviderCostReviewRefundDisplayState =
  "COMPLETE" | "PENDING" | "FAILED" | "NOT_APPLICABLE" | "NO_RECORD" | "NO_PAYMENT";

export type ProviderCostReviewRefundSnapshot = {
  id: string;
  amountInr: number;
  currency: string;
  status: string;
  reasonCode: string | null;
  reason: string | null;
  gatewayRefundId: string | null;
  gatewayRefundReference: string | null;
  requestedAt: string;
  updatedAt: string;
  processedAt: string | null;
  failureDetail: string | null;
};

export type ProviderCostReviewCustomerRefund = {
  displayState: ProviderCostReviewRefundDisplayState;
  prepaid: boolean;
  paymentAmountInr: number | null;
  paymentStatus: string | null;
  paidAt: string | null;
  refunds: ProviderCostReviewRefundSnapshot[];
  latestRefund: ProviderCostReviewRefundSnapshot | null;
  summary: string;
  shiprocketFreightNote: string;
};

const PAID_PAYMENT_STATUSES = new Set(["PAID", "PARTIALLY_REFUNDED", "REFUNDED"]);

function mapRefundSnapshot(refund: RefundDto): ProviderCostReviewRefundSnapshot {
  const failureDetail =
    refund.status === "FAILED"
      ? (refund.reason ?? refund.reasonCode ?? "Refund failed.")
      : refund.status === "PENDING" || refund.status === "REQUESTED"
        ? (refund.reason ?? "Refund is pending at the payment gateway.")
        : null;

  return {
    id: refund.id,
    amountInr: refund.amount,
    currency: refund.currency,
    status: refund.status,
    reasonCode: refund.reasonCode,
    reason: refund.reason,
    gatewayRefundId: refund.gatewayRefundId,
    gatewayRefundReference: refund.gatewayRefundReference,
    requestedAt: refund.requestedAt.toISOString(),
    updatedAt: refund.updatedAt.toISOString(),
    processedAt: refund.processedAt?.toISOString() ?? null,
    failureDetail,
  };
}

function refundDisplayState(
  payment: PaymentDto | null,
  refunds: RefundDto[],
): ProviderCostReviewRefundDisplayState {
  if (!payment) {
    return "NO_PAYMENT";
  }
  if (!PAID_PAYMENT_STATUSES.has(payment.status)) {
    return "NOT_APPLICABLE";
  }
  if (refunds.length === 0) {
    return "NO_RECORD";
  }
  const latest = [...refunds].sort(
    (a, b) => b.requestedAt.getTime() - a.requestedAt.getTime(),
  )[0]!;
  if (latest.status === "SUCCESS") {
    return "COMPLETE";
  }
  if (latest.status === "FAILED" || latest.status === "CANCELLED") {
    return "FAILED";
  }
  return "PENDING";
}

function buildSummary(input: {
  displayState: ProviderCostReviewRefundDisplayState;
  payment: PaymentDto | null;
  latestRefund: ProviderCostReviewRefundSnapshot | null;
  cancellationStatus: CancellationStatus | null;
}): string {
  if (input.displayState === "NO_PAYMENT") {
    return "No customer payment record for this delivery.";
  }
  if (input.displayState === "NOT_APPLICABLE") {
    return "Customer payment was not completed; Cashfree refund does not apply.";
  }
  if (input.displayState === "NO_RECORD") {
    if (input.cancellationStatus === "CANCELLED") {
      return "Delivery is cancelled but no Cashfree refund record exists yet.";
    }
    return "No Cashfree refund record exists for this delivery.";
  }
  if (input.displayState === "COMPLETE" && input.latestRefund) {
    return `Latest customer refund is complete (${input.latestRefund.status}).`;
  }
  if (input.displayState === "PENDING" && input.latestRefund) {
    return `Customer refund is ${input.latestRefund.status}; not confirmed complete.`;
  }
  if (input.displayState === "FAILED" && input.latestRefund) {
    return `Customer refund failed or was cancelled at the gateway.`;
  }
  if (input.payment?.status === "REFUNDED") {
    return "Payment is marked REFUNDED at the payment aggregate.";
  }
  return "Review individual refund rows below.";
}

export function mapProviderCostReviewCustomerRefund(input: {
  payment: PaymentDto | null;
  refunds: RefundDto[];
  cancellationStatus: CancellationStatus | null;
}): ProviderCostReviewCustomerRefund {
  const sorted = [...input.refunds].sort(
    (a, b) => b.requestedAt.getTime() - a.requestedAt.getTime(),
  );
  const refunds = sorted.map(mapRefundSnapshot);
  const latestRefund = refunds[0] ?? null;

  const displayState = refundDisplayState(input.payment, input.refunds);

  return {
    displayState,
    prepaid: input.payment ? PAID_PAYMENT_STATUSES.has(input.payment.status) : false,
    paymentAmountInr: input.payment?.amount ?? null,
    paymentStatus: input.payment?.status ?? null,
    paidAt: input.payment?.paidAt?.toISOString() ?? null,
    refunds,
    latestRefund,
    summary: buildSummary({
      displayState,
      payment: input.payment,
      latestRefund,
      cancellationStatus: input.cancellationStatus,
    }),
    shiprocketFreightNote:
      "Shiprocket wallet / Passbook freight credits are provider-side only and are not shown here. Customer Cashfree refunds are tracked separately.",
  };
}

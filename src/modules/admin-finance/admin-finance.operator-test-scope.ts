import type { Prisma } from "@prisma/client";

export type AdminFinanceReportingScope = {
  includeTestTransactions: boolean;
};

export const DEFAULT_ADMIN_FINANCE_REPORTING_SCOPE: AdminFinanceReportingScope = {
  includeTestTransactions: false,
};

export function operatorFinanceTestPaymentFilter(
  scope: AdminFinanceReportingScope,
): Prisma.PaymentWhereInput | undefined {
  if (scope.includeTestTransactions) {
    return undefined;
  }
  return { isOperatorFinanceTest: false };
}

export function operatorFinanceTestRefundFilter(
  scope: AdminFinanceReportingScope,
): Prisma.RefundWhereInput | undefined {
  if (scope.includeTestTransactions) {
    return undefined;
  }
  return { isOperatorFinanceTest: false };
}

export function mergePaymentWhere(
  base: Prisma.PaymentWhereInput,
  scope: AdminFinanceReportingScope,
): Prisma.PaymentWhereInput {
  const testFilter = operatorFinanceTestPaymentFilter(scope);
  if (!testFilter) {
    return base;
  }
  return { AND: [base, testFilter] };
}

export function mergeRefundWhere(
  base: Prisma.RefundWhereInput,
  scope: AdminFinanceReportingScope,
): Prisma.RefundWhereInput {
  const testFilter = operatorFinanceTestRefundFilter(scope);
  if (!testFilter) {
    return base;
  }
  return { AND: [base, testFilter] };
}

import { describe, expect, it } from "vitest";
import {
  mergePaymentWhere,
  mergeRefundWhere,
  operatorFinanceTestPaymentFilter,
  operatorFinanceTestRefundFilter,
} from "../src/modules/admin-finance/admin-finance.operator-test-scope.js";
import { parseFinanceReportingScope } from "../src/modules/admin-finance/admin-finance.schema.js";

describe("operator finance test reporting scope", () => {
  it("excludes operator finance test rows by default", () => {
    const scope = parseFinanceReportingScope({});
    expect(operatorFinanceTestPaymentFilter(scope)).toEqual({
      isOperatorFinanceTest: false,
    });
    expect(operatorFinanceTestRefundFilter(scope)).toEqual({
      isOperatorFinanceTest: false,
    });
  });

  it("omits test filter when includeTestTransactions is true", () => {
    const scope = parseFinanceReportingScope({ includeTestTransactions: true });
    expect(operatorFinanceTestPaymentFilter(scope)).toBeUndefined();
    expect(operatorFinanceTestRefundFilter(scope)).toBeUndefined();
  });

  it("merges payment filters with AND", () => {
    const merged = mergePaymentWhere(
      { status: "PAID" },
      { includeTestTransactions: false },
    );
    expect(merged).toEqual({
      AND: [{ status: "PAID" }, { isOperatorFinanceTest: false }],
    });
  });

  it("returns base payment where unchanged when test transactions included", () => {
    const base = { status: "PAID" };
    expect(mergePaymentWhere(base, { includeTestTransactions: true })).toBe(base);
  });

  it("merges refund filters with AND", () => {
    const merged = mergeRefundWhere(
      { status: "SUCCESS" },
      { includeTestTransactions: false },
    );
    expect(merged).toEqual({
      AND: [{ status: "SUCCESS" }, { isOperatorFinanceTest: false }],
    });
  });
});

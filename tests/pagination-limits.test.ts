import { describe, expect, it } from "vitest";
import { listDeliveriesQuerySchema } from "../src/modules/delivery/delivery.schema.js";
import { listOrchestrationsQuerySchema } from "../src/modules/orchestration/orchestration.schema.js";
import { listCustomersQuerySchema } from "../src/modules/customer/customer.schema.js";
import {
  financeReconciliationQuerySchema,
  listPaymentsQuerySchema,
  listRefundsQuerySchema,
} from "../src/modules/admin-finance/admin-finance.schema.js";
import {
  feedbackReportingQuerySchema,
  recentActivityQuerySchema,
  recentDeliveriesQuerySchema,
} from "../src/modules/admin-reporting/reporting.schema.js";
import { trackingHistoryQuerySchema } from "../src/modules/tracking/tracking.schema.js";

const range = {
  from: "2026-01-01T00:00:00.000Z",
  to: "2026-01-08T00:00:00.000Z",
};

type ParseableSchema = {
  parse: (value: unknown) => unknown;
};

function expectRejectsInvalidLimits(
  schema: ParseableSchema,
  base: Record<string, unknown> = {},
) {
  for (const invalid of ["abc", "-1", "0", "1.5", "999999", ""]) {
    expect(
      () => schema.parse({ ...base, limit: invalid }),
      `expected limit=${JSON.stringify(invalid)} to be rejected`,
    ).toThrow();
  }
}

describe("API pagination limit validation", () => {
  it("validates delivery, orchestration, and customer list limits and defaults", () => {
    expect(listDeliveriesQuerySchema.parse({})).toMatchObject({
      page: 1,
      limit: 20,
    });
    expect(listDeliveriesQuerySchema.parse({ limit: "100" })).toMatchObject({
      limit: 100,
    });
    expectRejectsInvalidLimits(listDeliveriesQuerySchema);
    expect(() => listDeliveriesQuerySchema.parse({ limit: "101" })).toThrow();

    expect(listOrchestrationsQuerySchema.parse({})).toMatchObject({
      page: 1,
      limit: 20,
    });
    expectRejectsInvalidLimits(listOrchestrationsQuerySchema);
    expect(() => listOrchestrationsQuerySchema.parse({ limit: "101" })).toThrow();

    expect(listCustomersQuerySchema.parse({})).toMatchObject({
      page: 1,
      limit: 20,
    });
    expectRejectsInvalidLimits(listCustomersQuerySchema);
    expect(() => listCustomersQuerySchema.parse({ limit: "101" })).toThrow();
  });

  it("validates finance list and reconciliation limits", () => {
    expect(listPaymentsQuerySchema.parse({})).toMatchObject({
      page: 1,
      limit: 25,
    });
    expectRejectsInvalidLimits(listPaymentsQuerySchema);
    expect(() => listPaymentsQuerySchema.parse({ limit: "101" })).toThrow();

    expect(listRefundsQuerySchema.parse({})).toMatchObject({
      page: 1,
      limit: 25,
    });
    expectRejectsInvalidLimits(listRefundsQuerySchema);
    expect(() => listRefundsQuerySchema.parse({ limit: "101" })).toThrow();

    expect(financeReconciliationQuerySchema.parse({})).toMatchObject({
      limit: 100,
    });
    expectRejectsInvalidLimits(financeReconciliationQuerySchema);
    expect(financeReconciliationQuerySchema.parse({ limit: "200" })).toMatchObject({
      limit: 200,
    });
    expect(() => financeReconciliationQuerySchema.parse({ limit: "201" })).toThrow();
  });

  it("validates reporting limits and rejects zero recent feedback limit", () => {
    expect(recentDeliveriesQuerySchema.parse({ ...range })).toMatchObject({
      limit: 10,
    });
    expectRejectsInvalidLimits(recentDeliveriesQuerySchema, range);
    expect(() =>
      recentDeliveriesQuerySchema.parse({ ...range, limit: "51" }),
    ).toThrow();

    expect(recentActivityQuerySchema.parse({})).toMatchObject({
      limit: 20,
      hours: 24,
    });
    expectRejectsInvalidLimits(recentActivityQuerySchema);
    expect(() => recentActivityQuerySchema.parse({ limit: "101" })).toThrow();

    expect(feedbackReportingQuerySchema.parse({ ...range })).toMatchObject({
      recentLimit: 5,
    });
    for (const invalid of ["abc", "-1", "0", "1.5", "21", ""]) {
      expect(() =>
        feedbackReportingQuerySchema.parse({ ...range, recentLimit: invalid }),
      ).toThrow();
    }
    expect(
      feedbackReportingQuerySchema.parse({ ...range, recentLimit: "20" }),
    ).toMatchObject({ recentLimit: 20 });
  });

  it("validates tracking history limits which previously bypassed schema validation", () => {
    expect(trackingHistoryQuerySchema.parse({})).toMatchObject({
      page: 1,
      limit: 20,
    });
    expect(trackingHistoryQuerySchema.parse({ page: "2", limit: "100" })).toEqual({
      page: 2,
      limit: 100,
    });
    expectRejectsInvalidLimits(trackingHistoryQuerySchema);
    expect(() => trackingHistoryQuerySchema.parse({ limit: "101" })).toThrow();
    expect(() => trackingHistoryQuerySchema.parse({ page: "0" })).toThrow();
  });
});

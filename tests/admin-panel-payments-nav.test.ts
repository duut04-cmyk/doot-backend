import { describe, expect, it } from "vitest";
import { navGroups } from "../../admin-panel/src/components/navConfig.ts";

describe("admin-panel payments navigation", () => {
  it("lists Payments and Provider cost before Reports in Operations", () => {
    const operations = navGroups.find((group) => group.label === "Operations");
    expect(operations).toBeDefined();
    const labels = operations!.items.map((item) => item.label);
    const paymentsIndex = labels.indexOf("Payments");
    const providerCostIndex = labels.indexOf("Provider cost");
    const reportsIndex = labels.indexOf("Reports");
    expect(paymentsIndex).toBeGreaterThanOrEqual(0);
    expect(providerCostIndex).toBeGreaterThan(paymentsIndex);
    expect(reportsIndex).toBeGreaterThan(providerCostIndex);
    expect(operations!.items[paymentsIndex]?.href).toBe("/payments");
    expect(operations!.items[providerCostIndex]?.href).toBe("/provider-cost-review");
  });
});

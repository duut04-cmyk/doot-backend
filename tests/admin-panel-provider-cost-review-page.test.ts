import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("admin-panel provider cost review page", () => {
  it("labels pre-confirmation tracking and requires operator confirmation copy", () => {
    const file = path.resolve(
      import.meta.dirname,
      "../../admin-panel/src/provider-cost-review/index.tsx",
    );
    const source = readFileSync(file, "utf8");
    expect(source).toContain(
      "Provider operational status — customer booking not yet confirmed",
    );
    expect(source).toContain("Confirm statement reconciliation");
    expect(source).toContain("preConfirmationObservation");

    const apiFile = path.resolve(
      import.meta.dirname,
      "../../admin-panel/src/provider-cost-review/api.ts",
    );
    const apiSource = readFileSync(apiFile, "utf8");
    expect(apiSource).toContain("absorbException: true");
  });
});

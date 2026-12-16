import { describe, expect, it } from "vitest";
import {
  customerDetailBackendPath,
  isValidCustomerId,
} from "../../admin-panel/src/lib/bff/customers.ts";

const VALID_CUSTOMER_ID = "00000000-0000-4000-8000-000000000001";

describe("admin-panel customer BFF helpers", () => {
  it("validates customer ids as UUIDs and rejects traversal-like values", () => {
    expect(isValidCustomerId(VALID_CUSTOMER_ID)).toBe(true);
    expect(isValidCustomerId("../providers")).toBe(false);
    expect(isValidCustomerId("customer-uuid-1")).toBe(false);
    expect(isValidCustomerId("")).toBe(false);
  });

  it("builds an encoded backend path", () => {
    expect(customerDetailBackendPath(VALID_CUSTOMER_ID)).toBe(
      `/api/v1/admin/customers/${VALID_CUSTOMER_ID}`,
    );
  });
});

describe("admin-panel customer BFF route validation", () => {
  it("rejects invalid customer ids before calling the backend", async () => {
    const { GET, PATCH } = await import(
      "../../admin-panel/src/app/api/customers/[id]/route.ts"
    );
    const context = {
      params: Promise.resolve({ id: "../../providers" }),
    };

    const getResponse = await GET(
      new Request("http://localhost/api/customers/../../providers"),
      context,
    );
    expect(getResponse.status).toBe(400);
    expect(await getResponse.json()).toEqual({
      success: false,
      error: "Invalid customer id.",
    });

    const patchResponse = await PATCH(
      new Request("http://localhost/api/customers/../../providers", {
        method: "PATCH",
      }),
      context,
    );
    expect(patchResponse.status).toBe(400);
  });
});

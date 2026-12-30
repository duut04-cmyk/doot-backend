import { describe, expect, it, vi } from "vitest";
import { parseBackendJson } from "../../admin-panel/src/lib/backendClient.ts";
import {
  handleDeliveryAdminCancelPost,
  handleProviderCostReconcilePost,
  handleProviderCostResolveHoldPost,
  handleProviderCostReviewDetailGet,
  handleProviderCostReviewQueueGet,
} from "../../admin-panel/src/lib/bff/providerCostReviewHandlers.ts";

describe("admin-panel provider cost BFF handlers", () => {
  it("forwards review queue with filter and pagination", async () => {
    const fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ success: true, data: { items: [] } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const response = await handleProviderCostReviewQueueGet(
      new Request(
        "http://localhost/api/provider-cost/review-queue?filter=pending_cost&page=2&limit=20",
      ),
      { fetch, parse: parseBackendJson },
    );
    expect(response.status).toBe(200);
    const path = String(fetch.mock.calls[0]![0]);
    expect(path).toContain("/api/v1/admin/provider-cost/review-queue");
    expect(path).toContain("filter=pending_cost");
    expect(path).toContain("page=2");
  });

  it("forwards review detail by booking id", async () => {
    const fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ success: true, data: {} }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    await handleProviderCostReviewDetailGet("booking-uuid", {
      fetch,
      parse: parseBackendJson,
    });
    expect(String(fetch.mock.calls[0]![0])).toContain(
      "/api/v1/admin/provider-cost/booking-uuid/detail",
    );
  });

  it("forwards reconcile and resolve-hold mutations", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, data: {} }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, data: {} }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    await handleProviderCostReconcilePost(
      "booking-uuid",
      { reason: "Statement mismatch review" },
      { fetch, parse: parseBackendJson },
    );
    expect(fetch.mock.calls[0]![1]?.method).toBe("POST");

    await handleProviderCostResolveHoldPost(
      "booking-uuid",
      { reason: "Operator approved above-cap", absorbException: true },
      { fetch, parse: parseBackendJson },
    );
    expect(fetch.mock.calls[1]![1]?.method).toBe("POST");
  });

  it("forwards admin cancel through deliveries operational route", async () => {
    const fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ success: true, data: {} }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    await handleDeliveryAdminCancelPost(
      "delivery-uuid",
      { reasonCode: "OTHER", reasonMessage: "Operator post-AWB cancel" },
      { fetch, parse: parseBackendJson },
    );
    expect(String(fetch.mock.calls[0]![0])).toContain(
      "/api/v1/admin/deliveries/delivery-uuid/cancel",
    );
  });
});

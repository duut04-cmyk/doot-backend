import { describe, expect, it, vi } from "vitest";
import { ProviderApiCallService } from "../src/modules/provider/provider-api-call.service.js";
import type { IProviderApiCallRepository } from "../src/modules/provider/provider-api-call.repository.js";
import { runWithProviderHttpAudit } from "../src/modules/provider/provider-http-audit-context.js";

describe("ProviderApiCallService", () => {
  it("redacts secrets and persists Shiprocket audit rows", async () => {
    const created: unknown[] = [];
    const repository: IProviderApiCallRepository = {
      create: async (input) => {
        created.push(input);
        return { id: "audit-1" };
      },
    };
    const service = new ProviderApiCallService(repository);

    await runWithProviderHttpAudit({ deliveryId: "d-1" }, async () =>
      service.persist({
        providerCode: "SHIPROCKET",
        operation: "createBooking",
        httpMethod: "POST",
        endpointPath: "/v1/external/orders/create/adhoc",
        requestBody: { authorization: "secret", shipping_phone: 8699486836 },
        responseBody: { order_id: 12345, token: "hidden" },
        httpStatus: 200,
        outcome: "success",
        durationMs: 12,
        correlationId: "req-1",
      }),
    );

    expect(created).toHaveLength(1);
    const row = created[0] as {
      requestPayload: Record<string, unknown>;
      responsePayload: Record<string, unknown>;
      deliveryId: string;
      providerOrderId: string | null;
    };
    expect(row.deliveryId).toBe("d-1");
    expect(row.requestPayload.authorization).toBe("[REDACTED]");
    expect(row.responsePayload.token).toBe("[REDACTED]");
    expect(row.providerOrderId).toBe("12345");
  });

  it("returns persisted false when repository fails", async () => {
    const repository: IProviderApiCallRepository = {
      create: async () => {
        throw new Error("db down");
      },
    };
    const service = new ProviderApiCallService(repository);
    const result = await service.persist({
      providerCode: "SHIPROCKET",
      operation: "healthCheck",
      httpMethod: "GET",
      endpointPath: "/v1/external/account/details/wallet-balance",
      requestBody: null,
      responseBody: { data: { balance_amount: 100 } },
      httpStatus: 200,
      outcome: "success",
      durationMs: 5,
      correlationId: "req-2",
    });
    expect(result.persisted).toBe(false);
  });

  it("skips non-Shiprocket providers", async () => {
    const create = vi.fn();
    const service = new ProviderApiCallService({ create });
    const result = await service.persist({
      providerCode: "MOCK",
      operation: "healthCheck",
      httpMethod: "GET",
      endpointPath: "/health",
      requestBody: null,
      responseBody: null,
      httpStatus: 200,
      outcome: "success",
      durationMs: 1,
      correlationId: "req-3",
    });
    expect(result.persisted).toBe(true);
    expect(create).not.toHaveBeenCalled();
  });
});

import type { ProviderApiCallOutcome } from "@prisma/client";
import { logger } from "../../config/logger.js";
import type { AdapterOperation } from "./adapters/provider-adapter.types.js";
import { extractIdsFromHttpBodies } from "./adapters/provider-api-extract-ids.js";
import { redactProviderApiJson } from "./adapters/provider-api-redaction.js";
import { getProviderHttpAuditContext } from "./provider-http-audit-context.js";
import {
  providerApiCallRepository,
  type IProviderApiCallRepository,
} from "./provider-api-call.repository.js";
import type { ShiprocketLiveLifecycleHttpExchangeOutcome } from "./adapters/shiprocket/shiprocket-live-lifecycle-artifacts.js";

export type PersistProviderApiCallInput = {
  providerCode: string;
  operation: AdapterOperation | string;
  httpMethod: string;
  endpointPath: string;
  requestBody: unknown;
  responseBody: unknown;
  httpStatus: number | null;
  outcome: ShiprocketLiveLifecycleHttpExchangeOutcome;
  durationMs: number;
  correlationId: string;
  errorCategory?: string | null;
  safeErrorMessage?: string | null;
  deliveryId?: string | null;
  providerOrderId?: string | null;
};

function mapOutcome(
  outcome: ShiprocketLiveLifecycleHttpExchangeOutcome,
): ProviderApiCallOutcome {
  return outcome;
}

function isSuccessOutcome(
  outcome: ShiprocketLiveLifecycleHttpExchangeOutcome,
): boolean {
  return outcome === "success";
}

export type PersistProviderApiCallResult =
  { persisted: true; id: string } | { persisted: false; error: string };

export class ProviderApiCallService {
  constructor(
    private readonly repository: IProviderApiCallRepository = providerApiCallRepository,
  ) {}

  async persist(
    input: PersistProviderApiCallInput,
  ): Promise<PersistProviderApiCallResult> {
    if (input.providerCode !== "SHIPROCKET") {
      return { persisted: true, id: "skipped-non-shiprocket" };
    }

    const auditContext = getProviderHttpAuditContext();
    const extracted = extractIdsFromHttpBodies({
      requestBody: input.requestBody,
      responseBody: input.responseBody,
    });

    const deliveryId = input.deliveryId ?? auditContext?.deliveryId ?? null;
    const providerOrderId =
      input.providerOrderId ??
      auditContext?.providerOrderId ??
      extracted.providerOrderId;

    try {
      const created = await this.repository.create({
        providerCode: input.providerCode,
        operation: String(input.operation),
        httpMethod: input.httpMethod,
        endpointPath: input.endpointPath,
        requestPayload: redactProviderApiJson(input.requestBody),
        responsePayload: redactProviderApiJson(input.responseBody),
        httpStatus: input.httpStatus,
        outcome: mapOutcome(input.outcome),
        success: isSuccessOutcome(input.outcome),
        errorCategory: input.errorCategory ?? null,
        safeErrorMessage: input.safeErrorMessage ?? null,
        durationMs: input.durationMs,
        correlationId: input.correlationId,
        deliveryId,
        providerOrderId,
        providerShipmentId: extracted.shipmentId,
        providerAwb: extracted.awb,
        auditPersisted: true,
        auditPersistError: null,
      });
      return { persisted: true, id: created.id };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "provider_api_call_persist_failed";
      logger.error(
        {
          correlationId: input.correlationId,
          operation: input.operation,
          endpointPath: input.endpointPath,
          err: error,
        },
        "provider_api_call_persist_failed",
      );
      return { persisted: false, error: message };
    }
  }
}

export const providerApiCallService = new ProviderApiCallService();

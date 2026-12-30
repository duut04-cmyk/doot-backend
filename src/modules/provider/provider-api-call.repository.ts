import type { ProviderApiCallOutcome, Prisma } from "@prisma/client";
import { getPrismaClient } from "../../config/database.js";

export type CreateProviderApiCallInput = {
  providerCode: string;
  operation: string;
  httpMethod: string;
  endpointPath: string;
  requestPayload: unknown;
  responsePayload: unknown;
  httpStatus: number | null;
  outcome: ProviderApiCallOutcome;
  success: boolean;
  errorCategory?: string | null;
  safeErrorMessage?: string | null;
  durationMs: number;
  correlationId: string;
  deliveryId?: string | null;
  providerOrderId?: string | null;
  providerShipmentId?: string | null;
  providerAwb?: string | null;
  auditPersisted?: boolean;
  auditPersistError?: string | null;
};

export interface IProviderApiCallRepository {
  create(input: CreateProviderApiCallInput): Promise<{ id: string }>;
}

export class ProviderApiCallRepository implements IProviderApiCallRepository {
  async create(input: CreateProviderApiCallInput): Promise<{ id: string }> {
    const prisma = getPrismaClient();
    const row = await prisma.providerApiCall.create({
      data: {
        providerCode: input.providerCode,
        operation: input.operation,
        httpMethod: input.httpMethod,
        endpointPath: input.endpointPath,
        requestPayload: input.requestPayload as Prisma.InputJsonValue,
        responsePayload: input.responsePayload as Prisma.InputJsonValue,
        httpStatus: input.httpStatus,
        outcome: input.outcome,
        success: input.success,
        errorCategory: input.errorCategory ?? null,
        safeErrorMessage: input.safeErrorMessage ?? null,
        durationMs: input.durationMs,
        correlationId: input.correlationId,
        deliveryId: input.deliveryId ?? null,
        providerOrderId: input.providerOrderId ?? null,
        providerShipmentId: input.providerShipmentId ?? null,
        providerAwb: input.providerAwb ?? null,
        auditPersisted: input.auditPersisted ?? true,
        auditPersistError: input.auditPersistError ?? null,
      },
      select: { id: true },
    });
    return row;
  }
}

export const providerApiCallRepository = new ProviderApiCallRepository();

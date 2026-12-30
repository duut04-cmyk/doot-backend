import { AsyncLocalStorage } from "node:async_hooks";

export type ProviderHttpAuditContext = {
  deliveryId?: string;
  providerOrderId?: string;
};

const storage = new AsyncLocalStorage<ProviderHttpAuditContext>();

export function getProviderHttpAuditContext(): ProviderHttpAuditContext | undefined {
  return storage.getStore();
}

export function runWithProviderHttpAudit<T>(
  context: ProviderHttpAuditContext,
  fn: () => Promise<T>,
): Promise<T> {
  return storage.run(context, fn);
}

export function extractDeliveryIdFromAdapterPayload(
  payload: unknown,
): string | undefined {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return undefined;
  }
  const deliveryId = (payload as { deliveryId?: unknown }).deliveryId;
  return typeof deliveryId === "string" && deliveryId.length > 0
    ? deliveryId
    : undefined;
}

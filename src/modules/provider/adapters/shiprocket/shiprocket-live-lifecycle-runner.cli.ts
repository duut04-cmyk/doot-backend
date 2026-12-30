import type { ShiprocketLiveLifecycleExecuteInput } from "./shiprocket-live-lifecycle-execute.lib.js";

export type ShiprocketLiveLifecycleRunnerCliValues = {
  execute?: boolean;
  "dry-run"?: boolean;
  "confirm-live-host"?: string;
  "confirm-cancel"?: string;
  "confirm-first-live-book"?: string;
  "skip-cancellation"?: boolean;
  "delivery-reference"?: string;
  "delivery-id"?: string;
  "run-id"?: string;
};

export type ResolvedShiprocketLiveLifecycleRunnerInvocation = Pick<
  ShiprocketLiveLifecycleExecuteInput,
  | "dryRun"
  | "runId"
  | "deliveryId"
  | "deliveryReference"
  | "confirmLiveHost"
  | "confirmCancel"
  | "confirmFirstLiveBook"
  | "skipCancellation"
>;

export function resolveShiprocketLiveLifecycleRunnerInvocation(
  values: ShiprocketLiveLifecycleRunnerCliValues,
  runIdFallback: string,
): ResolvedShiprocketLiveLifecycleRunnerInvocation {
  const dryRun = values.execute ? false : (values["dry-run"] ?? true);
  const runId = values["run-id"]?.trim() || runIdFallback;
  const deliveryId = values["delivery-id"]?.trim();
  const deliveryReference = values["delivery-reference"]?.trim();

  if (!deliveryId) {
    throw new Error("--delivery-id is required.");
  }
  if (!deliveryReference) {
    throw new Error("--delivery-reference is required.");
  }

  return {
    dryRun,
    runId,
    deliveryId,
    deliveryReference,
    confirmLiveHost: values["confirm-live-host"],
    confirmCancel: values["confirm-cancel"],
    confirmFirstLiveBook: values["confirm-first-live-book"],
    skipCancellation: values["skip-cancellation"] === true,
  };
}

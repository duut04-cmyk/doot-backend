import { env } from "../../../../config/env.js";
import { getShiprocketAwbCourierPolicy } from "./shiprocket-awb-courier-policy.js";
import { SHIPROCKET_CONTROLLED_FIRST_LIVE_ORCHESTRATION_CONFIRM_PHRASE } from "./shiprocket-controlled-first-live.constants.js";

export class ShiprocketControlledFirstLiveGuardError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ShiprocketControlledFirstLiveGuardError";
  }
}

export function assertControlledFirstLiveOrchestrationEnabled(): void {
  if (env.NODE_ENV === "production") {
    throw new ShiprocketControlledFirstLiveGuardError(
      "Controlled first-live orchestration is not permitted in production.",
    );
  }
  if (!env.SHIPROCKET_CONTROLLED_FIRST_LIVE_ORCHESTRATION_ENABLED) {
    throw new ShiprocketControlledFirstLiveGuardError(
      "SHIPROCKET_CONTROLLED_FIRST_LIVE_ORCHESTRATION_ENABLED must be true.",
    );
  }
  if (!env.SHIPROCKET_ENABLED) {
    throw new ShiprocketControlledFirstLiveGuardError(
      "SHIPROCKET_ENABLED must be true.",
    );
  }
  if (getShiprocketAwbCourierPolicy() !== "ALLOW_PROVIDER_DEFAULT_ASSIGN") {
    throw new ShiprocketControlledFirstLiveGuardError(
      "SHIPROCKET_AWB_COURIER_POLICY must be ALLOW_PROVIDER_DEFAULT_ASSIGN.",
    );
  }
}

export function assertControlledFirstLiveOrchestrationConfirmation(input: {
  confirmPhrase: string | undefined;
}): void {
  if (
    input.confirmPhrase?.trim() !==
    SHIPROCKET_CONTROLLED_FIRST_LIVE_ORCHESTRATION_CONFIRM_PHRASE
  ) {
    throw new ShiprocketControlledFirstLiveGuardError(
      `Controlled orchestration requires --confirm-controlled-orchestration ${SHIPROCKET_CONTROLLED_FIRST_LIVE_ORCHESTRATION_CONFIRM_PHRASE}`,
    );
  }
}

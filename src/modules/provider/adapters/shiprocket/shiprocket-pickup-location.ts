import { env } from "../../../../config/env.js";
import { AppError } from "../../../../core/errors/app-error.js";
import { ErrorCodes } from "../../../../core/errors/error-codes.js";
import { ProviderAdapterError } from "../../contracts/provider-error.js";
import { SHIPROCKET_PROVIDER_CODE } from "./shiprocket.constants.js";

/**
 * Pickup location label must match a location configured in the Shiprocket seller panel.
 * There is no automatic lookup API in Doot — operators set SHIPROCKET_PICKUP_LOCATION.
 */
export function requireShiprocketPickupLocationForBooking(): string {
  const pickupLocation = env.SHIPROCKET_PICKUP_LOCATION?.trim();
  if (!pickupLocation) {
    throw new AppError("Shiprocket pickup location is not configured.", {
      statusCode: 503,
      code: ErrorCodes.PROVIDER_NOT_READY,
    });
  }
  return pickupLocation;
}

export function assertShiprocketPickupLocationForAdhocPayload(): string {
  const pickupLocation = env.SHIPROCKET_PICKUP_LOCATION?.trim();
  if (!pickupLocation) {
    throw new ProviderAdapterError({
      providerCode: SHIPROCKET_PROVIDER_CODE,
      operation: "createBooking",
      category: "PROVIDER_VALIDATION_ERROR",
      safeMessage: "Shiprocket pickup location is not configured.",
      retryable: false,
    });
  }
  return pickupLocation;
}

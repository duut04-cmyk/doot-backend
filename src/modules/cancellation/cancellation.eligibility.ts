import type { DeliveryStatus, ProviderBookingStatus, UserRole } from "@prisma/client";
import type { ProviderWithRelations } from "../provider/provider.repository.js";
import { providerAdapterRegistry } from "../provider/adapters/provider-adapter-registry.js";
import { operationRequiresCapability } from "../provider/adapters/provider-adapter.capabilities.js";
import { CANCELLABLE_DELIVERY_STATUSES } from "../delivery/delivery.transitions.js";
import { SHIPROCKET_PROVIDER_CODE } from "../provider/adapters/shiprocket/shiprocket.constants.js";

export type CancellationEligibilityPath =
  "PRE_BOOKING_LOCAL" | "PROVIDER_BOOKED" | "ADMIN_POST_AWB_COST_HOLD";

export type CancellationEligibilityResult = {
  allowed: boolean;
  localOnly: boolean;
  path: CancellationEligibilityPath | null;
};

const ADMIN_POST_AWB_BOOKING_STATUSES: ProviderBookingStatus[] = [
  "PENDING_COST",
  "HOLD",
];

export function isDeliveryCancellable(status: DeliveryStatus): boolean {
  return CANCELLABLE_DELIVERY_STATUSES.includes(status);
}

export function isProviderCancellationEligible(
  provider: ProviderWithRelations,
): boolean {
  if (!provider.enabled || provider.status !== "ACTIVE") {
    return false;
  }
  const caps = new Set(provider.capabilities.map((c) => c.capability));
  if (!operationRequiresCapability("cancelBooking", caps)) {
    return false;
  }
  const adapter = providerAdapterRegistry.resolve(provider.code);
  return adapter?.supportsOperation("cancelBooking") ?? false;
}

/**
 * Standard + narrowly scoped ADMIN post-AWB path for Shiprocket PENDING_COST/HOLD
 * while delivery remains BOOKING. Customers never get the admin path.
 */
export function canCancelWithBooking(input: {
  deliveryStatus: DeliveryStatus;
  bookingStatus: ProviderBookingStatus | null;
  role?: UserRole;
  providerCode?: string | null;
  hasResolvableShiprocketOrderId?: boolean;
  hasPostAwbReference?: boolean;
}): CancellationEligibilityResult {
  if (
    input.role === "ADMIN" &&
    input.deliveryStatus === "BOOKING" &&
    input.bookingStatus != null &&
    ADMIN_POST_AWB_BOOKING_STATUSES.includes(input.bookingStatus) &&
    input.providerCode === SHIPROCKET_PROVIDER_CODE &&
    input.hasResolvableShiprocketOrderId === true &&
    input.hasPostAwbReference === true
  ) {
    return {
      allowed: true,
      localOnly: false,
      path: "ADMIN_POST_AWB_COST_HOLD",
    };
  }

  if (!isDeliveryCancellable(input.deliveryStatus)) {
    return { allowed: false, localOnly: false, path: null };
  }

  const preBooking: DeliveryStatus[] = ["CREATED", "ORCHESTRATING", "OPTION_READY"];
  if (preBooking.includes(input.deliveryStatus)) {
    return { allowed: true, localOnly: true, path: "PRE_BOOKING_LOCAL" };
  }

  if (input.bookingStatus === "UNKNOWN") {
    return { allowed: false, localOnly: false, path: null };
  }

  if (input.bookingStatus === "BOOKED") {
    return { allowed: true, localOnly: false, path: "PROVIDER_BOOKED" };
  }

  return { allowed: false, localOnly: false, path: null };
}

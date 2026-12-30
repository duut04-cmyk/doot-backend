import type { DeliveryDetailDto } from "../../../delivery/delivery.types.js";
import { SHIPROCKET_FIRST_LIVE_ROUTE_MOH70_CHD22 } from "./shiprocket-first-live-fixture.js";
import { SHIPROCKET_PROVIDER_CODE } from "./shiprocket.constants.js";

const COORD_EPSILON = 0.02;

function nearCoord(a: number | null, b: number): boolean {
  return a != null && Math.abs(a - b) <= COORD_EPSILON;
}

/** Evidence route coords → documented PINs (avoids unstable reverse-geocode PIN ordering). */
export function knownFirstLiveRoutePostcodesForCoordinates(
  pickupLatitude: number,
  pickupLongitude: number,
  dropLatitude: number,
  dropLongitude: number,
): {
  pickupPostcode: string;
  deliveryPostcode: string;
  pickupCity: string;
  pickupState: string;
  deliveryCity: string;
  deliveryState: string;
} | null {
  const route = SHIPROCKET_FIRST_LIVE_ROUTE_MOH70_CHD22;
  if (
    !nearCoord(pickupLatitude, route.pickup.latitude) ||
    !nearCoord(pickupLongitude, route.pickup.longitude) ||
    !nearCoord(dropLatitude, route.drop.latitude) ||
    !nearCoord(dropLongitude, route.drop.longitude)
  ) {
    return null;
  }
  return {
    pickupPostcode: route.pickup.postalCode,
    deliveryPostcode: route.drop.postalCode,
    pickupCity: route.pickup.city,
    pickupState: route.pickup.state,
    deliveryCity: route.drop.city,
    deliveryState: route.drop.state,
  };
}

export type FirstLiveFixtureMatchResult = {
  ok: boolean;
  reasons: string[];
};

export function deliveryMatchesFirstLiveFixture(
  delivery: DeliveryDetailDto,
): FirstLiveFixtureMatchResult {
  const reasons: string[] = [];
  const route = SHIPROCKET_FIRST_LIVE_ROUTE_MOH70_CHD22;

  const pickup = delivery.pickup;
  const drop = delivery.drop;
  const pkg = delivery.package;

  if (!pickup || !drop || !pkg) {
    return { ok: false, reasons: ["Delivery pickup, drop, or package is missing."] };
  }

  if (
    !nearCoord(pickup.latitude, route.pickup.latitude) ||
    !nearCoord(pickup.longitude, route.pickup.longitude)
  ) {
    reasons.push("Pickup coordinates do not match the moh70-chd22 first-live fixture.");
  }
  if (
    !nearCoord(drop.latitude, route.drop.latitude) ||
    !nearCoord(drop.longitude, route.drop.longitude)
  ) {
    reasons.push("Drop coordinates do not match the moh70-chd22 first-live fixture.");
  }

  if (Math.abs(pkg.weightKg - route.parcel.weightKg) > 0.01) {
    reasons.push("Package weight must be 1 kg for the first-live fixture.");
  }
  if (pkg.lengthCm !== route.parcel.lengthCm || pkg.widthCm !== route.parcel.widthCm) {
    reasons.push("Package length/width must be 10 cm for the first-live fixture.");
  }
  if (pkg.heightCm !== route.parcel.heightCm) {
    reasons.push("Package height must be 10 cm for the first-live fixture.");
  }
  if (pkg.quantity !== route.parcel.quantity) {
    reasons.push("Package quantity must be 1 for the first-live fixture.");
  }
  if (pkg.packageType !== route.parcel.packageType) {
    reasons.push("Package type must match the first-live fixture (OTHER).");
  }

  return { ok: reasons.length === 0, reasons };
}

export function providerMetadataMatchesFirstLiveRoute(
  metadata: Record<string, unknown> | null | undefined,
): FirstLiveFixtureMatchResult {
  const reasons: string[] = [];
  if (!metadata) {
    return { ok: false, reasons: ["Provider metadata is missing after quote."] };
  }
  const pickup = metadata.shiprocketPickupPostcode;
  const drop = metadata.shiprocketDeliveryPostcode;
  if (pickup !== SHIPROCKET_FIRST_LIVE_ROUTE_MOH70_CHD22.pickup.postalCode) {
    reasons.push("Quoted pickup postcode does not match 160071.");
  }
  if (drop !== SHIPROCKET_FIRST_LIVE_ROUTE_MOH70_CHD22.drop.postalCode) {
    reasons.push("Quoted delivery postcode does not match 160022.");
  }
  return { ok: reasons.length === 0, reasons };
}

export function assertShiprocketProviderForControlledFirstLive(
  providerCode: string,
): void {
  if (providerCode !== SHIPROCKET_PROVIDER_CODE) {
    throw new Error("Controlled first-live orchestration is limited to SHIPROCKET.");
  }
}

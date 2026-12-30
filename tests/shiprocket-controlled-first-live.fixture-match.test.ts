import { describe, expect, it } from "vitest";
import { SHIPROCKET_FIRST_LIVE_ROUTE_MOH70_CHD22 } from "../src/modules/provider/adapters/shiprocket/shiprocket-first-live-fixture.js";
import {
  deliveryMatchesFirstLiveFixture,
  knownFirstLiveRoutePostcodesForCoordinates,
  providerMetadataMatchesFirstLiveRoute,
} from "../src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live.fixture-match.js";
import type { DeliveryDetailDto } from "../src/modules/delivery/delivery.types.js";

function fixtureDelivery(
  overrides: Partial<DeliveryDetailDto> = {},
): DeliveryDetailDto {
  const route = SHIPROCKET_FIRST_LIVE_ROUTE_MOH70_CHD22;
  return {
    id: "d1",
    reference: "DOOT-FIXTURE-1",
    status: "CREATED",
    customerId: "c1",
    specialInstructions: null,
    pickup: {
      addressText: route.pickup.addressText,
      contactName: "Pickup",
      contactPhone: { countryCode: "+91", number: "9000000001" },
      instructions: null,
      latitude: route.pickup.latitude,
      longitude: route.pickup.longitude,
    },
    drop: {
      addressText: route.drop.addressText,
      contactName: "Drop",
      contactPhone: { countryCode: "+91", number: "9000000002" },
      instructions: null,
      latitude: route.drop.latitude,
      longitude: route.drop.longitude,
    },
    package: {
      packageType: route.parcel.packageType,
      description: null,
      weightKg: route.parcel.weightKg,
      lengthCm: route.parcel.lengthCm,
      widthCm: route.parcel.widthCm,
      heightCm: route.parcel.heightCm,
      sizeTier: "SMALL",
      quantity: route.parcel.quantity,
      photos: [],
    },
    requirements: [],
    schedule: { mode: "ASAP", timezone: "Asia/Kolkata" },
    compliance: { accepted: true, acceptedAt: new Date().toISOString() },
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  } as DeliveryDetailDto;
}

describe("first-live fixture match", () => {
  it("accepts moh70-chd22 parcel and coordinates", () => {
    expect(deliveryMatchesFirstLiveFixture(fixtureDelivery()).ok).toBe(true);
  });

  it("rejects wrong weight or dimensions", () => {
    const bad = fixtureDelivery({
      package: {
        ...fixtureDelivery().package!,
        weightKg: 2,
      },
    });
    expect(deliveryMatchesFirstLiveFixture(bad).ok).toBe(false);
  });

  it("resolves evidence PINs for moh70-chd22 coordinates", () => {
    const route = SHIPROCKET_FIRST_LIVE_ROUTE_MOH70_CHD22;
    const pins = knownFirstLiveRoutePostcodesForCoordinates(
      route.pickup.latitude,
      route.pickup.longitude,
      route.drop.latitude,
      route.drop.longitude,
    );
    expect(pins).toEqual({
      pickupPostcode: "160071",
      deliveryPostcode: "160022",
      pickupCity: route.pickup.city,
      pickupState: route.pickup.state,
      deliveryCity: route.drop.city,
      deliveryState: route.drop.state,
    });
    expect(
      knownFirstLiveRoutePostcodesForCoordinates(28.6, 77.2, 28.7, 77.1),
    ).toBeNull();
  });

  it("requires shiprocket postcodes in quote metadata", () => {
    expect(
      providerMetadataMatchesFirstLiveRoute({
        shiprocketPickupPostcode: "160071",
        shiprocketDeliveryPostcode: "160022",
      }).ok,
    ).toBe(true);
    expect(
      providerMetadataMatchesFirstLiveRoute({
        shiprocketPickupPostcode: "110001",
        shiprocketDeliveryPostcode: "160022",
      }).ok,
    ).toBe(false);
  });
});

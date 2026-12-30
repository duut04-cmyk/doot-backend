import type { AvailabilityResult } from "../../contracts/availability.js";
import type { NormalizedQuote } from "../../contracts/quote.js";
import type { NormalizedServiceabilityResult } from "../../contracts/serviceability.js";
import type { ServiceabilityRequest } from "../../contracts/serviceability.js";
import { ProviderAdapterError } from "../../contracts/provider-error.js";
import {
  GoogleGeocodingClient,
  googleGeocodingClient,
  requireCoordinates,
} from "../../../../infrastructure/geocoding/google-geocoding.client.js";
import {
  GeocodingValidationError,
  toGeocodingIneligibleError,
} from "../../../../infrastructure/geocoding/google-geocoding.errors.js";
import type { AdapterExecutionContext } from "../provider-adapter.types.js";
import { ProviderHttpClient } from "../provider-http-client.js";
import {
  ShiprocketAuthService,
  shiprocketAuthService,
} from "./shiprocket-auth.service.js";
import { shiprocketAuthenticatedReadRequest } from "./shiprocket-authenticated-http.util.js";
import { SHIPROCKET_JSON_READ_HEADERS } from "./shiprocket.constants.js";
import { buildHyperlocalServiceabilityPath } from "./shiprocket-hyperlocal.query.js";
import { parseShiprocketHyperlocalServiceability } from "./shiprocket-hyperlocal.parser.js";
import { knownFirstLiveRoutePostcodesForCoordinates } from "./shiprocket-controlled-first-live.fixture-match.js";
import { env } from "../../../../config/env.js";
import type { ParsedHyperlocalRateCandidate } from "./shiprocket.types.js";

export type ShiprocketHyperlocalFetchResult = {
  serviceability: NormalizedServiceabilityResult;
  availability: AvailabilityResult;
  candidates: Array<{
    quote: NormalizedQuote;
    providerMetadata: Record<string, unknown>;
  }>;
  warnings: string[];
  shiprocketHyperlocalRates: unknown[];
  pickupPostcode: string;
  deliveryPostcode: string;
  pickupCity: string | null;
  pickupState: string | null;
  deliveryCity: string | null;
  deliveryState: string | null;
};

function defaultUnknownAvailability(): AvailabilityResult {
  return {
    known: false,
    available: false,
    availableDriverCount: null,
    drivers: null,
    checkedAt: new Date().toISOString(),
    reason: "Driver availability not provided by Shiprocket hyperlocal",
  };
}

function toQuote(candidate: ParsedHyperlocalRateCandidate): NormalizedQuote {
  const now = new Date().toISOString();
  return {
    available: true,
    amount: { amount: candidate.amountInr, currency: "INR" },
    providerQuoteId: candidate.providerQuoteId,
    estimatedDeliveryAt: null,
    estimatedDeliveryMinutes: candidate.estimatedDeliveryMinutes,
    breakdown: null,
    quotedAt: now,
    reason: null,
  };
}

export class ShiprocketHyperlocalServiceabilityService {
  constructor(
    private readonly http: ProviderHttpClient = new ProviderHttpClient(),
    private readonly auth: ShiprocketAuthService = shiprocketAuthService,
    private readonly geocoding: GoogleGeocodingClient = googleGeocodingClient,
  ) {}

  async fetchRates(
    request: ServiceabilityRequest,
    ctx: AdapterExecutionContext,
  ): Promise<ShiprocketHyperlocalFetchResult> {
    const providerCode = ctx.config.providerCode;

    try {
      const pickupCoords = requireCoordinates(
        "Pickup",
        request.pickup.latitude,
        request.pickup.longitude,
      );
      const dropCoords = requireCoordinates(
        "Drop",
        request.drop.latitude,
        request.drop.longitude,
      );

      const fixturePins = knownFirstLiveRoutePostcodesForCoordinates(
        pickupCoords.latitude,
        pickupCoords.longitude,
        dropCoords.latitude,
        dropCoords.longitude,
      );

      const [pickupGeo, dropGeo] = fixturePins
        ? [
            {
              postalCode: fixturePins.pickupPostcode,
              formattedAddress: null,
              city: fixturePins.pickupCity,
              state: fixturePins.pickupState,
            },
            {
              postalCode: fixturePins.deliveryPostcode,
              formattedAddress: null,
              city: fixturePins.deliveryCity,
              state: fixturePins.deliveryState,
            },
          ]
        : await Promise.all([
            this.geocoding.reverseGeocode(
              pickupCoords.latitude,
              pickupCoords.longitude,
            ),
            this.geocoding.reverseGeocode(dropCoords.latitude, dropCoords.longitude),
          ]);

      const pickupPostcode = pickupGeo.postalCode;
      const deliveryPostcode = dropGeo.postalCode;
      const pickupCity = pickupGeo.city;
      const pickupState = pickupGeo.state;
      const deliveryCity = dropGeo.city;
      const deliveryState = dropGeo.state;

      const path = buildHyperlocalServiceabilityPath({
        pickupPostcode,
        deliveryPostcode,
        latFrom: pickupCoords.latitude,
        longFrom: pickupCoords.longitude,
        latTo: dropCoords.latitude,
        longTo: dropCoords.longitude,
        weightKg: request.package.weightKg,
        cod: "0",
      });

      const response = await shiprocketAuthenticatedReadRequest({
        http: this.http,
        auth: this.auth,
        config: ctx.config,
        requestId: ctx.requestId,
        operation: "checkServiceability",
        resourceLabel: "serviceability",
        allowErrorResponseBody: true,
        request: {
          method: "GET",
          path,
          headers: SHIPROCKET_JSON_READ_HEADERS,
        },
      });

      if (response.status === 498) {
        throw new ProviderAdapterError({
          providerCode,
          operation: "checkServiceability",
          category: "PROVIDER_SERVICE_UNAVAILABLE",
          safeMessage: "Shiprocket access was denied by edge infrastructure.",
          retryable: false,
          requestId: ctx.requestId,
        });
      }

      if (response.status === 401 || response.status === 403) {
        throw new ProviderAdapterError({
          providerCode,
          operation: "checkServiceability",
          category: "PROVIDER_AUTHENTICATION_ERROR",
          safeMessage: "Shiprocket serviceability authentication failed.",
          requestId: ctx.requestId,
        });
      }

      if (response.status >= 500) {
        throw new ProviderAdapterError({
          providerCode,
          operation: "checkServiceability",
          category: "PROVIDER_SERVICE_UNAVAILABLE",
          safeMessage: "Shiprocket serviceability is temporarily unavailable.",
          requestId: ctx.requestId,
        });
      }

      if (response.status >= 400) {
        throw new ProviderAdapterError({
          providerCode,
          operation: "checkServiceability",
          category: "PROVIDER_VALIDATION_ERROR",
          safeMessage: "Shiprocket rejected the serviceability request.",
          requestId: ctx.requestId,
        });
      }

      const parsed = parseShiprocketHyperlocalServiceability(response.data);
      if (parsed.malformed || !parsed.success) {
        throw new ProviderAdapterError({
          providerCode,
          operation: "checkServiceability",
          category: "PROVIDER_UNKNOWN_ERROR",
          safeMessage: "Shiprocket returned an unexpected serviceability response.",
          requestId: ctx.requestId,
        });
      }

      const checkedAt = new Date().toISOString();
      const serviceable = parsed.candidates.length > 0;
      const serviceability: NormalizedServiceabilityResult = {
        serviceable,
        providerReference: null,
        reason: serviceable
          ? null
          : (parsed.providerMessage ??
            "No hyperlocal couriers available for this route."),
        availableServices: [],
        checkedAt,
      };

      const billingEmail = env.SHIPROCKET_AUTH_EMAIL?.trim();
      const candidates = parsed.candidates.map((candidate) => ({
        quote: toQuote(candidate),
        providerMetadata: {
          shiprocketHyperlocalRate: candidate.raw,
          shiprocketCourierName: candidate.courierName,
          shiprocketPickupPostcode: pickupPostcode,
          shiprocketDeliveryPostcode: deliveryPostcode,
          ...(pickupCity ? { shiprocketPickupCity: pickupCity } : {}),
          ...(pickupState ? { shiprocketPickupState: pickupState } : {}),
          ...(deliveryCity ? { shiprocketDeliveryCity: deliveryCity } : {}),
          ...(deliveryState ? { shiprocketDeliveryState: deliveryState } : {}),
          ...(billingEmail ? { shiprocketBillingEmail: billingEmail } : {}),
        },
      }));

      return {
        serviceability,
        availability: defaultUnknownAvailability(),
        candidates,
        warnings: [],
        shiprocketHyperlocalRates: parsed.rawEntries,
        pickupPostcode,
        deliveryPostcode,
        pickupCity,
        pickupState,
        deliveryCity,
        deliveryState,
      };
    } catch (error) {
      if (error instanceof GeocodingValidationError) {
        throw toGeocodingIneligibleError(
          providerCode,
          error.safeMessage,
          ctx.requestId,
        );
      }
      throw error;
    }
  }
}

export const shiprocketHyperlocalServiceabilityService =
  new ShiprocketHyperlocalServiceabilityService();

import type { AdapterExecutionContext } from "../provider-adapter.types.js";
import { ProviderAdapterError } from "../../contracts/provider-error.js";
import { ProviderHttpClient } from "../provider-http-client.js";
import {
  SHIPROCKET_ADD_PICKUP_LOCATION_PATH,
  SHIPROCKET_JSON_READ_HEADERS,
  SHIPROCKET_PICKUP_LOCATIONS_PATH,
  SHIPROCKET_PROVIDER_CODE,
} from "./shiprocket.constants.js";
import {
  ShiprocketAuthService,
  shiprocketAuthService,
} from "./shiprocket-auth.service.js";
import { shiprocketAuthenticatedReadRequest } from "./shiprocket-authenticated-http.util.js";
import {
  assertShiprocketHttpErrorResponse,
  assertShiprocketReadHttpSuccess,
} from "./shiprocket-read-http.util.js";
import type { ShiprocketAddPickupLocationRequest } from "./shiprocket.types.js";
import {
  shiprocketAddPickupLocationRequestSchema,
  shiprocketPickupLocationRowSchema,
  shiprocketPickupLocationsResponseSchema,
} from "./shiprocket.types.js";

export type ShiprocketPickupLocationSummary = {
  id: string | null;
  pickupLocation: string;
  name: string | null;
  city: string | null;
  state: string | null;
  pinCode: string | null;
  country: string | null;
  raw: Record<string, unknown>;
};

function rowToSummary(
  row: Record<string, unknown>,
): ShiprocketPickupLocationSummary | null {
  const parsed = shiprocketPickupLocationRowSchema.safeParse(row);
  if (!parsed.success) {
    return null;
  }
  const nickname =
    parsed.data.pickup_location?.trim() || parsed.data.pickup_code?.trim() || "";
  if (!nickname) {
    return null;
  }
  const idRaw = parsed.data.id;
  const id =
    idRaw == null
      ? null
      : typeof idRaw === "number"
        ? String(idRaw)
        : String(idRaw).trim();
  const pin =
    parsed.data.pin_code == null
      ? null
      : typeof parsed.data.pin_code === "number"
        ? String(parsed.data.pin_code).padStart(6, "0")
        : String(parsed.data.pin_code).trim();

  return {
    id,
    pickupLocation: nickname,
    name: parsed.data.name?.trim() ?? null,
    city: parsed.data.city?.trim() ?? null,
    state: parsed.data.state?.trim() ?? null,
    pinCode: pin,
    country: parsed.data.country?.trim() ?? null,
    raw: row,
  };
}

function parsePickupLocationList(body: unknown): ShiprocketPickupLocationSummary[] {
  const parsed = shiprocketPickupLocationsResponseSchema.safeParse(body);
  const rows = parsed.success
    ? (parsed.data.data?.shipping_address ?? [])
    : Array.isArray(
          (body as { data?: { shipping_address?: unknown } })?.data?.shipping_address,
        )
      ? ((body as { data: { shipping_address: unknown[] } }).data
          .shipping_address as unknown[])
      : [];

  const summaries: ShiprocketPickupLocationSummary[] = [];
  for (const row of rows) {
    if (row && typeof row === "object") {
      const summary = rowToSummary(row as Record<string, unknown>);
      if (summary) {
        summaries.push(summary);
      }
    }
  }
  return summaries;
}

export class ShiprocketPickupSettingsService {
  constructor(
    private readonly http: ProviderHttpClient = new ProviderHttpClient(),
    private readonly auth: ShiprocketAuthService = shiprocketAuthService,
  ) {}

  async listPickupLocations(ctx: AdapterExecutionContext): Promise<{
    locations: ShiprocketPickupLocationSummary[];
    raw: unknown;
  }> {
    const response = await shiprocketAuthenticatedReadRequest({
      http: this.http,
      auth: this.auth,
      config: ctx.config,
      requestId: ctx.requestId,
      operation: "healthCheck",
      resourceLabel: "pickup-locations",
      allowErrorResponseBody: true,
      request: {
        method: "GET",
        path: SHIPROCKET_PICKUP_LOCATIONS_PATH,
        headers: SHIPROCKET_JSON_READ_HEADERS,
      },
    });

    assertShiprocketReadHttpSuccess({
      status: response.status,
      operation: "healthCheck",
      requestId: ctx.requestId,
      resourceLabel: "pickup-locations",
    });

    return {
      locations: parsePickupLocationList(response.data),
      raw: response.data,
    };
  }

  async addPickupLocation(
    ctx: AdapterExecutionContext,
    payload: ShiprocketAddPickupLocationRequest,
  ): Promise<{ raw: unknown; httpStatus: number }> {
    const validated = shiprocketAddPickupLocationRequestSchema.parse(payload);
    const body = {
      ...validated,
      phone:
        typeof validated.phone === "number"
          ? validated.phone
          : Number.parseInt(validated.phone, 10),
      pin_code:
        typeof validated.pin_code === "number"
          ? validated.pin_code
          : Number.parseInt(validated.pin_code, 10),
    };

    const token = await this.auth.getBearerToken({
      config: ctx.config,
      requestId: ctx.requestId,
    });

    const response = await this.http.request({
      config: ctx.config,
      operation: "healthCheck",
      requestId: ctx.requestId,
      request: {
        method: "POST",
        path: SHIPROCKET_ADD_PICKUP_LOCATION_PATH,
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
          accept: "application/json",
        },
        body,
      },
      allowErrorResponseBody: true,
    });

    if (response.status < 200 || response.status >= 300) {
      const safeMessage = formatShiprocketPickupMutationErrorMessage(response.data);
      if (response.status === 401 || response.status === 403) {
        assertShiprocketHttpErrorResponse({
          status: response.status,
          operation: "healthCheck",
          requestId: ctx.requestId,
          resourceLabel: "add-pickup-location",
        });
      }
      throw new ProviderAdapterError({
        providerCode: SHIPROCKET_PROVIDER_CODE,
        operation: "healthCheck",
        category:
          response.status >= 500
            ? "PROVIDER_SERVICE_UNAVAILABLE"
            : "PROVIDER_VALIDATION_ERROR",
        safeMessage,
        retryable: false,
        requestId: ctx.requestId,
        providerErrorCode: String(response.status),
      });
    }

    return { raw: response.data, httpStatus: response.status };
  }
}

export const shiprocketPickupSettingsService = new ShiprocketPickupSettingsService();

function formatShiprocketPickupMutationErrorMessage(body: unknown): string {
  if (body && typeof body === "object") {
    const row = body as Record<string, unknown>;
    const message = row.message;
    if (typeof message === "string" && message.trim().length > 0) {
      return `Shiprocket rejected add pickup location: ${message.trim().slice(0, 300)}`;
    }
    if (message && typeof message === "object") {
      const parts: string[] = [];
      for (const [key, value] of Object.entries(message as Record<string, unknown>)) {
        if (Array.isArray(value)) {
          parts.push(`${key}: ${value.map((v) => String(v)).join("; ")}`);
        } else if (typeof value === "string") {
          parts.push(`${key}: ${value}`);
        }
      }
      if (parts.length > 0) {
        return `Shiprocket rejected add pickup location: ${parts.join(" | ").slice(0, 500)}`;
      }
    }
  }
  return "Shiprocket rejected the add pickup location request.";
}

export function findPickupLocationByNickname(
  locations: ShiprocketPickupLocationSummary[],
  nickname: string,
): ShiprocketPickupLocationSummary | null {
  const target = nickname.trim().toUpperCase();
  return (
    locations.find((row) => row.pickupLocation.trim().toUpperCase() === target) ?? null
  );
}

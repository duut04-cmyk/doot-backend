import { writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { env } from "../../../../config/env.js";
import { redactProviderApiJson } from "../provider-api-redaction.js";
import type { AdapterExecutionContext } from "../provider-adapter.types.js";
import { SHIPROCKET_FIRST_LIVE_ROUTE_MOH70_CHD22 } from "./shiprocket-first-live-fixture.js";
import {
  findPickupLocationByNickname,
  shiprocketPickupSettingsService,
  type ShiprocketPickupLocationSummary,
} from "./shiprocket-pickup-settings.service.js";
import type { ShiprocketAddPickupLocationRequest } from "./shiprocket.types.js";
import { shiprocketAddPickupLocationRequestSchema } from "./shiprocket.types.js";

export const SHIPROCKET_CONTROLLED_PICKUP_NICKNAME = "DOOT MOHALI SECTOR 70";

export const SHIPROCKET_DEFAULT_MOHALI_PICKUP_ADDRESS = "Shop 1, Sector 70, Mohali";

export type RegisterMohaliPickupInput = {
  execute: boolean;
  contactName?: string;
  contactEmail?: string;
  contactPhone?: string;
  addressLine1?: string;
  requestId: string;
  reportsRoot?: string;
  runId: string;
};

export type RegisterMohaliPickupResult = {
  ok: boolean;
  created: boolean;
  alreadyExisted: boolean;
  pickupLocation: string;
  shiprocketLocationId: string | null;
  missingFields: string[];
  blockers: string[];
  listBeforeCount: number;
  listAfterCount: number | null;
  matchedLocation: ShiprocketPickupLocationSummary | null;
  redactedAddRequest: Record<string, unknown> | null;
  redactedAddResponse: unknown;
  redactedListAfter: unknown;
  evidenceDirectory: string | null;
  shiprocketPickupLocationEnvValue: string;
};

function redactPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 4) {
    return "[redacted]";
  }
  return `***${digits.slice(-4)}`;
}

export function redactAddPickupRequest(
  payload: ShiprocketAddPickupLocationRequest,
): Record<string, unknown> {
  return redactProviderApiJson({
    ...payload,
    phone:
      typeof payload.phone === "number"
        ? redactPhone(String(payload.phone))
        : redactPhone(payload.phone),
    email:
      typeof payload.email === "string"
        ? payload.email.replace(/^(.{2}).*(@.*)$/, "$1…$2")
        : payload.email,
  }) as Record<string, unknown>;
}

export function resolveMohaliPickupRegistrationPayload(input: {
  contactName?: string;
  contactEmail?: string;
  contactPhone?: string;
  addressLine1?: string;
}): { payload: ShiprocketAddPickupLocationRequest | null; missingFields: string[] } {
  const route = SHIPROCKET_FIRST_LIVE_ROUTE_MOH70_CHD22.pickup;
  const missing: string[] = [];

  const name =
    input.contactName?.trim() ||
    env.SHIPROCKET_PICKUP_REGISTER_CONTACT_NAME?.trim() ||
    env.APP_NAME?.trim();
  if (!name) {
    missing.push(
      "contact name (--contact-name or SHIPROCKET_PICKUP_REGISTER_CONTACT_NAME or APP_NAME)",
    );
  }

  const email = input.contactEmail?.trim() || env.SHIPROCKET_AUTH_EMAIL?.trim();
  if (!email) {
    missing.push("contact email (--contact-email or SHIPROCKET_AUTH_EMAIL)");
  }

  const phoneRaw =
    input.contactPhone?.trim() || env.SHIPROCKET_PICKUP_REGISTER_CONTACT_PHONE?.trim();
  if (!phoneRaw) {
    missing.push(
      "contact phone (--contact-phone or SHIPROCKET_PICKUP_REGISTER_CONTACT_PHONE)",
    );
  }

  const address =
    input.addressLine1?.trim() || SHIPROCKET_DEFAULT_MOHALI_PICKUP_ADDRESS;

  if (missing.length > 0) {
    return { payload: null, missingFields: missing };
  }

  const phoneDigits = phoneRaw!.replace(/\D/g, "").slice(-10);
  const candidate: ShiprocketAddPickupLocationRequest = {
    pickup_location: SHIPROCKET_CONTROLLED_PICKUP_NICKNAME,
    name: name!,
    email: email!,
    phone: phoneDigits,
    address,
    city: route.city,
    state: route.state,
    country: "India",
    pin_code: route.postalCode,
    lat: route.latitude,
    long: route.longitude,
  };

  const parsed = shiprocketAddPickupLocationRequestSchema.safeParse(candidate);
  if (!parsed.success) {
    return {
      payload: null,
      missingFields: parsed.error.issues.map(
        (issue) => `${issue.path.join(".")}: ${issue.message}`,
      ),
    };
  }

  return { payload: parsed.data, missingFields: [] };
}

async function writeEvidence(input: {
  reportsRoot: string;
  runId: string;
  report: Record<string, unknown>;
}): Promise<string> {
  const directory = join(
    input.reportsRoot,
    "shiprocket-pickup-registration",
    input.runId,
  );
  await mkdir(directory, { recursive: true });
  await writeFile(
    join(directory, "registration-report.json"),
    JSON.stringify(redactProviderApiJson(input.report), null, 2),
    "utf8",
  );
  return directory;
}

function redactLocationList(raw: unknown): unknown {
  return redactProviderApiJson(raw);
}

export async function registerMohaliSector70PickupLocation(input: {
  ctx: AdapterExecutionContext;
  registration: RegisterMohaliPickupInput;
}): Promise<RegisterMohaliPickupResult> {
  const blockers: string[] = [];
  if (!env.SHIPROCKET_ENABLED) {
    blockers.push("SHIPROCKET_ENABLED is false.");
  }

  const listBefore = await shiprocketPickupSettingsService.listPickupLocations(
    input.ctx,
  );
  const existing = findPickupLocationByNickname(
    listBefore.locations,
    SHIPROCKET_CONTROLLED_PICKUP_NICKNAME,
  );

  const { payload, missingFields } = resolveMohaliPickupRegistrationPayload({
    contactName: input.registration.contactName,
    contactEmail: input.registration.contactEmail,
    contactPhone: input.registration.contactPhone,
    addressLine1: input.registration.addressLine1,
  });

  const base: RegisterMohaliPickupResult = {
    ok: false,
    created: false,
    alreadyExisted: Boolean(existing),
    pickupLocation: SHIPROCKET_CONTROLLED_PICKUP_NICKNAME,
    shiprocketLocationId: existing?.id ?? null,
    missingFields,
    blockers,
    listBeforeCount: listBefore.locations.length,
    listAfterCount: null,
    matchedLocation: existing,
    redactedAddRequest: payload ? redactAddPickupRequest(payload) : null,
    redactedAddResponse: null,
    redactedListAfter: null,
    evidenceDirectory: null,
    shiprocketPickupLocationEnvValue: SHIPROCKET_CONTROLLED_PICKUP_NICKNAME,
  };

  if (existing) {
    base.ok = true;
    const reportsRoot =
      input.registration.reportsRoot ?? join(process.cwd(), "reports");
    base.evidenceDirectory = await writeEvidence({
      reportsRoot,
      runId: input.registration.runId,
      report: {
        ...base,
        note: "Location already registered; no POST performed.",
        listBefore: redactLocationList(listBefore.raw),
      },
    });
    return base;
  }

  if (missingFields.length > 0) {
    blockers.push("Required pickup registration contact fields are missing.");
    base.blockers = blockers;
    return base;
  }

  if (blockers.length > 0) {
    base.blockers = blockers;
    return base;
  }

  if (!input.registration.execute) {
    blockers.push("Dry-run only; pass --execute to POST addpickup once.");
    base.blockers = blockers;
    return base;
  }

  if (!payload) {
    blockers.push("Pickup payload could not be built.");
    base.blockers = blockers;
    return base;
  }

  let addResponse: unknown;
  try {
    const added = await shiprocketPickupSettingsService.addPickupLocation(
      input.ctx,
      payload,
    );
    addResponse = added.raw;
    base.redactedAddResponse = redactProviderApiJson(addResponse);
    base.created = true;
  } catch (error) {
    blockers.push(
      error instanceof Error ? error.message : "Shiprocket add pickup location failed.",
    );
    base.blockers = blockers;
    const reportsRoot =
      input.registration.reportsRoot ?? join(process.cwd(), "reports");
    base.evidenceDirectory = await writeEvidence({
      reportsRoot,
      runId: input.registration.runId,
      report: {
        ...base,
        listBefore: redactLocationList(listBefore.raw),
        addFailed: true,
      },
    });
    return base;
  }

  const listAfter = await shiprocketPickupSettingsService.listPickupLocations(
    input.ctx,
  );
  const matched = findPickupLocationByNickname(
    listAfter.locations,
    SHIPROCKET_CONTROLLED_PICKUP_NICKNAME,
  );
  base.listAfterCount = listAfter.locations.length;
  base.redactedListAfter = redactLocationList(listAfter.raw);
  base.matchedLocation = matched;
  base.shiprocketLocationId = matched?.id ?? null;
  base.ok = Boolean(matched);
  if (!matched) {
    blockers.push(
      "POST succeeded but GET pickup list does not yet show the expected nickname.",
    );
    base.blockers = blockers;
  }

  const reportsRoot = input.registration.reportsRoot ?? join(process.cwd(), "reports");
  base.evidenceDirectory = await writeEvidence({
    reportsRoot,
    runId: input.registration.runId,
    report: {
      ...base,
      listBefore: redactLocationList(listBefore.raw),
    },
  });

  return base;
}

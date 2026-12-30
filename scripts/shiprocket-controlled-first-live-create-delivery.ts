#!/usr/bin/env tsx
/**
 * Create one moh70→chd22 delivery via POST /api/v1/deliveries (customer API).
 * Idempotent via fixed Idempotency-Key. Does not orchestrate, book, or pay.
 */
/* eslint-disable no-console -- CLI output */
import { config as loadDotenv } from "dotenv";
import { resolve } from "node:path";
import { PrismaClient } from "@prisma/client";
import { generateAccessToken, hashPassword } from "../src/modules/auth/auth.crypto.js";
import { deliveryMatchesFirstLiveFixture } from "../src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live.fixture-match.js";
import { SHIPROCKET_FIRST_LIVE_ROUTE_MOH70_CHD22 } from "../src/modules/provider/adapters/shiprocket/shiprocket-first-live-fixture.js";
import type { DeliveryDetailDto } from "../src/modules/delivery/delivery.types.js";

loadDotenv({ path: resolve(process.cwd(), ".env"), override: false });

const API_BASE = (
  process.env.API_BASE_URL ?? `http://localhost:${process.env.PORT ?? "5000"}/api/v1`
).replace(/\/+$/, "");
const IDEMPOTENCY_KEY =
  process.env.SHIPROCKET_DEDICATED_TEST_DELIVERY_IDEMPOTENCY_KEY?.trim() ||
  "shiprocket-controlled-first-live-moh70-chd22";
const CUSTOMER_EMAIL = "shiprocket-first-live@doot.test";
const route = SHIPROCKET_FIRST_LIVE_ROUTE_MOH70_CHD22;

async function ensureHarnessUser(prisma: PrismaClient, email: string) {
  if (!email.endsWith("@doot.test")) {
    throw new Error("Harness customer must use @doot.test email.");
  }
  const passwordHash = await hashPassword("ShiprocketFirstLiveTest1!");
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    await prisma.user.update({
      where: { id: existing.id },
      data: {
        passwordHash,
        emailVerified: true,
        status: "ACTIVE",
        role: "CUSTOMER",
        name: "Shiprocket First Live Harness",
        phoneCountryCode: "+91",
        phoneNumber: "9876500299",
      },
    });
    return existing.id;
  }
  const created = await prisma.user.create({
    data: {
      name: "Shiprocket First Live Harness",
      email,
      passwordHash,
      emailVerified: true,
      status: "ACTIVE",
      role: "CUSTOMER",
      phoneCountryCode: "+91",
      phoneNumber: "9876500299",
    },
    select: { id: true },
  });
  return created.id;
}

async function api(
  path: string,
  options: {
    method?: string;
    token?: string;
    body?: unknown;
    idempotencyKey?: string;
  } = {},
) {
  const headers: Record<string, string> = {
    Accept: "application/json",
    "Content-Type": "application/json",
  };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  if (options.idempotencyKey) headers["Idempotency-Key"] = options.idempotencyKey;
  const res = await fetch(`${API_BASE}${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const text = await res.text();
  let json: unknown = null;
  if (text) {
    try {
      json = JSON.parse(text) as unknown;
    } catch {
      json = { raw: text };
    }
  }
  return { status: res.status, json };
}

async function main() {
  const createBody = {
    pickup: {
      addressText: route.pickup.addressText,
      contactName: "Doot Moh70 Pickup Test",
      contactPhone: { countryCode: "+91", number: "9876500200" },
      instructions:
        "Controlled first-live — Shiprocket pickup label DOOT MOHALI SECTOR 70 (booking later)",
      latitude: route.pickup.latitude,
      longitude: route.pickup.longitude,
    },
    drop: {
      addressText: route.drop.addressText,
      contactName: "Doot Chd22 Drop Test",
      contactPhone: { countryCode: "+91", number: "9876500201" },
      instructions: null,
      latitude: route.drop.latitude,
      longitude: route.drop.longitude,
    },
    package: {
      packageType: route.parcel.packageType,
      description: "Controlled Shiprocket first-live test parcel (moh70-chd22)",
      weightKg: route.parcel.weightKg,
      lengthCm: route.parcel.lengthCm,
      widthCm: route.parcel.widthCm,
      heightCm: route.parcel.heightCm,
      quantity: route.parcel.quantity,
      photos: [],
    },
    requirements: [],
    specialInstructions: "shiprocket-controlled-first-live-moh70-chd22",
    schedule: { mode: "ASAP", timezone: "Asia/Kolkata" },
    compliance: { accepted: true },
  };

  const healthBase = API_BASE.replace(/\/api\/v1$/, "");
  const health = await fetch(`${healthBase}/health`);
  if (!health.ok) {
    console.error(
      JSON.stringify(
        { ok: false, error: "API health check failed", status: health.status },
        null,
        2,
      ),
    );
    process.exit(1);
  }

  const prisma = new PrismaClient();
  try {
    const customerId = await ensureHarnessUser(prisma, CUSTOMER_EMAIL);
    const token = generateAccessToken(customerId);

    const created = await api("/deliveries", {
      method: "POST",
      token,
      body: createBody,
      idempotencyKey: IDEMPOTENCY_KEY,
    });

    if (created.status !== 201 && created.status !== 200) {
      console.error(
        JSON.stringify(
          { ok: false, stage: "create", status: created.status, body: created.json },
          null,
          2,
        ),
      );
      process.exit(1);
    }

    const deliveryId = (created.json as { data?: { id?: string } })?.data?.id;
    if (!deliveryId) {
      console.error(
        JSON.stringify(
          { ok: false, error: "No delivery id in response", body: created.json },
          null,
          2,
        ),
      );
      process.exit(1);
    }

    const detail = await api(`/deliveries/${deliveryId}`, { token });
    const data = (detail.json as { data?: DeliveryDetailDto })?.data;
    const fixtureMatch = data
      ? deliveryMatchesFirstLiveFixture(data)
      : { ok: false, reasons: ["No detail"] };

    const [orchCount, paymentCount, bookingCount] = await Promise.all([
      prisma.orchestrationRequest.count({ where: { deliveryId } }),
      prisma.payment.count({ where: { deliveryId } }),
      prisma.providerBooking.count({ where: { deliveryId } }),
    ]);

    console.log(
      JSON.stringify(
        {
          ok: true,
          deliveryId,
          api: "POST /api/v1/deliveries",
          apiBase: API_BASE,
          createHttpStatus: created.status,
          idempotencyKey: IDEMPOTENCY_KEY,
          customerEmail: CUSTOMER_EMAIL,
          status: data?.status ?? null,
          reference: data?.reference ?? null,
          fixtureMatch,
          package: data?.package
            ? {
                packageType: data.package.packageType,
                weightKg: data.package.weightKg,
                lengthCm: data.package.lengthCm,
                widthCm: data.package.widthCm,
                heightCm: data.package.heightCm,
                quantity: data.package.quantity,
              }
            : null,
          sideEffects: {
            orchestrationRequests: orchCount,
            payments: paymentCount,
            providerBookings: bookingCount,
            shiprocketHttpFromThisScript: false,
          },
          controlledSelectionCreated: false,
          nextCommand: `npm run verify:shiprocket-controlled-first-live-orchestrate -- --delivery-id '${deliveryId}' --validate-only`,
        },
        null,
        2,
      ),
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(
    JSON.stringify(
      { ok: false, message: error instanceof Error ? error.message : String(error) },
      null,
      2,
    ),
  );
  process.exit(1);
});

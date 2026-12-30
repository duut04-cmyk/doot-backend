import type { PrismaClient } from "@prisma/client";
import {
  deliveryRepository,
  toDeliveryDetailDto,
} from "../../../delivery/delivery.repository.js";
import { deliveryMatchesFirstLiveFixture } from "./shiprocket-controlled-first-live.fixture-match.js";

export type ShiprocketDedicatedTestCleanupInput = {
  deliveryId?: string;
};

export type ShiprocketDedicatedTestCleanupFinding = {
  code: string;
  severity: "blocker" | "warning" | "info";
  message: string;
};

export type ShiprocketDedicatedTestCleanupReport = {
  ok: boolean;
  deliveryId: string | null;
  findings: ShiprocketDedicatedTestCleanupFinding[];
  safeToResetDatabase: boolean;
};

const OPEN_PROVIDER_BOOKING = new Set(["PENDING", "BOOKING", "UNKNOWN"]);

export async function assessShiprocketDedicatedTestCleanup(
  prisma: PrismaClient,
  input: ShiprocketDedicatedTestCleanupInput = {},
): Promise<ShiprocketDedicatedTestCleanupReport> {
  const findings: ShiprocketDedicatedTestCleanupFinding[] = [];
  const deliveryId = input.deliveryId?.trim() || null;

  if (!deliveryId) {
    findings.push({
      code: "DELIVERY_ID_OPTIONAL",
      severity: "info",
      message:
        "Pass --delivery-id to assess a specific fixture delivery before DB reset or row cleanup.",
    });
    return { ok: true, deliveryId: null, findings, safeToResetDatabase: false };
  }

  const deliveryRecord = await deliveryRepository.findById(deliveryId);

  if (!deliveryRecord) {
    findings.push({
      code: "DELIVERY_NOT_FOUND",
      severity: "blocker",
      message: "Delivery not found.",
    });
    return { ok: false, deliveryId, findings, safeToResetDatabase: false };
  }

  const delivery = toDeliveryDetailDto(deliveryRecord);
  const fixtureMatch = deliveryMatchesFirstLiveFixture(delivery);
  if (!fixtureMatch.ok) {
    findings.push({
      code: "NOT_FIRST_LIVE_FIXTURE",
      severity: "warning",
      message:
        "Delivery does not match the Moh70→Chd22 first-live fixture; reconcile Shiprocket externally before deleting rows.",
    });
  }

  const payment = await prisma.payment.findFirst({
    where: { deliveryId },
    orderBy: { createdAt: "desc" },
  });

  if (payment) {
    if (!payment.isOperatorFinanceTest) {
      findings.push({
        code: "PAYMENT_NOT_OPERATOR_TEST",
        severity: "blocker",
        message:
          "Payment is not flagged isOperatorFinanceTest; do not delete until finance scope is confirmed.",
      });
    }
    if (payment.status === "PAID" && deliveryRecord.status !== "CANCELLED") {
      findings.push({
        code: "PAID_NOT_CANCELLED",
        severity: "warning",
        message:
          "Delivery is PAID but not cancelled; cancel at Shiprocket (verify:shiprocket-live-lifecycle cancel phase) before DB reset.",
      });
    }
  }

  const bookings = await prisma.providerBooking.findMany({
    where: { deliveryId },
    orderBy: { attemptNumber: "desc" },
    take: 5,
  });

  for (const booking of bookings) {
    if (OPEN_PROVIDER_BOOKING.has(booking.status)) {
      findings.push({
        code: "PROVIDER_BOOKING_OPEN",
        severity: "blocker",
        message: `ProviderBooking ${booking.id} status=${booking.status}; reconcile or cancel at Shiprocket before DB cleanup.`,
      });
    }
    if (booking.status === "BOOKED" && deliveryRecord.status !== "CANCELLED") {
      findings.push({
        code: "BOOKED_NOT_CANCELLED",
        severity: "blocker",
        message: `ProviderBooking is BOOKED (order ${booking.providerOrderId ?? "unknown"}); cancel at provider before removing DB rows.`,
      });
    }
  }

  const webhookCount = await prisma.providerWebhookEvent.count({
    where: { deliveryId },
  });

  if (webhookCount > 0) {
    findings.push({
      code: "WEBHOOK_EVENTS_PRESENT",
      severity: "info",
      message: `${webhookCount} ProviderWebhookEvent row(s) reference this delivery; safe to delete only after provider cancel is confirmed.`,
    });
  }

  const hasBlocker = findings.some((f) => f.severity === "blocker");
  const safeToResetDatabase = !hasBlocker && deliveryId !== null;

  findings.push({
    code: "SHIPROCKET_EXTERNAL_STATE",
    severity: "info",
    message:
      "Shiprocket may retain order history after cancel; DB reset does not remove external records.",
  });

  return {
    ok: !hasBlocker,
    deliveryId,
    findings,
    safeToResetDatabase,
  };
}

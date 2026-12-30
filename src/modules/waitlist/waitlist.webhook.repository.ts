import type { Prisma, WaitlistConfirmationDeliveryStatus } from "@prisma/client";
import { getPrismaClient } from "../../config/database.js";
export const WAITLIST_RESEND_EVENT_DELIVERY_STATUS: Record<
  string,
  WaitlistConfirmationDeliveryStatus
> = {
  "email.sent": "ACCEPTED",
  "email.delivered": "DELIVERED",
  "email.delivery_delayed": "DELIVERY_DELAYED",
  "email.bounced": "BOUNCED",
  "email.complained": "COMPLAINED",
  "email.failed": "FAILED",
  "email.suppressed": "SUPPRESSED",
};

export type IngestWaitlistConfirmationDeliveryEventInput = {
  svixId: string;
  eventType: string;
  providerEmailId: string | null;
  occurredAt: Date;
  deliveryStatus: WaitlistConfirmationDeliveryStatus;
};

export type IngestWaitlistConfirmationDeliveryEventResult = {
  duplicate: boolean;
  applied: boolean;
  registrationId: string | null;
  deliveryStatus: WaitlistConfirmationDeliveryStatus | null;
};

const DELIVERY_STATUS_RANK: Record<WaitlistConfirmationDeliveryStatus, number> = {
  UNKNOWN: 0,
  ACCEPTED: 1,
  DELIVERY_DELAYED: 2,
  DELIVERED: 3,
  FAILED: 4,
  BOUNCED: 5,
  COMPLAINED: 6,
  SUPPRESSED: 7,
};

type DeliveryStateRow = {
  confirmationEmailDeliveryStatus: WaitlistConfirmationDeliveryStatus;
  confirmationEmailLastDeliveryEventAt: Date | null;
  confirmationEmailDeliveredAt: Date | null;
};

function isUniqueError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

function isNewerDeliveryEvent(
  row: DeliveryStateRow,
  incomingStatus: WaitlistConfirmationDeliveryStatus,
  occurredAt: Date,
): boolean {
  const lastAt = row.confirmationEmailLastDeliveryEventAt;
  const occurredAtMs = occurredAt.getTime();
  return (
    !lastAt ||
    occurredAtMs > lastAt.getTime() ||
    (occurredAtMs === lastAt.getTime() &&
      DELIVERY_STATUS_RANK[incomingStatus] >
        DELIVERY_STATUS_RANK[row.confirmationEmailDeliveryStatus])
  );
}

async function applyDeliveryStatusToRegistrationTx(
  tx: Prisma.TransactionClient,
  registrationId: string,
  deliveryStatus: WaitlistConfirmationDeliveryStatus,
  occurredAt: Date,
): Promise<{
  applied: boolean;
  currentStatus: WaitlistConfirmationDeliveryStatus;
}> {
  const row = await tx.waitlistRegistration.findUniqueOrThrow({
    where: { id: registrationId },
    select: {
      confirmationEmailDeliveryStatus: true,
      confirmationEmailLastDeliveryEventAt: true,
      confirmationEmailDeliveredAt: true,
    },
  });
  const isNewer = isNewerDeliveryEvent(row, deliveryStatus, occurredAt);
  if (isNewer) {
    await tx.waitlistRegistration.update({
      where: { id: registrationId },
      data: {
        confirmationEmailDeliveryStatus: deliveryStatus,
        confirmationEmailLastDeliveryEventAt: occurredAt,
        ...(deliveryStatus === "DELIVERED"
          ? { confirmationEmailDeliveredAt: occurredAt }
          : {}),
      },
    });
  }
  return {
    applied: isNewer,
    currentStatus: row.confirmationEmailDeliveryStatus,
  };
}

export async function ingestWaitlistConfirmationDeliveryEvent(
  input: IngestWaitlistConfirmationDeliveryEventInput,
): Promise<IngestWaitlistConfirmationDeliveryEventResult> {
  const prisma = getPrismaClient();
  try {
    return await prisma.$transaction(async (tx) => {
      const event = await tx.waitlistConfirmationDeliveryEvent.create({
        data: {
          svixId: input.svixId,
          eventType: input.eventType,
          providerEmailId: input.providerEmailId,
          occurredAt: input.occurredAt,
          applied: false,
        },
      });

      if (!input.providerEmailId) {
        return {
          duplicate: false,
          applied: false,
          registrationId: null,
          deliveryStatus: null,
        };
      }

      const lockedRows = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id
        FROM "WaitlistRegistration"
        WHERE "confirmationEmailProviderMessageId" = ${input.providerEmailId}
        ORDER BY "createdAt" ASC
        LIMIT 1
        FOR UPDATE
      `;
      const registrationId = lockedRows[0]?.id ?? null;
      if (!registrationId) {
        return {
          duplicate: false,
          applied: false,
          registrationId: null,
          deliveryStatus: null,
        };
      }

      const result = await applyDeliveryStatusToRegistrationTx(
        tx,
        registrationId,
        input.deliveryStatus,
        input.occurredAt,
      );
      await tx.waitlistConfirmationDeliveryEvent.update({
        where: { id: event.id },
        data: {
          registrationId,
          applied: result.applied,
          resultingDeliveryStatus: result.applied ? input.deliveryStatus : null,
        },
      });
      return {
        duplicate: false,
        applied: result.applied,
        registrationId,
        deliveryStatus: result.applied ? input.deliveryStatus : result.currentStatus,
      };
    });
  } catch (error) {
    if (isUniqueError(error)) {
      return {
        duplicate: true,
        applied: false,
        registrationId: null,
        deliveryStatus: null,
      };
    }
    throw error;
  }
}

/**
 * Links and applies retained unmatched delivery events for a registration once
 * its provider message ID is persisted. Events are applied in occurrence order
 * so the existing timestamp/rank ordering rules still prevent older events from
 * overwriting newer valid delivery state.
 */
export async function reconcileUnmatchedWaitlistDeliveryEventsForRegistration(
  tx: Prisma.TransactionClient,
  registrationId: string,
  providerEmailId: string,
): Promise<number> {
  const events = await tx.waitlistConfirmationDeliveryEvent.findMany({
    where: {
      providerEmailId,
      registrationId: null,
    },
    orderBy: [{ occurredAt: "asc" }, { receivedAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      eventType: true,
      occurredAt: true,
    },
  });

  let linked = 0;
  for (const event of events) {
    const deliveryStatus = WAITLIST_RESEND_EVENT_DELIVERY_STATUS[event.eventType];
    if (!deliveryStatus) continue;
    const result = await applyDeliveryStatusToRegistrationTx(
      tx,
      registrationId,
      deliveryStatus,
      event.occurredAt,
    );
    await tx.waitlistConfirmationDeliveryEvent.update({
      where: { id: event.id },
      data: {
        registrationId,
        applied: result.applied,
        resultingDeliveryStatus: result.applied ? deliveryStatus : null,
      },
    });
    linked += 1;
  }
  return linked;
}

-- Phase 19K-C: confirmation worker activation safety remediation.
-- Adds reconciliation audit history, delivery-event tracking, rollout claim
-- accounting, first-submission/payload identity metadata, and delivery state.

-- CreateEnum
CREATE TYPE "WaitlistConfirmationDeliveryStatus" AS ENUM (
    'UNKNOWN',
    'ACCEPTED',
    'DELIVERED',
    'DELIVERY_DELAYED',
    'BOUNCED',
    'COMPLAINED',
    'SUPPRESSED',
    'FAILED'
);

-- CreateEnum
CREATE TYPE "WaitlistConfirmationReconciliationAction" AS ENUM (
    'CONFIRM_PROVIDER_ACCEPTED',
    'CONFIRM_NOT_ACCEPTED',
    'KEEP_BLOCKED'
);

-- AlterTable
ALTER TABLE "WaitlistRegistration"
    ADD COLUMN "confirmationEmailFirstSubmittedAt" TIMESTAMP(3),
    ADD COLUMN "confirmationEmailPayloadFingerprint" TEXT,
    ADD COLUMN "confirmationEmailDeliveryStatus" "WaitlistConfirmationDeliveryStatus" NOT NULL DEFAULT 'UNKNOWN',
    ADD COLUMN "confirmationEmailLastDeliveryEventAt" TIMESTAMP(3),
    ADD COLUMN "confirmationEmailDeliveredAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "WaitlistConfirmationReconciliationEvent" (
    "id" UUID NOT NULL,
    "registrationId" UUID NOT NULL,
    "action" "WaitlistConfirmationReconciliationAction" NOT NULL,
    "actorUserId" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "previousStatus" "WaitlistEmailDeliveryStatus" NOT NULL,
    "previousErrorCode" TEXT,
    "providerMessageId" TEXT,
    "resultingStatus" "WaitlistEmailDeliveryStatus" NOT NULL,
    "resultingErrorCode" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WaitlistConfirmationReconciliationEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WaitlistConfirmationDeliveryEvent" (
    "id" UUID NOT NULL,
    "svixId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "providerEmailId" TEXT,
    "registrationId" UUID,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "applied" BOOLEAN NOT NULL DEFAULT false,
    "resultingDeliveryStatus" "WaitlistConfirmationDeliveryStatus",

    CONSTRAINT "WaitlistConfirmationDeliveryEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WaitlistConfirmationRolloutClaim" (
    "id" UUID NOT NULL,
    "rolloutKey" TEXT NOT NULL,
    "registrationId" UUID NOT NULL,
    "claimedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WaitlistConfirmationRolloutClaim_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "WaitlistRegistration_confirmationEmailProviderMessageId_idx"
    ON "WaitlistRegistration"("confirmationEmailProviderMessageId");
CREATE INDEX "WaitlistRegistration_confirmationEmailFirstSubmittedAt_idx"
    ON "WaitlistRegistration"("confirmationEmailFirstSubmittedAt");

-- CreateIndex
CREATE INDEX "WaitlistConfirmationReconciliationEvent_registrationId_createdAt_idx"
    ON "WaitlistConfirmationReconciliationEvent"("registrationId", "createdAt");
CREATE INDEX "WaitlistConfirmationReconciliationEvent_actorUserId_createdAt_idx"
    ON "WaitlistConfirmationReconciliationEvent"("actorUserId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "WaitlistConfirmationDeliveryEvent_svixId_key"
    ON "WaitlistConfirmationDeliveryEvent"("svixId");
CREATE INDEX "WaitlistConfirmationDeliveryEvent_providerEmailId_idx"
    ON "WaitlistConfirmationDeliveryEvent"("providerEmailId");
CREATE INDEX "WaitlistConfirmationDeliveryEvent_registrationId_occurredAt_idx"
    ON "WaitlistConfirmationDeliveryEvent"("registrationId", "occurredAt");
CREATE INDEX "WaitlistConfirmationDeliveryEvent_eventType_idx"
    ON "WaitlistConfirmationDeliveryEvent"("eventType");

-- CreateIndex
CREATE UNIQUE INDEX "WaitlistConfirmationRolloutClaim_registrationId_key"
    ON "WaitlistConfirmationRolloutClaim"("registrationId");
CREATE UNIQUE INDEX "WaitlistConfirmationRolloutClaim_rolloutKey_registrationId_key"
    ON "WaitlistConfirmationRolloutClaim"("rolloutKey", "registrationId");
CREATE INDEX "WaitlistConfirmationRolloutClaim_rolloutKey_claimedAt_idx"
    ON "WaitlistConfirmationRolloutClaim"("rolloutKey", "claimedAt");

-- AddForeignKey
ALTER TABLE "WaitlistConfirmationReconciliationEvent"
    ADD CONSTRAINT "WaitlistConfirmationReconciliationEvent_registrationId_fkey"
    FOREIGN KEY ("registrationId") REFERENCES "WaitlistRegistration"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WaitlistConfirmationDeliveryEvent"
    ADD CONSTRAINT "WaitlistConfirmationDeliveryEvent_registrationId_fkey"
    FOREIGN KEY ("registrationId") REFERENCES "WaitlistRegistration"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WaitlistConfirmationRolloutClaim"
    ADD CONSTRAINT "WaitlistConfirmationRolloutClaim_registrationId_fkey"
    FOREIGN KEY ("registrationId") REFERENCES "WaitlistRegistration"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

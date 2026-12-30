-- CreateEnum
CREATE TYPE "ProviderApiCallOutcome" AS ENUM ('success', 'http_error', 'timeout', 'network_error', 'parse_error');

-- CreateEnum
CREATE TYPE "TrackingPublicationStatus" AS ENUM ('PUBLISHED', 'SKIPPED_NOT_CONFIGURED', 'FAILED');

-- CreateTable
CREATE TABLE "ProviderApiCall" (
    "id" UUID NOT NULL,
    "providerCode" TEXT NOT NULL,
    "operation" TEXT NOT NULL,
    "httpMethod" TEXT NOT NULL,
    "endpointPath" TEXT NOT NULL,
    "requestPayload" JSONB,
    "responsePayload" JSONB,
    "httpStatus" INTEGER,
    "outcome" "ProviderApiCallOutcome" NOT NULL,
    "success" BOOLEAN NOT NULL,
    "errorCategory" TEXT,
    "safeErrorMessage" TEXT,
    "durationMs" INTEGER NOT NULL,
    "correlationId" TEXT NOT NULL,
    "deliveryId" UUID,
    "providerOrderId" TEXT,
    "providerShipmentId" TEXT,
    "providerAwb" TEXT,
    "auditPersisted" BOOLEAN NOT NULL DEFAULT true,
    "auditPersistError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProviderApiCall_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrackingPublicationEvent" (
    "id" UUID NOT NULL,
    "deliveryId" UUID NOT NULL,
    "trackingPointId" UUID,
    "providerWebhookEventId" UUID,
    "channel" TEXT NOT NULL,
    "status" "TrackingPublicationStatus" NOT NULL,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TrackingPublicationEvent_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "ProviderWebhookEvent" ADD COLUMN     "deliveryId" UUID,
ADD COLUMN     "correlationId" TEXT,
ADD COLUMN     "processingAttempts" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX "ProviderApiCall_providerCode_idx" ON "ProviderApiCall"("providerCode");

-- CreateIndex
CREATE INDEX "ProviderApiCall_correlationId_idx" ON "ProviderApiCall"("correlationId");

-- CreateIndex
CREATE INDEX "ProviderApiCall_deliveryId_idx" ON "ProviderApiCall"("deliveryId");

-- CreateIndex
CREATE INDEX "ProviderApiCall_providerOrderId_idx" ON "ProviderApiCall"("providerOrderId");

-- CreateIndex
CREATE INDEX "ProviderApiCall_createdAt_idx" ON "ProviderApiCall"("createdAt");

-- CreateIndex
CREATE INDEX "ProviderApiCall_operation_idx" ON "ProviderApiCall"("operation");

-- CreateIndex
CREATE INDEX "ProviderWebhookEvent_deliveryId_idx" ON "ProviderWebhookEvent"("deliveryId");

-- CreateIndex
CREATE INDEX "TrackingPublicationEvent_deliveryId_idx" ON "TrackingPublicationEvent"("deliveryId");

-- CreateIndex
CREATE INDEX "TrackingPublicationEvent_createdAt_idx" ON "TrackingPublicationEvent"("createdAt");
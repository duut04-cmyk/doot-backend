-- CreateEnum
CREATE TYPE "WaitlistRegistrationStatus" AS ENUM ('REGISTERED', 'UNSUBSCRIBED');

-- CreateEnum
CREATE TYPE "WaitlistEligibilityStatus" AS ENUM ('ELIGIBLE', 'INELIGIBLE');

-- CreateEnum
CREATE TYPE "WaitlistEmailDeliveryStatus" AS ENUM ('PENDING', 'SENDING', 'SENT', 'FAILED');

-- CreateEnum
CREATE TYPE "LaunchCampaignStatus" AS ENUM ('QUEUED', 'RUNNING', 'COMPLETED', 'COMPLETED_WITH_FAILURES', 'FAILED');

-- CreateTable
CREATE TABLE "WaitlistRegistration" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'WAITLIST_PAGE',
    "status" "WaitlistRegistrationStatus" NOT NULL DEFAULT 'REGISTERED',
    "eligibilityStatus" "WaitlistEligibilityStatus" NOT NULL,
    "registeredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "promotionStartsAt" TIMESTAMP(3) NOT NULL,
    "promotionEndsAt" TIMESTAMP(3) NOT NULL,
    "confirmationEmailStatus" "WaitlistEmailDeliveryStatus" NOT NULL DEFAULT 'PENDING',
    "confirmationEmailAttempts" INTEGER NOT NULL DEFAULT 0,
    "confirmationEmailLastAttemptAt" TIMESTAMP(3),
    "confirmationEmailSentAt" TIMESTAMP(3),
    "confirmationEmailNextAttemptAt" TIMESTAMP(3),
    "confirmationEmailErrorCode" TEXT,
    "confirmationEmailErrorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WaitlistRegistration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LaunchCampaign" (
    "id" UUID NOT NULL,
    "campaignKey" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "announcement" TEXT NOT NULL DEFAULT 'LAUNCH_AND_NEW_YEAR',
    "status" "LaunchCampaignStatus" NOT NULL DEFAULT 'QUEUED',
    "createdByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LaunchCampaign_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LaunchCampaignRecipient" (
    "id" UUID NOT NULL,
    "campaignId" UUID NOT NULL,
    "waitlistRegistrationId" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "status" "WaitlistEmailDeliveryStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3),
    "lastAttemptAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "claimToken" TEXT,
    "lockedUntil" TIMESTAMP(3),
    "providerMessageId" TEXT,
    "failureCode" TEXT,
    "failureMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LaunchCampaignRecipient_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WaitlistRegistration_email_key" ON "WaitlistRegistration"("email");

-- CreateIndex
CREATE INDEX "WaitlistRegistration_eligibilityStatus_idx" ON "WaitlistRegistration"("eligibilityStatus");

-- CreateIndex
CREATE INDEX "WaitlistRegistration_status_idx" ON "WaitlistRegistration"("status");

-- CreateIndex
CREATE INDEX "WaitlistRegistration_registeredAt_idx" ON "WaitlistRegistration"("registeredAt");

-- CreateIndex
CREATE INDEX "WaitlistRegistration_confirmationEmailStatus_confirmationEm_idx" ON "WaitlistRegistration"("confirmationEmailStatus", "confirmationEmailNextAttemptAt");

-- CreateIndex
CREATE UNIQUE INDEX "LaunchCampaign_campaignKey_key" ON "LaunchCampaign"("campaignKey");

-- CreateIndex
CREATE INDEX "LaunchCampaign_status_idx" ON "LaunchCampaign"("status");

-- CreateIndex
CREATE INDEX "LaunchCampaign_createdAt_idx" ON "LaunchCampaign"("createdAt");

-- CreateIndex
CREATE INDEX "LaunchCampaignRecipient_status_nextAttemptAt_idx" ON "LaunchCampaignRecipient"("status", "nextAttemptAt");

-- CreateIndex
CREATE INDEX "LaunchCampaignRecipient_campaignId_status_idx" ON "LaunchCampaignRecipient"("campaignId", "status");

-- CreateIndex
CREATE INDEX "LaunchCampaignRecipient_lockedUntil_idx" ON "LaunchCampaignRecipient"("lockedUntil");

-- CreateIndex
CREATE UNIQUE INDEX "LaunchCampaignRecipient_campaignId_waitlistRegistrationId_key" ON "LaunchCampaignRecipient"("campaignId", "waitlistRegistrationId");

-- AddForeignKey
ALTER TABLE "LaunchCampaign" ADD CONSTRAINT "LaunchCampaign_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LaunchCampaignRecipient" ADD CONSTRAINT "LaunchCampaignRecipient_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "LaunchCampaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LaunchCampaignRecipient" ADD CONSTRAINT "LaunchCampaignRecipient_waitlistRegistrationId_fkey" FOREIGN KEY ("waitlistRegistrationId") REFERENCES "WaitlistRegistration"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Provider cost absorption / hold for Shiprocket customer booking (Stage 3L.6).
-- Do not apply to production without separate approval.

CREATE TYPE "ProviderCostAbsorptionDecision" AS ENUM (
  'PENDING_CHARGE',
  'ABSORBED',
  'HOLD',
  'RECONCILED'
);

ALTER TYPE "ProviderBookingStatus" ADD VALUE IF NOT EXISTS 'PENDING_COST';
ALTER TYPE "ProviderBookingStatus" ADD VALUE IF NOT EXISTS 'HOLD';

ALTER TYPE "LedgerEntryType" ADD VALUE IF NOT EXISTS 'PROVIDER_COST_ABSORPTION';

ALTER TABLE "ProviderBooking"
  ADD COLUMN IF NOT EXISTS "absorptionDecision" "ProviderCostAbsorptionDecision",
  ADD COLUMN IF NOT EXISTS "providerCostVariance" DECIMAL(12, 2),
  ADD COLUMN IF NOT EXISTS "absorbedAmount" DECIMAL(12, 2),
  ADD COLUMN IF NOT EXISTS "providerCostSource" TEXT,
  ADD COLUMN IF NOT EXISTS "providerCostVerifiedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "statementDebitAmount" DECIMAL(12, 2),
  ADD COLUMN IF NOT EXISTS "statementCreditAmount" DECIMAL(12, 2),
  ADD COLUMN IF NOT EXISTS "holdReason" TEXT,
  ADD COLUMN IF NOT EXISTS "providerCostAudit" JSONB;

CREATE INDEX IF NOT EXISTS "ProviderBooking_absorptionDecision_idx"
  ON "ProviderBooking"("absorptionDecision");

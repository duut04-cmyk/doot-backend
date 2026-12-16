-- Refund reconciliation scheduling: per-refund retry backoff and cross-instance
-- job lease so only one backend instance sweeps pending refunds at a time.

ALTER TABLE "Refund"
  ADD COLUMN IF NOT EXISTS "nextReconciliationAt" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "Refund_status_nextReconciliationAt_idx"
  ON "Refund"("status", "nextReconciliationAt");

CREATE TABLE "ScheduledJobClaim" (
  "jobName" TEXT NOT NULL,
  "claimToken" TEXT NOT NULL,
  "claimedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ScheduledJobClaim_pkey" PRIMARY KEY ("jobName")
);

CREATE INDEX "ScheduledJobClaim_expiresAt_idx"
  ON "ScheduledJobClaim"("expiresAt");

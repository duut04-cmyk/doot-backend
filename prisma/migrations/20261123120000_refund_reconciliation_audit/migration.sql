-- Refund reconciliation audit trail.
-- Ambiguous gateway outcomes now stay PENDING; these columns make pending
-- refunds diagnosable and safe to reconcile repeatedly.

ALTER TABLE "Refund"
  ADD COLUMN IF NOT EXISTS "failureCode" TEXT,
  ADD COLUMN IF NOT EXISTS "failureMessage" TEXT,
  ADD COLUMN IF NOT EXISTS "reconciliationAttempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "lastReconciledAt" TIMESTAMP(3);

-- Reconciliation sweep scans PENDING refunds oldest-first.
CREATE INDEX IF NOT EXISTS "Refund_status_updatedAt_idx"
  ON "Refund"("status", "updatedAt");

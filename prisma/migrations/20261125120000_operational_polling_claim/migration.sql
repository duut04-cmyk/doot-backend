-- DB-backed lease claim for operational polling.
-- Claim acquisition/release is transactional; unique PK prevents concurrent
-- pollers (including other app instances) from refreshing the same delivery.

CREATE TABLE "OperationalPollingClaim" (
  "deliveryId" UUID NOT NULL,
  "claimToken" TEXT NOT NULL,
  "claimedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "OperationalPollingClaim_pkey" PRIMARY KEY ("deliveryId")
);

CREATE INDEX "OperationalPollingClaim_expiresAt_idx"
  ON "OperationalPollingClaim"("expiresAt");

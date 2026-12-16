-- PostgreSQL-backed session coordination for refresh rotation and logout.
-- Existing login families are backfilled as active sessions so current
-- refresh tokens keep working; no existing session is revoked by this migration.

CREATE TYPE "RefreshRotationStatus" AS ENUM ('ROTATED', 'INVALIDATED');

CREATE TABLE "RefreshSession" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RefreshSession_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "RefreshSession_userId_idx" ON "RefreshSession"("userId");
CREATE INDEX "RefreshSession_revokedAt_idx" ON "RefreshSession"("revokedAt");

CREATE TABLE "RefreshRotation" (
    "tokenHash" TEXT NOT NULL,
    "familyId" UUID NOT NULL,
    "status" "RefreshRotationStatus" NOT NULL DEFAULT 'ROTATED',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RefreshRotation_pkey" PRIMARY KEY ("tokenHash")
);

CREATE INDEX "RefreshRotation_familyId_idx" ON "RefreshRotation"("familyId");
CREATE INDEX "RefreshRotation_expiresAt_idx" ON "RefreshRotation"("expiresAt");

-- Backfill one session per existing token family. Existing rotated families are
-- represented by their active/revoked token history; the refresh-token rows
-- remain the source of truth for revocation/reuse detection.
INSERT INTO "RefreshSession" ("id", "userId", "createdAt", "updatedAt")
SELECT
    "familyId",
    MIN("userId"::text)::uuid,
    MIN("createdAt"),
    CURRENT_TIMESTAMP
FROM "RefreshToken"
GROUP BY "familyId"
ON CONFLICT ("id") DO NOTHING;

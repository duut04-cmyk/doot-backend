-- Refresh-token rotation: per-login token families and a unique token hash.
-- Existing token rows each become their own family (safe for active sessions).

ALTER TABLE "RefreshToken" ADD COLUMN "familyId" UUID;

UPDATE "RefreshToken" SET "familyId" = "id" WHERE "familyId" IS NULL;

ALTER TABLE "RefreshToken" ALTER COLUMN "familyId" SET NOT NULL;

-- Hashed refresh tokens are random opaque values; duplicates would indicate a
-- broken token generator or corrupted data, so enforce uniqueness.
CREATE UNIQUE INDEX "RefreshToken_tokenHash_key" ON "RefreshToken"("tokenHash");
CREATE INDEX "RefreshToken_familyId_idx" ON "RefreshToken"("familyId");

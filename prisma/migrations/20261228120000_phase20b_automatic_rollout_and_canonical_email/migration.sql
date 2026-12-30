-- Phase 20B: automatic new-registration rollout eligibility and canonical email uniqueness.
-- Additive schema change only. No data is deleted, merged, or rewritten.

-- Fail safely before any DDL if historical data can violate canonical email identity.
DO $phase20b$
DECLARE
    duplicate_group_count integer;
    duplicate_group_refs text;
    noncanonical_count integer;
    noncanonical_refs text;
BEGIN
    SELECT count(*)
    INTO duplicate_group_count
    FROM (
        SELECT lower(btrim("email")) AS canonical_email
        FROM "WaitlistRegistration"
        GROUP BY lower(btrim("email"))
        HAVING count(*) > 1
    ) AS duplicates;

    IF duplicate_group_count > 0 THEN
        SELECT string_agg(
            'group=' || left(md5(canonical_email), 12) || ' rows=' || row_count::text,
            ', '
            ORDER BY md5(canonical_email)
        )
        INTO duplicate_group_refs
        FROM (
            SELECT
                lower(btrim("email")) AS canonical_email,
                count(*)::integer AS row_count
            FROM "WaitlistRegistration"
            GROUP BY lower(btrim("email"))
            HAVING count(*) > 1
            ORDER BY md5(lower(btrim("email")))
            LIMIT 20
        ) AS redacted_groups;

        RAISE EXCEPTION
            'Phase 20B canonical email uniqueness check failed: % duplicate normalized email group(s) found. Migration made no data changes; delete/merge must be decided manually. Redacted group references: %',
            duplicate_group_count,
            duplicate_group_refs;
    END IF;

    SELECT count(*)
    INTO noncanonical_count
    FROM "WaitlistRegistration"
    WHERE "email" <> lower(btrim("email")) OR btrim("email") = '';

    IF noncanonical_count > 0 THEN
        SELECT string_agg('row=' || left(md5(id::text), 12), ', ' ORDER BY md5(id::text))
        INTO noncanonical_refs
        FROM (
            SELECT "id"
            FROM "WaitlistRegistration"
            WHERE "email" <> lower(btrim("email")) OR btrim("email") = ''
            ORDER BY md5("id"::text)
            LIMIT 20
        ) AS redacted_rows;

        RAISE EXCEPTION
            'Phase 20B canonical email format check failed: % existing waitlist registration(s) are not stored as trimmed lowercase email. Migration made no data changes; remediation must be manual. Redacted row references: %',
            noncanonical_count,
            noncanonical_refs;
    END IF;
END
$phase20b$;

-- Existing rows default to false: only registrations created under an explicitly
-- enabled automatic rollout policy can be automatically eligible.
ALTER TABLE "WaitlistRegistration"
    ADD COLUMN "confirmationEmailAutoRolloutEligible" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX "WaitlistRegistration_auto_rollout_claim_idx"
    ON "WaitlistRegistration"(
        "confirmationEmailAutoRolloutEligible",
        "confirmationEmailStatus",
        "confirmationEmailNextAttemptAt"
    );

-- Canonical email identity is enforced as lower(trim(email)); this is the same
-- single email column, not a second conflicting identity column.
CREATE UNIQUE INDEX "WaitlistRegistration_email_canonical_lower_trim_key"
    ON "WaitlistRegistration" ((lower(btrim("email"))));

ALTER TABLE "WaitlistRegistration"
    ADD CONSTRAINT "WaitlistRegistration_email_canonical_format_check"
    CHECK ("email" = lower(btrim("email")) AND length(btrim("email")) > 0);

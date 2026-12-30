export const WAITLIST_PHASE20B_SCHEMA_BLOCKERS = {
  autoRolloutColumnMissing: "waitlist_schema_missing_auto_rollout_column",
  autoRolloutColumnIncompatible: "waitlist_schema_incompatible_auto_rollout_column",
  canonicalEmailUniqueIndexMissing:
    "waitlist_schema_missing_canonical_email_unique_index",
  canonicalEmailUniqueIndexIncompatible:
    "waitlist_schema_incompatible_canonical_email_unique_index",
  autoRolloutIndexMissing: "waitlist_schema_missing_auto_rollout_index",
  autoRolloutIndexIncompatible: "waitlist_schema_incompatible_auto_rollout_index",
  canonicalEmailFormatConstraintMissing:
    "waitlist_schema_missing_canonical_email_format_constraint",
  canonicalEmailFormatConstraintIncompatible:
    "waitlist_schema_incompatible_canonical_email_format_constraint",
  schemaCheckFailed: "waitlist_schema_check_failed",
} as const;

export type WaitlistSchemaBlocker =
  (typeof WAITLIST_PHASE20B_SCHEMA_BLOCKERS)[keyof typeof WAITLIST_PHASE20B_SCHEMA_BLOCKERS];

export type WaitlistSchemaQueryClient = {
  $queryRawUnsafe<T = unknown>(query: string): Promise<T>;
};

export type WaitlistSchemaReadiness = {
  ready: boolean;
  blockers: WaitlistSchemaBlocker[];
};

type WaitlistSchemaCatalogRow = {
  column_data_type?: unknown;
  column_is_nullable?: unknown;
  column_default?: unknown;
  auto_rollout_index_table?: unknown;
  auto_rollout_index_method?: unknown;
  auto_rollout_index_unique?: unknown;
  auto_rollout_index_valid?: unknown;
  auto_rollout_index_ready?: unknown;
  auto_rollout_index_partial?: unknown;
  auto_rollout_index_key_count?: unknown;
  auto_rollout_index_total_attrs?: unknown;
  auto_rollout_index_key_columns?: unknown;
  auto_rollout_index_key_options_default?: unknown;
  canonical_email_index_table?: unknown;
  canonical_email_index_method?: unknown;
  canonical_email_index_unique?: unknown;
  canonical_email_index_valid?: unknown;
  canonical_email_index_ready?: unknown;
  canonical_email_index_partial?: unknown;
  canonical_email_index_key_count?: unknown;
  canonical_email_index_total_attrs?: unknown;
  canonical_email_index_key_options_default?: unknown;
  canonical_email_index_key_expression?: unknown;
  canonical_email_format_constraint_type?: unknown;
  canonical_email_format_constraint_validated?: unknown;
  canonical_email_format_constraint_definition?: unknown;
};

const TABLE_NAME = "WaitlistRegistration";
const AUTO_ROLLOUT_COLUMN = "confirmationEmailAutoRolloutEligible";
const AUTO_ROLLOUT_INDEX = "WaitlistRegistration_auto_rollout_claim_idx";
const CANONICAL_EMAIL_UNIQUE_INDEX =
  "WaitlistRegistration_email_canonical_lower_trim_key";
const CANONICAL_EMAIL_FORMAT_CONSTRAINT =
  "WaitlistRegistration_email_canonical_format_check";
const EXPECTED_AUTO_ROLLOUT_INDEX_COLUMNS =
  "confirmationEmailAutoRolloutEligible,confirmationEmailStatus,confirmationEmailNextAttemptAt";
const EXPECTED_CANONICAL_EMAIL_INDEX_EXPRESSION = "lower(btrim(email))";
const EXPECTED_CANONICAL_EMAIL_FORMAT_CONSTRAINT_DEFINITION =
  "CHECK (email = lower(btrim(email)) AND length(btrim(email)) > 0)";

// Catalog-only query: it must never scan WaitlistRegistration rows or data.
const PHASE20B_SCHEMA_QUERY = `
SELECT
  col.data_type AS column_data_type,
  col.is_nullable AS column_is_nullable,
  col.column_default AS column_default,
  a_idx.table_name AS auto_rollout_index_table,
  a_idx.method AS auto_rollout_index_method,
  a_idx.is_unique AS auto_rollout_index_unique,
  a_idx.is_valid AS auto_rollout_index_valid,
  a_idx.is_ready AS auto_rollout_index_ready,
  a_idx.is_partial AS auto_rollout_index_partial,
  a_idx.key_count AS auto_rollout_index_key_count,
  a_idx.total_attrs AS auto_rollout_index_total_attrs,
  a_idx.key_columns AS auto_rollout_index_key_columns,
  a_idx.key_options_default AS auto_rollout_index_key_options_default,
  c_idx.table_name AS canonical_email_index_table,
  c_idx.method AS canonical_email_index_method,
  c_idx.is_unique AS canonical_email_index_unique,
  c_idx.is_valid AS canonical_email_index_valid,
  c_idx.is_ready AS canonical_email_index_ready,
  c_idx.is_partial AS canonical_email_index_partial,
  c_idx.key_count AS canonical_email_index_key_count,
  c_idx.total_attrs AS canonical_email_index_total_attrs,
  c_idx.key_options_default AS canonical_email_index_key_options_default,
  c_idx.key_expression AS canonical_email_index_key_expression,
  con.constraint_type AS canonical_email_format_constraint_type,
  con.validated AS canonical_email_format_constraint_validated,
  con.definition AS canonical_email_format_constraint_definition
FROM (SELECT 1) AS base
LEFT JOIN LATERAL (
  SELECT data_type, is_nullable, column_default
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = '${TABLE_NAME}'
    AND column_name = '${AUTO_ROLLOUT_COLUMN}'
  LIMIT 1
) AS col ON true
LEFT JOIN LATERAL (
  SELECT
    tbl.relname AS table_name,
    am.amname AS method,
    i.indisunique AS is_unique,
    i.indisvalid AS is_valid,
    i.indisready AS is_ready,
    (i.indpred IS NOT NULL) AS is_partial,
    i.indnkeyatts AS key_count,
    i.indnatts AS total_attrs,
    (
      SELECT string_agg(att.attname, ',' ORDER BY k.ord)
      FROM unnest(i.indkey::int2[]) WITH ORDINALITY AS k(attnum, ord)
      LEFT JOIN pg_attribute att
        ON att.attrelid = i.indrelid AND att.attnum = k.attnum
      WHERE k.ord <= i.indnkeyatts
    ) AS key_columns,
    NOT EXISTS (
      SELECT 1
      FROM unnest(i.indoption::int2[]) WITH ORDINALITY AS opt(value, ord)
      WHERE opt.ord <= i.indnkeyatts AND opt.value <> 0
    ) AS key_options_default
  FROM pg_class idx
  JOIN pg_namespace ns ON ns.oid = idx.relnamespace
  JOIN pg_index i ON i.indexrelid = idx.oid
  JOIN pg_am am ON am.oid = idx.relam
  JOIN pg_class tbl ON tbl.oid = i.indrelid
  WHERE ns.nspname = 'public'
    AND idx.relname = '${AUTO_ROLLOUT_INDEX}'
  LIMIT 1
) AS a_idx ON true
LEFT JOIN LATERAL (
  SELECT
    tbl.relname AS table_name,
    am.amname AS method,
    i.indisunique AS is_unique,
    i.indisvalid AS is_valid,
    i.indisready AS is_ready,
    (i.indpred IS NOT NULL) AS is_partial,
    i.indnkeyatts AS key_count,
    i.indnatts AS total_attrs,
    NOT EXISTS (
      SELECT 1
      FROM unnest(i.indoption::int2[]) WITH ORDINALITY AS opt(value, ord)
      WHERE opt.ord <= i.indnkeyatts AND opt.value <> 0
    ) AS key_options_default,
    pg_get_indexdef(idx.oid, 1, true) AS key_expression
  FROM pg_class idx
  JOIN pg_namespace ns ON ns.oid = idx.relnamespace
  JOIN pg_index i ON i.indexrelid = idx.oid
  JOIN pg_am am ON am.oid = idx.relam
  JOIN pg_class tbl ON tbl.oid = i.indrelid
  WHERE ns.nspname = 'public'
    AND idx.relname = '${CANONICAL_EMAIL_UNIQUE_INDEX}'
  LIMIT 1
) AS c_idx ON true
LEFT JOIN LATERAL (
  SELECT
    con.contype::text AS constraint_type,
    con.convalidated AS validated,
    pg_get_constraintdef(con.oid, true) AS definition
  FROM pg_constraint con
  JOIN pg_class tbl ON tbl.oid = con.conrelid
  JOIN pg_namespace ns ON ns.oid = tbl.relnamespace
  WHERE ns.nspname = 'public'
    AND tbl.relname = '${TABLE_NAME}'
    AND con.conname = '${CANONICAL_EMAIL_FORMAT_CONSTRAINT}'
  LIMIT 1
) AS con ON true
`;

function asString(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (value === null || value === undefined) return null;
  return String(value);
}

function asBoolean(value: unknown): boolean | null {
  if (typeof value === "boolean") return value;
  if (value === "t" || value === "true") return true;
  if (value === "f" || value === "false") return false;
  return null;
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function normalizeSql(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function normalizedColumnDefault(value: string | null): string | null {
  return value === null ? null : value.trim().toLowerCase();
}

function evaluatePhase20BSchema(
  row: WaitlistSchemaCatalogRow,
): WaitlistSchemaReadiness {
  const blockers: WaitlistSchemaBlocker[] = [];

  const columnType = asString(row.column_data_type);
  if (columnType === null) {
    blockers.push(WAITLIST_PHASE20B_SCHEMA_BLOCKERS.autoRolloutColumnMissing);
  } else if (
    columnType !== "boolean" ||
    asString(row.column_is_nullable) !== "NO" ||
    normalizedColumnDefault(asString(row.column_default)) !== "false"
  ) {
    blockers.push(WAITLIST_PHASE20B_SCHEMA_BLOCKERS.autoRolloutColumnIncompatible);
  }

  const autoRolloutIndexMethod = asString(row.auto_rollout_index_method);
  if (autoRolloutIndexMethod === null) {
    blockers.push(WAITLIST_PHASE20B_SCHEMA_BLOCKERS.autoRolloutIndexMissing);
  } else if (
    asString(row.auto_rollout_index_table) !== TABLE_NAME ||
    autoRolloutIndexMethod !== "btree" ||
    asBoolean(row.auto_rollout_index_unique) !== false ||
    asBoolean(row.auto_rollout_index_valid) !== true ||
    asBoolean(row.auto_rollout_index_ready) !== true ||
    asBoolean(row.auto_rollout_index_partial) !== false ||
    asNumber(row.auto_rollout_index_key_count) !== 3 ||
    asNumber(row.auto_rollout_index_total_attrs) !== 3 ||
    asString(row.auto_rollout_index_key_columns) !==
      EXPECTED_AUTO_ROLLOUT_INDEX_COLUMNS ||
    asBoolean(row.auto_rollout_index_key_options_default) !== true
  ) {
    blockers.push(WAITLIST_PHASE20B_SCHEMA_BLOCKERS.autoRolloutIndexIncompatible);
  }

  const canonicalEmailIndexMethod = asString(row.canonical_email_index_method);
  if (canonicalEmailIndexMethod === null) {
    blockers.push(WAITLIST_PHASE20B_SCHEMA_BLOCKERS.canonicalEmailUniqueIndexMissing);
  } else {
    const keyExpression = asString(row.canonical_email_index_key_expression);
    if (
      asString(row.canonical_email_index_table) !== TABLE_NAME ||
      canonicalEmailIndexMethod !== "btree" ||
      asBoolean(row.canonical_email_index_unique) !== true ||
      asBoolean(row.canonical_email_index_valid) !== true ||
      asBoolean(row.canonical_email_index_ready) !== true ||
      asBoolean(row.canonical_email_index_partial) !== false ||
      asNumber(row.canonical_email_index_key_count) !== 1 ||
      asNumber(row.canonical_email_index_total_attrs) !== 1 ||
      asBoolean(row.canonical_email_index_key_options_default) !== true ||
      keyExpression === null ||
      normalizeSql(keyExpression) !== EXPECTED_CANONICAL_EMAIL_INDEX_EXPRESSION
    ) {
      blockers.push(
        WAITLIST_PHASE20B_SCHEMA_BLOCKERS.canonicalEmailUniqueIndexIncompatible,
      );
    }
  }

  const constraintType = asString(row.canonical_email_format_constraint_type);
  if (constraintType === null) {
    blockers.push(
      WAITLIST_PHASE20B_SCHEMA_BLOCKERS.canonicalEmailFormatConstraintMissing,
    );
  } else {
    const definition = asString(row.canonical_email_format_constraint_definition);
    if (
      constraintType.trim() !== "c" ||
      asBoolean(row.canonical_email_format_constraint_validated) !== true ||
      definition === null ||
      normalizeSql(definition) !== EXPECTED_CANONICAL_EMAIL_FORMAT_CONSTRAINT_DEFINITION
    ) {
      blockers.push(
        WAITLIST_PHASE20B_SCHEMA_BLOCKERS.canonicalEmailFormatConstraintIncompatible,
      );
    }
  }

  return { ready: blockers.length === 0, blockers };
}

export async function inspectWaitlistPhase20BSchema(
  client: WaitlistSchemaQueryClient,
): Promise<WaitlistSchemaReadiness> {
  const rows =
    await client.$queryRawUnsafe<WaitlistSchemaCatalogRow[]>(PHASE20B_SCHEMA_QUERY);
  const row = Array.isArray(rows) ? rows[0] : undefined;
  if (!row || typeof row !== "object") {
    throw new Error("Unexpected waitlist schema catalog result");
  }
  return evaluatePhase20BSchema(row);
}

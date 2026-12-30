/**
 * Pre-pilot Supabase project used for controlled first-live on DOOT-1070.
 * Must never be the target of disposable Shiprocket lifecycle test runs.
 */
export const SHIPROCKET_PRE_PILOT_SUPABASE_DATABASE_ID =
  "supabase:yihtamqydoecpgpogddf" as const;

/** Default forbidden id list for dedicated test env files (comma-separated). */
export const SHIPROCKET_DEDICATED_TEST_DEFAULT_FORBIDDEN_DATABASE_IDS =
  SHIPROCKET_PRE_PILOT_SUPABASE_DATABASE_ID;

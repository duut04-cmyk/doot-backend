/**
 * Waitlist and 2027 launch policy constants.
 *
 * All instants are stored and compared in UTC. Source policy values use IST
 * (UTC+05:30) and are documented alongside their canonical UTC equivalents.
 */
export const WAITLIST_TIME_ZONE = "Asia/Kolkata";

/** 2027-01-12T23:59:59.000+05:30 — inclusive registration cutoff (11:59:59 IST only). */
export const WAITLIST_REGISTRATION_CUTOFF_AT_ISO = "2027-01-12T18:29:59.000Z";

/** 2027-01-13T00:00:00.000+05:30 — launch and promotion start. */
export const WAITLIST_LAUNCH_AT_ISO = "2027-01-12T18:30:00.000Z";

/** Promotion starts at launch (inclusive). */
export const WAITLIST_PROMOTION_STARTS_AT_ISO = WAITLIST_LAUNCH_AT_ISO;

/** 2027-04-13T00:00:00.000+05:30 — exclusive end of 3-month promotion (Apr 12 inclusive). */
export const WAITLIST_PROMOTION_ENDS_AT_ISO = "2027-04-12T18:30:00.000Z";

/** Promotional platform fee applied to the provider quote amount. */
export const WAITLIST_PROMOTION_PLATFORM_FEE_PERCENT = 5;

/** Default registration source recorded by the public waitlist flow. */
export const WAITLIST_DEFAULT_SOURCE = "WAITLIST_PAGE";

/** Stored announcement type for the default launch campaign. */
export const WAITLIST_CAMPAIGN_ANNOUNCEMENT = "LAUNCH_AND_NEW_YEAR";

/** Admin waitlist/campaign pagination and content bounds. */
export const DEFAULT_WAITLIST_LIST_PAGE = 1;
export const DEFAULT_WAITLIST_LIST_LIMIT = 20;
export const MAX_WAITLIST_LIST_LIMIT = 100;
export const MAX_WAITLIST_SEARCH_LENGTH = 128;
export const MAX_CAMPAIGN_NAME_LENGTH = 120;
export const MAX_CAMPAIGN_SUBJECT_LENGTH = 200;
export const MAX_CAMPAIGN_BODY_LENGTH = 5000;

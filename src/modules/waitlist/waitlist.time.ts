import {
  WAITLIST_LAUNCH_AT_ISO,
  WAITLIST_PROMOTION_ENDS_AT_ISO,
  WAITLIST_PROMOTION_STARTS_AT_ISO,
  WAITLIST_REGISTRATION_CUTOFF_AT_ISO,
} from "./waitlist.constants.js";

const WAITLIST_REGISTRATION_CUTOFF_AT_MS = Date.parse(
  WAITLIST_REGISTRATION_CUTOFF_AT_ISO,
);
const WAITLIST_LAUNCH_AT_MS = Date.parse(WAITLIST_LAUNCH_AT_ISO);
const WAITLIST_PROMOTION_STARTS_AT_MS = Date.parse(WAITLIST_PROMOTION_STARTS_AT_ISO);
const WAITLIST_PROMOTION_ENDS_AT_MS = Date.parse(WAITLIST_PROMOTION_ENDS_AT_ISO);

function instantMs(instant: Date): number | null {
  const ms = instant.getTime();
  return Number.isFinite(ms) ? ms : null;
}

/** True for instants at or before the inclusive waitlist registration cutoff. */
export function isAtOrBeforeWaitlistRegistrationCutoff(instant: Date): boolean {
  const ms = instantMs(instant);
  return ms !== null && ms <= WAITLIST_REGISTRATION_CUTOFF_AT_MS;
}

/** True once the waitlist registration cutoff has passed. */
export function isWaitlistRegistrationClosedAt(instant: Date): boolean {
  const ms = instantMs(instant);
  return ms !== null && ms > WAITLIST_REGISTRATION_CUTOFF_AT_MS;
}

/** True within [promotion start, promotion end exclusive). */
export function isWithinWaitlistPromotionWindow(instant: Date): boolean {
  const ms = instantMs(instant);
  return (
    ms !== null &&
    ms >= WAITLIST_PROMOTION_STARTS_AT_MS &&
    ms < WAITLIST_PROMOTION_ENDS_AT_MS
  );
}

/**
 * Returns fresh UTC Date copies of the launch promotion window:
 * [startsAt, endsAt) where endsAt is exclusive (2027-04-13T00:00:00+05:30).
 */
export function resolveWaitlistPromotionWindow(): {
  startsAt: Date;
  endsAt: Date;
} {
  return {
    startsAt: new Date(WAITLIST_PROMOTION_STARTS_AT_MS),
    endsAt: new Date(WAITLIST_PROMOTION_ENDS_AT_MS),
  };
}

export function resolveWaitlistLaunchAt(): Date {
  return new Date(WAITLIST_LAUNCH_AT_MS);
}

export function resolveWaitlistRegistrationCutoffAt(): Date {
  return new Date(WAITLIST_REGISTRATION_CUTOFF_AT_MS);
}

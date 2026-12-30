import {
  DEFAULT_PLATFORM_SERVICE_FEE_PERCENT,
  GST_PERCENT,
} from "../pricing/customer-delivery-pricing.js";
import {
  WAITLIST_LAUNCH_AT_ISO,
  WAITLIST_PROMOTION_ENDS_AT_ISO,
  WAITLIST_PROMOTION_PLATFORM_FEE_PERCENT,
  WAITLIST_PROMOTION_STARTS_AT_ISO,
  WAITLIST_REGISTRATION_CUTOFF_AT_ISO,
  WAITLIST_TIME_ZONE,
} from "./waitlist.constants.js";

const dateTimeFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: WAITLIST_TIME_ZONE,
  year: "numeric",
  month: "long",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

const dateFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: WAITLIST_TIME_ZONE,
  year: "numeric",
  month: "long",
  day: "numeric",
});

function formatIstDateTime(iso: string): string {
  const date = new Date(iso);
  const parts = Object.fromEntries(
    dateTimeFormatter.formatToParts(date).map((part) => [part.type, part.value]),
  );
  return `${parts.month} ${parts.day}, ${parts.year}, ${parts.hour}:${parts.minute}:${parts.second} IST`;
}

function formatIstDate(iso: string): string {
  const date = new Date(iso);
  const parts = Object.fromEntries(
    dateFormatter.formatToParts(date).map((part) => [part.type, part.value]),
  );
  return `${parts.month} ${parts.day}, ${parts.year}`;
}

export function formatWaitlistPromotionPeriodIst(
  startsAt: string | Date,
  endsAt: string | Date,
): string {
  const start = new Date(startsAt);
  const end = new Date(endsAt);
  const promotionInclusiveEndIso = new Date(end.getTime() - 1).toISOString();
  return `${formatIstDate(start.toISOString())} through ${formatIstDate(promotionInclusiveEndIso)} inclusive IST`;
}

/**
 * Resolves a stored (historical or current) promotion window into the
 * effective customer-facing IST promotion period: the overlap of the stored
 * window with the current global promotion window. Falls back to the current
 * policy window only when a valid stored window is not available. This keeps
 * customer messaging from promising promotional days the backend would reject.
 */
export function resolveWaitlistPromotionPeriodIst(
  startsAt?: string | Date | null,
  endsAt?: string | Date | null,
): string {
  const globalStart = Date.parse(WAITLIST_PROMOTION_STARTS_AT_ISO);
  const globalEnd = Date.parse(WAITLIST_PROMOTION_ENDS_AT_ISO);
  if (startsAt && endsAt) {
    const start = new Date(startsAt).getTime();
    const end = new Date(endsAt).getTime();
    if (Number.isFinite(start) && Number.isFinite(end) && end > start) {
      const effectiveStart = Math.max(start, globalStart);
      const effectiveEnd = Math.min(end, globalEnd);
      if (effectiveEnd > effectiveStart) {
        return formatWaitlistPromotionPeriodIst(
          new Date(effectiveStart),
          new Date(effectiveEnd),
        );
      }
    }
  }
  return formatWaitlistPromotionPeriodIst(new Date(globalStart), new Date(globalEnd));
}

export const WAITLIST_POLICY_COPY = {
  launchDate: formatIstDate(WAITLIST_LAUNCH_AT_ISO),
  launchDateTimeIst: formatIstDateTime(WAITLIST_LAUNCH_AT_ISO),
  promotionPeriodIst: resolveWaitlistPromotionPeriodIst(),
  registrationCutoffDateTimeIst: formatIstDateTime(WAITLIST_REGISTRATION_CUTOFF_AT_ISO),
  promotionFeePercent: WAITLIST_PROMOTION_PLATFORM_FEE_PERCENT,
  regularFeeDefaultPercent: DEFAULT_PLATFORM_SERVICE_FEE_PERCENT,
  regularFeeDescription: `runtime-configured platform fee (default ${DEFAULT_PLATFORM_SERVICE_FEE_PERCENT}%)`,
  gstPercent: GST_PERCENT,
  gstDescription: `${GST_PERCENT}% GST on the provider quote plus platform fee`,
} as const;

export function getWaitlistPublicPolicy() {
  return {
    timeZone: WAITLIST_TIME_ZONE,
    launchAt: WAITLIST_LAUNCH_AT_ISO,
    registrationCutoffAt: WAITLIST_REGISTRATION_CUTOFF_AT_ISO,
    promotionStartsAt: WAITLIST_PROMOTION_STARTS_AT_ISO,
    promotionEndsAt: WAITLIST_PROMOTION_ENDS_AT_ISO,
    promotionFeePercent: WAITLIST_PROMOTION_PLATFORM_FEE_PERCENT,
    regularPlatformFeeDefaultPercent: DEFAULT_PLATFORM_SERVICE_FEE_PERCENT,
    gstPercent: GST_PERCENT,
    display: {
      launchDate: WAITLIST_POLICY_COPY.launchDate,
      launchDateTimeIst: WAITLIST_POLICY_COPY.launchDateTimeIst,
      cutoffDateTimeIst: WAITLIST_POLICY_COPY.registrationCutoffDateTimeIst,
      promotionPeriodIst: WAITLIST_POLICY_COPY.promotionPeriodIst,
    },
  } as const;
}

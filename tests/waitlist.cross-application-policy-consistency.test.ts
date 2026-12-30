import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_PLATFORM_SERVICE_FEE_PERCENT,
  GST_PERCENT,
} from "../src/modules/pricing/customer-delivery-pricing.js";
import {
  WAITLIST_LAUNCH_AT_ISO,
  WAITLIST_PROMOTION_ENDS_AT_ISO,
  WAITLIST_PROMOTION_PLATFORM_FEE_PERCENT,
  WAITLIST_PROMOTION_STARTS_AT_ISO,
  WAITLIST_REGISTRATION_CUTOFF_AT_ISO,
  WAITLIST_TIME_ZONE,
} from "../src/modules/waitlist/waitlist.constants.js";
import {
  getWaitlistPublicPolicy,
  WAITLIST_POLICY_COPY,
} from "../src/modules/waitlist/waitlist.copy.js";
import { WAITLIST_ADMIN_COPY } from "../../admin-panel/src/waitlist/waitlistCopy.ts";

const CANONICAL = {
  launchAt: "2027-01-12T18:30:00.000Z",
  registrationCutoffAt: "2027-01-12T18:29:59.000Z",
  promotionStartsAt: "2027-01-12T18:30:00.000Z",
  promotionEndsAt: "2027-04-12T18:30:00.000Z",
  launchDate: "January 13, 2027",
  launchDateTimeIst: "January 13, 2027, 00:00:00 IST",
  cutoffDateTimeIst: "January 12, 2027, 23:59:59 IST",
  promotionPeriodIst: "January 13, 2027 through April 12, 2027 inclusive IST",
  promotionFeePercent: 5,
  regularPlatformFeeDefaultPercent: 10,
  gstPercent: 18,
} as const;

const customerRootPath = fileURLToPath(
  new URL("../../customer-platform/", import.meta.url),
);
const hasCustomerWorkspace = existsSync(
  `${customerRootPath}src/waitlist/waitlistCopy.ts`,
);

const customerCopyPath = `${customerRootPath}src/waitlist/waitlistCopy.ts`;
const customerLaunchStatePath = `${customerRootPath}src/home/launchState.ts`;

function readStringProperty(source: string, property: string): string {
  const match = source.match(new RegExp(`${property}:\\s*"([^"]+)"`));
  if (!match) {
    throw new Error(`Missing string property ${property}`);
  }
  return match[1]!;
}

function readNumberProperty(source: string, property: string): number {
  const match = source.match(new RegExp(`${property}:\\s*(\\d+)`));
  if (!match) {
    throw new Error(`Missing numeric property ${property}`);
  }
  return Number(match[1]);
}

describe("cross-application waitlist policy consistency", () => {
  it("keeps Backend canonical constants and public policy aligned", () => {
    expect({
      launchAt: WAITLIST_LAUNCH_AT_ISO,
      registrationCutoffAt: WAITLIST_REGISTRATION_CUTOFF_AT_ISO,
      promotionStartsAt: WAITLIST_PROMOTION_STARTS_AT_ISO,
      promotionEndsAt: WAITLIST_PROMOTION_ENDS_AT_ISO,
      promotionFeePercent: WAITLIST_PROMOTION_PLATFORM_FEE_PERCENT,
      regularPlatformFeeDefaultPercent: DEFAULT_PLATFORM_SERVICE_FEE_PERCENT,
      gstPercent: GST_PERCENT,
      timeZone: WAITLIST_TIME_ZONE,
    }).toEqual({
      launchAt: CANONICAL.launchAt,
      registrationCutoffAt: CANONICAL.registrationCutoffAt,
      promotionStartsAt: CANONICAL.promotionStartsAt,
      promotionEndsAt: CANONICAL.promotionEndsAt,
      promotionFeePercent: CANONICAL.promotionFeePercent,
      regularPlatformFeeDefaultPercent: CANONICAL.regularPlatformFeeDefaultPercent,
      gstPercent: CANONICAL.gstPercent,
      timeZone: "Asia/Kolkata",
    });

    expect(WAITLIST_POLICY_COPY).toMatchObject({
      launchDate: CANONICAL.launchDate,
      launchDateTimeIst: CANONICAL.launchDateTimeIst,
      promotionPeriodIst: CANONICAL.promotionPeriodIst,
      registrationCutoffDateTimeIst: CANONICAL.cutoffDateTimeIst,
      promotionFeePercent: CANONICAL.promotionFeePercent,
      regularFeeDefaultPercent: CANONICAL.regularPlatformFeeDefaultPercent,
      gstPercent: CANONICAL.gstPercent,
    });
    expect(getWaitlistPublicPolicy()).toEqual({
      timeZone: "Asia/Kolkata",
      launchAt: CANONICAL.launchAt,
      registrationCutoffAt: CANONICAL.registrationCutoffAt,
      promotionStartsAt: CANONICAL.promotionStartsAt,
      promotionEndsAt: CANONICAL.promotionEndsAt,
      promotionFeePercent: CANONICAL.promotionFeePercent,
      regularPlatformFeeDefaultPercent: CANONICAL.regularPlatformFeeDefaultPercent,
      gstPercent: CANONICAL.gstPercent,
      display: {
        launchDate: CANONICAL.launchDate,
        launchDateTimeIst: CANONICAL.launchDateTimeIst,
        cutoffDateTimeIst: CANONICAL.cutoffDateTimeIst,
        promotionPeriodIst: CANONICAL.promotionPeriodIst,
      },
    });
  });

  it("keeps Admin display copy and UTC policy values consistent with Backend", () => {
    expect(WAITLIST_ADMIN_COPY).toMatchObject({
      timeZone: WAITLIST_TIME_ZONE,
      launchDate: CANONICAL.launchDate,
      launchDateTimeIst: CANONICAL.launchDateTimeIst,
      launchAtUtc: CANONICAL.launchAt,
      promotionPeriodIst: CANONICAL.promotionPeriodIst,
      promotionStartsAtUtc: CANONICAL.promotionStartsAt,
      promotionEndsAtUtc: CANONICAL.promotionEndsAt,
      cutoffDateTimeIst: CANONICAL.cutoffDateTimeIst,
      cutoffRuleUtc: CANONICAL.registrationCutoffAt,
      promotionFeePercent: CANONICAL.promotionFeePercent,
      regularPlatformFeeDefaultPercent: CANONICAL.regularPlatformFeeDefaultPercent,
      gstPercent: CANONICAL.gstPercent,
    });
    expect(WAITLIST_ADMIN_COPY.regularFeeDescription).toContain("default 10%");
    expect(WAITLIST_ADMIN_COPY.gstDescription).toContain("18% GST");
    expect(WAITLIST_ADMIN_COPY.launchDateTimeIst).not.toMatch(/\.\d{3}/);
    expect(WAITLIST_ADMIN_COPY.promotionPeriodIst).toBe(
      WAITLIST_POLICY_COPY.promotionPeriodIst,
    );
  });

  it("requires Backend and Admin user-facing copy to avoid outdated dates", () => {
    const backendSwagger = [
      "src/modules/waitlist/waitlist.swagger.ts",
      "src/modules/waitlist/waitlist.admin.swagger.ts",
    ].map((relativePath) =>
      readFileSync(new URL(`../${relativePath}`, import.meta.url), "utf8"),
    );
    const adminSources = [
      "../../admin-panel/src/waitlist/waitlistCopy.ts",
      "../../admin-panel/src/waitlist/campaigns/components/CampaignAudienceNotice.tsx",
      "../../admin-panel/src/waitlist/campaigns/components/CampaignActionConfirmModal.tsx",
      "../../admin-panel/src/waitlist/campaigns/components/CreateCampaignModal.tsx",
    ].map((relativePath) =>
      readFileSync(new URL(relativePath, import.meta.url), "utf8"),
    );
    const combined = [
      ...(hasCustomerWorkspace ? [readFileSync(customerLaunchStatePath, "utf8")] : []),
      ...backendSwagger,
      ...adminSources,
    ];
    for (const source of combined) {
      expect(source).not.toContain("January 1, 2027");
      expect(source).not.toContain("December 31, 2026");
      expect(source).not.toContain("January 1 through March 31");
      expect(source).not.toContain("2026-12-31T18:30:00.000Z");
      expect(source).not.toContain("2027-03-31T18:30:00.000Z");
    }
  });

  it("does not display milliseconds in Backend, Customer, or Admin policy copy", () => {
    expect(WAITLIST_POLICY_COPY.launchDateTimeIst).toBe(CANONICAL.launchDateTimeIst);
    expect(WAITLIST_POLICY_COPY.registrationCutoffDateTimeIst).toBe(
      CANONICAL.cutoffDateTimeIst,
    );
    expect(WAITLIST_ADMIN_COPY.launchDateTimeIst).toBe(CANONICAL.launchDateTimeIst);
    expect(WAITLIST_ADMIN_COPY.cutoffDateTimeIst).toBe(CANONICAL.cutoffDateTimeIst);
  });
});

describe.skipIf(!hasCustomerWorkspace)(
  "cross-application waitlist policy consistency (Customer Platform present)",
  () => {
    it("keeps Customer copy, UTC policy, fees, and launch state aligned with Backend", () => {
      const copySource = readFileSync(customerCopyPath, "utf8");
      const launchStateSource = readFileSync(customerLaunchStatePath, "utf8");

      expect(readStringProperty(copySource, "timeZone")).toBe(WAITLIST_TIME_ZONE);
      expect(readStringProperty(copySource, "launchDate")).toBe(CANONICAL.launchDate);
      expect(readStringProperty(copySource, "launchDateTimeIst")).toBe(
        CANONICAL.launchDateTimeIst,
      );
      expect(readStringProperty(copySource, "launchAtIso")).toBe(CANONICAL.launchAt);
      expect(readStringProperty(copySource, "promotionPeriodIst")).toBe(
        CANONICAL.promotionPeriodIst,
      );
      expect(readStringProperty(copySource, "promotionStartsAtIso")).toBe(
        CANONICAL.promotionStartsAt,
      );
      expect(readStringProperty(copySource, "promotionEndsAtIso")).toBe(
        CANONICAL.promotionEndsAt,
      );
      expect(readStringProperty(copySource, "cutoffDateTimeIst")).toBe(
        CANONICAL.cutoffDateTimeIst,
      );
      expect(readStringProperty(copySource, "registrationCutoffAtIso")).toBe(
        CANONICAL.registrationCutoffAt,
      );
      expect(readNumberProperty(copySource, "promotionFeePercent")).toBe(
        CANONICAL.promotionFeePercent,
      );
      expect(readNumberProperty(copySource, "regularPlatformFeeDefaultPercent")).toBe(
        CANONICAL.regularPlatformFeeDefaultPercent,
      );
      expect(readNumberProperty(copySource, "gstPercent")).toBe(CANONICAL.gstPercent);

      const customerLaunchIsoMatch = launchStateSource.match(
        /HOMEPAGE_LAUNCH_AT_ISO\s*=\s*"([^"]+)"/,
      );
      expect(customerLaunchIsoMatch?.[1]).toBeDefined();
      expect(Date.parse(customerLaunchIsoMatch![1]!)).toBe(
        Date.parse(WAITLIST_LAUNCH_AT_ISO),
      );
      const customerLaunchLabelMatch = launchStateSource.match(
        /HOMEPAGE_LAUNCH_DATE_LABEL\s*=\s*"([^"]+)"/,
      );
      expect(customerLaunchLabelMatch?.[1]).toBe(CANONICAL.launchDate);
      expect(copySource).not.toContain(".000 IST");
      expect(copySource).not.toContain("January 1, 2027");
      expect(copySource).not.toContain("December 31, 2026");
    });

    it("finds no outdated policy copy in active Customer waitlist UI files", () => {
      const files = [
        "src/waitlist/waitlistCopy.ts",
        "src/home/launchState.ts",
        "src/app/(public)/waitlist/page.tsx",
        "src/waitlist/components/WaitlistRegistrationForm.tsx",
        "src/waitlist/components/WaitlistPromotionPanel.tsx",
        "src/home/components/LaunchAnnouncement.tsx",
      ];
      for (const relativePath of files) {
        const source = readFileSync(`${customerRootPath}${relativePath}`, "utf8");
        expect(source).not.toContain("January 1, 2027");
        expect(source).not.toContain("January 1 through March 31");
        expect(source).not.toContain("December 31, 2026");
        expect(source).not.toContain("2026-12-31T18:30:00.000Z");
        expect(source).not.toContain("2027-03-31T18:30:00.000Z");
        expect(source).not.toContain("00:00:00.000");
      }
    });
  },
);

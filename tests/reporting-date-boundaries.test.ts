import { afterEach, describe, expect, it } from "vitest";
import {
  reportingInstantToIstDate,
  reportingWindowInclusiveIstDates,
  resolveReportingWindow,
} from "../../admin-panel/src/lib/reportingDateRange.ts";
import { zonedMidnightToUtcIso } from "../../admin-panel/src/lib/financeDateRange.ts";
import { mapSummaryToDecisionSpeedChartPoints } from "../../admin-panel/src/overview/liveOverviewMappers.ts";
import { formatDecisionChartDate } from "../../admin-panel/src/overview/reportingUi.ts";
import type { ReportingSummary } from "../../admin-panel/src/data/reportingTypes.ts";

function summaryWithWindow(from: string, toExclusive: string): ReportingSummary {
  return {
    window: { from, toExclusive, timeZone: "Asia/Kolkata" },
    deliveriesCreated: {
      total: 2,
      deliveredCurrentStatus: 1,
      deliveredLabel: "Delivered",
      inProgress: 1,
      failed: 0,
      cancelled: 0,
    },
    booking: {
      deliveriesWithBookingAttempt: 2,
      deliveriesWithConfirmedBooking: 1,
      successRatePercent: 50,
      successRateLabel: "50%",
    },
    orchestrationRuns: {
      totalRuns: 2,
      completedRuns: 2,
      failedRuns: 0,
      failureRatePercent: 0,
      averageDurationMs: 600_000,
      durationSampleSize: 2,
    },
    funnel: {
      deliveriesCreated: 2,
      withEligibleEvaluation: 2,
      withQuote: 2,
      withConfirmedBooking: 1,
      currentlyDelivered: 1,
      attemptSelectionRule: "latest",
    },
    packageTypeDistribution: [],
    trends: {
      deliveriesCreated: { current: 2, previous: 1, changePercent: 100 },
      deliveredCurrentStatus: { current: 1, previous: 1, changePercent: 0 },
      bookingSuccessRatePercent: { current: 50, previous: 50, changePercent: 0 },
      averageOrchestrationDurationMs: {
        current: 600_000,
        previous: 300_000,
        changePercent: 100,
      },
    },
  };
}

describe("reporting UTC/local date boundaries", () => {
  afterEach(() => {
    delete process.env.TZ;
  });

  it("converts UTC instants to the correct Asia/Kolkata calendar date around IST midnight", () => {
    expect(reportingInstantToIstDate("2026-02-28T18:29:59.999Z")).toBe("2026-02-28");
    expect(reportingInstantToIstDate("2026-02-28T18:30:00.000Z")).toBe("2026-03-01");
    expect(reportingInstantToIstDate("2026-03-01T18:29:59.999Z")).toBe("2026-03-01");
    expect(reportingInstantToIstDate("2026-03-01T18:30:00.000Z")).toBe("2026-03-02");
  });

  it("treats toExclusive as exclusive and computes inclusive chart end date", () => {
    expect(
      reportingWindowInclusiveIstDates({
        from: "2026-02-28T18:30:00.000Z",
        toExclusive: "2026-03-01T18:30:00.000Z",
      }),
    ).toEqual({ fromDate: "2026-03-01", toDate: "2026-03-01" });

    expect(
      reportingWindowInclusiveIstDates({
        from: "2026-02-28T18:30:00.000Z",
        toExclusive: "2026-03-31T18:30:00.000Z",
      }),
    ).toEqual({ fromDate: "2026-03-01", toDate: "2026-03-31" });
  });

  it("builds IST windows across year and month boundaries", () => {
    expect(
      resolveReportingWindow("7d", new Date("2025-12-31T18:30:00.000Z")),
    ).toEqual({
      from: "2025-12-25T18:30:00.000Z",
      to: "2026-01-01T18:30:00.000Z",
    });

    expect(
      resolveReportingWindow("30d", new Date("2026-02-28T18:30:00.000Z")),
    ).toEqual({
      from: "2026-01-30T18:30:00.000Z",
      to: "2026-03-01T18:30:00.000Z",
    });
  });

  it("maps decision speed chart endpoints to IST dates, not UTC-sliced dates", () => {
    const summary = summaryWithWindow(
      "2026-02-28T18:30:00.000Z",
      "2026-03-20T18:30:00.000Z",
    );
    const points = mapSummaryToDecisionSpeedChartPoints(summary);

    expect(points.map((point) => point.date)).toEqual(["2026-03-01", "2026-03-20"]);
    expect(points.map((point) => point.label)).toEqual(["Mar 1", "Mar 20"]);
  });

  it("formats date-only labels deterministically regardless of process timezone", () => {
    process.env.TZ = "America/Los_Angeles";
    expect(formatDecisionChartDate("2026-03-01")).toBe("Mar 1");
    expect(formatDecisionChartDate("2026-03-31")).toBe("Mar 31");
  });

  it("resolves local midnight correctly across a DST transition", () => {
    expect(
      zonedMidnightToUtcIso(
        { year: 2026, month: 3, day: 8 },
        "America/New_York",
      ),
    ).toBe("2026-03-08T05:00:00.000Z");
    expect(
      zonedMidnightToUtcIso(
        { year: 2026, month: 3, day: 9 },
        "America/New_York",
      ),
    ).toBe("2026-03-09T04:00:00.000Z");
  });
});

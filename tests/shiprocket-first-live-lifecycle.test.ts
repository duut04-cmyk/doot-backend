import { describe, expect, it, vi } from "vitest";

vi.mock(
  "../src/modules/provider/adapters/shiprocket/shiprocket-controlled-first-live-database-guard.js",
  () => ({
    assertControlledFirstLiveApprovedDatabase: vi.fn(() => ({
      id: "mock:test",
      kind: "postgres" as const,
      summary: "mock",
    })),
  }),
);
import {
  assertFirstLivePreflightEnvironment,
  buildFirstLivePreflightConfigReport,
  SHIPROCKET_FIRST_LIVE_BOOK_CONFIRM_PHRASE,
} from "../src/modules/provider/adapters/shiprocket/shiprocket-first-live-preflight.lib.js";
import { env } from "../src/config/env.js";

describe("Shiprocket first live lifecycle (stage gates)", () => {
  it("exposes book confirmation phrase", () => {
    expect(SHIPROCKET_FIRST_LIVE_BOOK_CONFIRM_PHRASE).toBe(
      "I_UNDERSTAND_FIRST_LIVE_BOOK",
    );
  });

  it("reports config without secret values", () => {
    const report = buildFirstLivePreflightConfigReport();
    expect(report).not.toHaveProperty("shiprocketAuthPassword");
    expect(typeof report.authPasswordConfigured).toBe("boolean");
    expect(typeof report.webhookTokenConfigured).toBe("boolean");
  });

  it("rejects preflight when booking is enabled", () => {
    const originalBooking = env.SHIPROCKET_BOOKING_ENABLED;
    const originalEnabled = env.SHIPROCKET_ENABLED;
    try {
      (env as { SHIPROCKET_BOOKING_ENABLED: boolean }).SHIPROCKET_BOOKING_ENABLED =
        true;
      (env as { SHIPROCKET_ENABLED: boolean }).SHIPROCKET_ENABLED = true;
      expect(() => assertFirstLivePreflightEnvironment()).toThrow(
        /SHIPROCKET_BOOKING_ENABLED/,
      );
    } finally {
      (env as { SHIPROCKET_BOOKING_ENABLED: boolean }).SHIPROCKET_BOOKING_ENABLED =
        originalBooking;
      (env as { SHIPROCKET_ENABLED: boolean }).SHIPROCKET_ENABLED = originalEnabled;
    }
  });
});

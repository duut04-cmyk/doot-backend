import { describe, expect, it } from "vitest";
import { resolveShiprocketLiveLifecycleRunnerInvocation } from "../src/modules/provider/adapters/shiprocket/shiprocket-live-lifecycle-runner.cli.js";
import {
  SHIPROCKET_FIRST_LIVE_BOOK_CONFIRM_PHRASE,
  SHIPROCKET_LIVE_CANCEL_CONFIRM_PHRASE,
  SHIPROCKET_LIVE_HOST_CONFIRM_PHRASE,
} from "../src/modules/provider/adapters/shiprocket/shiprocket-live-lifecycle.guards.js";

describe("shiprocket live lifecycle runner CLI", () => {
  const deliveryId = "11111111-1111-4111-8111-111111111111";
  const deliveryReference = "DOOT-LIVE-RUNNER-001";

  it("parses --skip-cancellation and passes skipCancellation true", () => {
    const resolved = resolveShiprocketLiveLifecycleRunnerInvocation(
      {
        execute: true,
        "skip-cancellation": true,
        "delivery-id": deliveryId,
        "delivery-reference": deliveryReference,
        "confirm-live-host": SHIPROCKET_LIVE_HOST_CONFIRM_PHRASE,
        "confirm-first-live-book": SHIPROCKET_FIRST_LIVE_BOOK_CONFIRM_PHRASE,
      },
      "fallback-run-id",
    );

    expect(resolved.skipCancellation).toBe(true);
    expect(resolved.dryRun).toBe(false);
    expect(resolved.confirmFirstLiveBook).toBe(
      SHIPROCKET_FIRST_LIVE_BOOK_CONFIRM_PHRASE,
    );
  });

  it("defaults skipCancellation false when flag is absent", () => {
    const resolved = resolveShiprocketLiveLifecycleRunnerInvocation(
      {
        execute: true,
        "delivery-id": deliveryId,
        "delivery-reference": deliveryReference,
        "confirm-live-host": SHIPROCKET_LIVE_HOST_CONFIRM_PHRASE,
        "confirm-cancel": SHIPROCKET_LIVE_CANCEL_CONFIRM_PHRASE,
      },
      "fallback-run-id",
    );

    expect(resolved.skipCancellation).toBe(false);
  });

  it("requires delivery id and reference", () => {
    expect(() =>
      resolveShiprocketLiveLifecycleRunnerInvocation(
        { execute: true, "delivery-reference": deliveryReference },
        "run",
      ),
    ).toThrow(/--delivery-id/);

    expect(() =>
      resolveShiprocketLiveLifecycleRunnerInvocation(
        { execute: true, "delivery-id": deliveryId },
        "run",
      ),
    ).toThrow(/--delivery-reference/);
  });
});

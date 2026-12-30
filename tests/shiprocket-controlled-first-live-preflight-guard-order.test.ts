import { describe, expect, it, vi } from "vitest";
import { providerApiCallService } from "../src/modules/provider/provider-api-call.service.js";

describe("controlled preflight Shiprocket guard order", () => {
  it("does not persist ProviderApiCall when database approval fails before preflight", async () => {
    const persistSpy = vi
      .spyOn(providerApiCallService, "persist")
      .mockResolvedValue({ persisted: true, id: "test" });

    const supabaseRef = "yihtamqydoecpgpogddf";
    process.env.DATABASE_URL = `postgresql://postgres.${supabaseRef}:x@aws-0-ap-northeast-2.pooler.supabase.com:5432/postgres`;
    process.env.CONTROLLED_FIRST_LIVE_APPROVED_DATABASE_ID = "";
    process.env.VITEST = "true";

    vi.resetModules();
    const { assertFirstLivePreflightEnvironment } =
      await import("../src/modules/provider/adapters/shiprocket/shiprocket-first-live-preflight.lib.js");

    expect(() => assertFirstLivePreflightEnvironment()).toThrow(
      /CONTROLLED_FIRST_LIVE_APPROVED_DATABASE_ID/,
    );

    vi.resetModules();

    expect(persistSpy).not.toHaveBeenCalled();
    persistSpy.mockRestore();
  });
});

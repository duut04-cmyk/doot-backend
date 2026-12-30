import { describe, expect, it } from "vitest";
import { WaitlistSettingsService } from "../src/modules/waitlist/waitlist.settings.service.js";

function makeRepository() {
  const rows = new Map<
    string,
    { key: string; intValue: number; version: number; updatedByUserId: string }
  >();
  const audit: unknown[] = [];
  const repo = {
    rows,
    audit,
    async withTransaction<T>(fn: (tx: never) => Promise<T>): Promise<T> {
      return fn({} as never);
    },
    async findByKey(key: string) {
      return (rows.get(key) as never) ?? null;
    },
    async findByKeys(keys: string[]) {
      return keys.map((key) => rows.get(key)).filter(Boolean) as never;
    },
    async createSetting(input: {
      key: string;
      intValue: number;
      updatedByUserId: string;
    }) {
      const row = { ...input, version: 1 };
      rows.set(input.key, row);
      return row as never;
    },
    async updateSettingWithVersion(input: {
      key: string;
      intValue: number;
      expectedVersion: number;
      updatedByUserId: string;
    }) {
      const current = rows.get(input.key);
      if (!current || current.version !== input.expectedVersion) return null;
      const updated = {
        ...current,
        intValue: input.intValue,
        version: current.version + 1,
        updatedByUserId: input.updatedByUserId,
      };
      rows.set(input.key, updated);
      return updated as never;
    },
    async createAudit(input: unknown) {
      audit.push(input);
      return input as never;
    },
  };
  return repo;
}

describe("Phase 24 waitlist operational settings", () => {
  it("defaults registration and confirmation emails to enabled and persists admin toggles", async () => {
    const repo = makeRepository();
    const service = new WaitlistSettingsService(repo as never);
    expect(await service.getSettings()).toEqual({
      registrationEnabled: true,
      confirmationEmailsEnabled: true,
    });
    const result = await service.patchSettings({
      adminUserId: "admin-1",
      requestId: "req-1",
      body: { registrationEnabled: false, confirmationEmailsEnabled: false },
    });
    expect(result.states.registrationEnabled.value).toBe(false);
    expect(result.states.confirmationEmailsEnabled.value).toBe(false);
    expect(result.states.registrationEnabled.version).toBe(1);
    expect(result.audit.outcome).toBe("updated");
    expect(repo.audit).toHaveLength(1);
    expect(await service.getSettings()).toEqual({
      registrationEnabled: false,
      confirmationEmailsEnabled: false,
    });
  });

  it("rejects stale versions without mutating settings", async () => {
    const repo = makeRepository();
    const service = new WaitlistSettingsService(repo as never);
    await service.patchSettings({
      adminUserId: "admin-1",
      requestId: "req-1",
      body: { registrationEnabled: false },
    });
    await expect(
      service.patchSettings({
        adminUserId: "admin-1",
        requestId: "req-2",
        body: {
          registrationEnabled: true,
          expectedVersions: { registrationEnabled: 0 },
        },
      }),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect((await service.getSettings()).registrationEnabled).toBe(false);
  });
});

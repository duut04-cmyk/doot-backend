import type { PlatformRuntimeSettingKey } from "@prisma/client";
import { logger } from "../../config/logger.js";
import { AppError } from "../../core/errors/app-error.js";
import { ErrorCodes } from "../../core/errors/error-codes.js";
import { PLATFORM_RUNTIME_SETTING_AUDIT_RESOURCE_ID } from "../runtime-settings/runtime-settings.constants.js";
import {
  runtimeSettingsRepository,
  type IRuntimeSettingsRepository,
} from "../runtime-settings/runtime-settings.repository.js";
import {
  isPlatformRuntimeSettingsStoreUnavailable,
  isPrismaRuntimeConnectivityError,
} from "../runtime-settings/runtime-settings.storage-errors.js";
import { z } from "zod";

export const WAITLIST_REGISTRATION_ENABLED_KEY =
  "WAITLIST_REGISTRATION_ENABLED" as const satisfies PlatformRuntimeSettingKey;
export const WAITLIST_CONFIRMATION_EMAIL_ENABLED_KEY =
  "WAITLIST_CONFIRMATION_EMAIL_ENABLED" as const satisfies PlatformRuntimeSettingKey;
export const WAITLIST_OPERATIONAL_SETTING_KEYS = [
  WAITLIST_REGISTRATION_ENABLED_KEY,
  WAITLIST_CONFIRMATION_EMAIL_ENABLED_KEY,
] as const satisfies readonly PlatformRuntimeSettingKey[];

export type WaitlistOperationalSettingState = {
  value: boolean;
  source: "env" | "database";
  version: number;
  restartRequired: false;
  storageUnavailable?: true;
  invalidStoredOverride?: true;
};

export type WaitlistOperationalSettingStates = {
  registrationEnabled: WaitlistOperationalSettingState;
  confirmationEmailsEnabled: WaitlistOperationalSettingState;
};

export type WaitlistOperationalSettings = {
  registrationEnabled: boolean;
  confirmationEmailsEnabled: boolean;
};

export type WaitlistOperationalSettingsProvider = {
  getSettings(): Promise<WaitlistOperationalSettings>;
};

export const patchWaitlistSettingsBodySchema = z
  .object({
    registrationEnabled: z.boolean().optional(),
    confirmationEmailsEnabled: z.boolean().optional(),
    expectedVersions: z
      .object({
        registrationEnabled: z.number().int().nonnegative().optional(),
        confirmationEmailsEnabled: z.number().int().nonnegative().optional(),
      })
      .strict()
      .optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (
      data.registrationEnabled === undefined &&
      data.confirmationEmailsEnabled === undefined
    ) {
      ctx.addIssue({
        code: "custom",
        message: "At least one waitlist operational setting must be provided.",
      });
    }
  });

export type PatchWaitlistSettingsBody = z.infer<typeof patchWaitlistSettingsBodySchema>;

function defaultTrueState(): WaitlistOperationalSettingState {
  return {
    value: true,
    source: "env",
    version: 0,
    restartRequired: false,
  };
}

function parseBooleanSetting(
  row: { intValue: number; version: number } | null,
): WaitlistOperationalSettingState {
  if (!row) return defaultTrueState();
  if (row.intValue === 1) {
    return {
      value: true,
      source: "database",
      version: row.version,
      restartRequired: false,
    };
  }
  if (row.intValue === 0) {
    return {
      value: false,
      source: "database",
      version: row.version,
      restartRequired: false,
    };
  }
  logger.warn(
    {
      key: "waitlist_operational_setting",
      storedValue: row.intValue,
      version: row.version,
    },
    "invalid_platform_runtime_setting_ignored",
  );
  return {
    ...defaultTrueState(),
    version: row.version,
    invalidStoredOverride: true,
  };
}

export class WaitlistSettingsService implements WaitlistOperationalSettingsProvider {
  constructor(
    private readonly repository: IRuntimeSettingsRepository = runtimeSettingsRepository,
  ) {}

  async getSettingStates(): Promise<WaitlistOperationalSettingStates> {
    try {
      const rows = await this.repository.findByKeys([
        ...WAITLIST_OPERATIONAL_SETTING_KEYS,
      ]);
      const byKey = new Map(rows.map((row) => [row.key, row]));
      return {
        registrationEnabled: parseBooleanSetting(
          byKey.get(WAITLIST_REGISTRATION_ENABLED_KEY) ?? null,
        ),
        confirmationEmailsEnabled: parseBooleanSetting(
          byKey.get(WAITLIST_CONFIRMATION_EMAIL_ENABLED_KEY) ?? null,
        ),
      };
    } catch (error) {
      if (
        isPlatformRuntimeSettingsStoreUnavailable(error) ||
        isPrismaRuntimeConnectivityError(error)
      ) {
        logger.warn({ err: error }, "waitlist_operational_settings_read_unavailable");
        return {
          registrationEnabled: { ...defaultTrueState(), storageUnavailable: true },
          confirmationEmailsEnabled: {
            ...defaultTrueState(),
            storageUnavailable: true,
          },
        };
      }
      throw error;
    }
  }

  async getSettings(): Promise<WaitlistOperationalSettings> {
    const states = await this.getSettingStates();
    return {
      registrationEnabled: states.registrationEnabled.value,
      confirmationEmailsEnabled: states.confirmationEmailsEnabled.value,
    };
  }

  async patchSettings(input: {
    adminUserId: string;
    requestId: string;
    body: PatchWaitlistSettingsBody;
  }): Promise<{
    states: WaitlistOperationalSettingStates;
    audit: {
      outcome: "updated" | "no_change";
      changes: Array<{
        key: string;
        previousValue: number;
        newValue: number;
        previousVersion: number;
        newVersion: number;
      }>;
    };
  }> {
    const current = await this.getSettingStates();
    const planned: Array<{
      field: "registrationEnabled" | "confirmationEmailsEnabled";
      key: PlatformRuntimeSettingKey;
      current: WaitlistOperationalSettingState;
      newValue: boolean;
      expectedVersion?: number;
    }> = [];
    if (input.body.registrationEnabled !== undefined) {
      planned.push({
        field: "registrationEnabled",
        key: WAITLIST_REGISTRATION_ENABLED_KEY,
        current: current.registrationEnabled,
        newValue: input.body.registrationEnabled,
        expectedVersion: input.body.expectedVersions?.registrationEnabled,
      });
    }
    if (input.body.confirmationEmailsEnabled !== undefined) {
      planned.push({
        field: "confirmationEmailsEnabled",
        key: WAITLIST_CONFIRMATION_EMAIL_ENABLED_KEY,
        current: current.confirmationEmailsEnabled,
        newValue: input.body.confirmationEmailsEnabled,
        expectedVersion: input.body.expectedVersions?.confirmationEmailsEnabled,
      });
    }
    const changes: Array<{
      key: string;
      previousValue: number;
      newValue: number;
      previousVersion: number;
      newVersion: number;
    }> = [];
    for (const item of planned) {
      if (item.current.storageUnavailable) {
        throw new AppError(
          "Waitlist operational settings storage is not available. Apply database migrations or retry later.",
          { statusCode: 503, code: ErrorCodes.INTERNAL_ERROR },
        );
      }
      if (
        item.expectedVersion !== undefined &&
        item.expectedVersion !== item.current.version
      ) {
        throw new AppError(
          "Waitlist operational settings were updated elsewhere. Refresh and retry.",
          {
            statusCode: 409,
            code: ErrorCodes.CONFLICT,
          },
        );
      }
    }
    const actualChanges = planned.filter(
      (item) => item.newValue !== item.current.value,
    );
    if (actualChanges.length === 0) {
      return { states: current, audit: { outcome: "no_change", changes: [] } };
    }
    try {
      await this.repository.withTransaction(async (tx) => {
        for (const item of actualChanges) {
          const intValue = item.newValue ? 1 : 0;
          if (item.current.version === 0) {
            const existing = await this.repository.findByKey(item.key, tx);
            if (existing) {
              throw new AppError(
                "Waitlist operational settings were updated elsewhere. Refresh and retry.",
                {
                  statusCode: 409,
                  code: ErrorCodes.CONFLICT,
                },
              );
            }
            const created = await this.repository.createSetting(
              { key: item.key, intValue, updatedByUserId: input.adminUserId },
              tx,
            );
            changes.push({
              key: item.key,
              previousValue: item.current.value ? 1 : 0,
              newValue: intValue,
              previousVersion: 0,
              newVersion: created.version,
            });
          } else {
            const updated = await this.repository.updateSettingWithVersion(
              {
                key: item.key,
                intValue,
                expectedVersion: item.current.version,
                updatedByUserId: input.adminUserId,
              },
              tx,
            );
            if (!updated) {
              throw new AppError(
                "Waitlist operational settings were updated elsewhere. Refresh and retry.",
                {
                  statusCode: 409,
                  code: ErrorCodes.CONFLICT,
                },
              );
            }
            changes.push({
              key: item.key,
              previousValue: item.current.value ? 1 : 0,
              newValue: intValue,
              previousVersion: item.current.version,
              newVersion: updated.version,
            });
          }
        }
        await this.repository.createAudit(
          {
            adminUserId: input.adminUserId,
            requestId: input.requestId,
            action: "PLATFORM_RUNTIME_SETTING_UPDATED",
            resourceType: "PLATFORM_RUNTIME_SETTING",
            resourceId: PLATFORM_RUNTIME_SETTING_AUDIT_RESOURCE_ID,
            metadata: { outcome: "updated", scope: "waitlist", changes },
          },
          tx,
        );
      });
    } catch (error) {
      if (error instanceof AppError) throw error;
      if (
        isPlatformRuntimeSettingsStoreUnavailable(error) ||
        isPrismaRuntimeConnectivityError(error)
      ) {
        throw new AppError(
          "Waitlist operational settings storage is not available. Apply database migrations or retry later.",
          {
            statusCode: 503,
            code: ErrorCodes.INTERNAL_ERROR,
          },
        );
      }
      throw error;
    }
    const states = await this.getSettingStates();
    return { states, audit: { outcome: "updated", changes } };
  }
}

export const waitlistSettingsService = new WaitlistSettingsService();

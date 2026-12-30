import { beforeEach, describe, expect, it, vi } from "vitest";

const mockState = vi.hoisted(() => ({
  getClient: (): unknown => {
    throw new Error("not configured");
  },
}));

vi.mock("../src/config/database.js", () => ({
  getPrismaClient: () => mockState.getClient(),
}));

import {
  PrismaWaitlistReadinessRepository,
  type WaitlistReadinessDatabaseSnapshot,
} from "../src/modules/waitlist/waitlist.readiness.repository.js";
import { WAITLIST_PHASE20B_SCHEMA_BLOCKERS } from "../src/modules/waitlist/waitlist.schema-readiness.js";

const input = {
  now: new Date("2027-01-12T00:00:00.000Z"),
  confirmationStaleBefore: new Date("2027-01-11T23:55:00.000Z"),
  campaignStaleBefore: new Date("2027-01-11T23:55:00.000Z"),
};

const EMPTY_CONFIRMATION_EXTRA = {
  retryingCount: 0,
  reconciliationRequiredCount: 0,
  approachingIdempotencyDeadlineCount: 0,
  expiredIdempotencyWindowCount: 0,
  eligibleCount: 0,
  ineligibleOrExpiredCount: 0,
  scheduledNotDueCount: 0,
  blockedByRolloutCount: 0,
  blockedByWorkerCount: 0,
  claimableCount: 0,
  providerAcceptedCount: 0,
  deliveredCount: 0,
  deliveryDelayedCount: 0,
  deliveryProblemCount: 0,
  unmatchedDeliveryEventCount: 0,
};

const AUTH_TABLES = ["User", "RefreshToken", "RefreshSession", "RefreshRotation"].map(
  (table_name) => ({ table_name }),
);

const healthySchemaRow = {
  column_data_type: "boolean",
  column_is_nullable: "NO",
  column_default: "false",
  auto_rollout_index_table: "WaitlistRegistration",
  auto_rollout_index_method: "btree",
  auto_rollout_index_unique: false,
  auto_rollout_index_valid: true,
  auto_rollout_index_ready: true,
  auto_rollout_index_partial: false,
  auto_rollout_index_key_count: 3,
  auto_rollout_index_total_attrs: 3,
  auto_rollout_index_key_columns:
    "confirmationEmailAutoRolloutEligible,confirmationEmailStatus,confirmationEmailNextAttemptAt",
  auto_rollout_index_key_options_default: true,
  canonical_email_index_table: "WaitlistRegistration",
  canonical_email_index_method: "btree",
  canonical_email_index_unique: true,
  canonical_email_index_valid: true,
  canonical_email_index_ready: true,
  canonical_email_index_partial: false,
  canonical_email_index_key_count: 1,
  canonical_email_index_total_attrs: 1,
  canonical_email_index_key_options_default: true,
  canonical_email_index_key_expression: "lower(btrim(email))",
  canonical_email_format_constraint_type: "c",
  canonical_email_format_constraint_validated: true,
  canonical_email_format_constraint_definition:
    "CHECK (email = lower(btrim(email)) AND length(btrim(email)) > 0)",
};

const unreachableSnapshot: WaitlistReadinessDatabaseSnapshot = {
  reachable: false,
  authSchemaReady: false,
  waitlistSchemaReady: false,
  waitlistSchemaBlockers: [],
  confirmationEmail: {
    pendingCount: 0,
    oldestPendingAt: null,
    oldestPendingAgeSeconds: null,
    failedCount: 0,
    staleSendingCount: 0,
    ...EMPTY_CONFIRMATION_EXTRA,
  },
  campaignRecipients: {
    pendingCount: 0,
    oldestPendingAt: null,
    oldestPendingAgeSeconds: null,
    failedCount: 0,
    staleSendingCount: 0,
  },
};

function createCatalogQuery(
  options: {
    authTables?: Array<{ table_name: string }>;
    schemaRows?: Array<Record<string, unknown>>;
    schemaError?: Error;
  } = {},
) {
  const {
    authTables = AUTH_TABLES,
    schemaRows = [healthySchemaRow],
    schemaError,
  } = options;
  return vi.fn(async (query: string) => {
    if (query.includes("pg_index")) {
      if (schemaError) throw schemaError;
      return schemaRows;
    }
    if (query.includes("information_schema.columns")) {
      return schemaRows;
    }
    return authTables;
  });
}

function createClient(overrides: Record<string, unknown> = {}) {
  return {
    $queryRaw: vi.fn(async () => [{ "?column?": 1 }]),
    $queryRawUnsafe: createCatalogQuery(),
    waitlistRegistration: {
      count: vi.fn(async () => 0),
      findFirst: vi.fn(async () => null),
    },
    waitlistConfirmationDeliveryEvent: {
      count: vi.fn(async () => 0),
    },
    launchCampaignRecipient: {
      count: vi.fn(async () => 0),
      findFirst: vi.fn(async () => null),
    },
    ...overrides,
  };
}

describe("PrismaWaitlistReadinessRepository", () => {
  beforeEach(() => {
    mockState.getClient = () => {
      throw new Error("DATABASE_URL is required before initializing the Prisma client");
    };
  });

  it("returns a structured unreachable snapshot when Prisma client acquisition fails", async () => {
    const repository = new PrismaWaitlistReadinessRepository();

    await expect(repository.getDatabaseSnapshot(input)).resolves.toEqual(
      unreachableSnapshot,
    );
    expect(mockState.getClient).toBeDefined();
  });

  it("returns a structured unreachable snapshot when the connectivity check fails", async () => {
    const client = createClient({
      $queryRaw: vi.fn(async () => {
        throw new Error("connection refused");
      }),
    });
    mockState.getClient = () => client;
    const repository = new PrismaWaitlistReadinessRepository();

    await expect(repository.getDatabaseSnapshot(input)).resolves.toEqual(
      unreachableSnapshot,
    );
  });

  it("returns reachable with schema unavailable when queue queries fail", async () => {
    const client = createClient();
    client.waitlistRegistration.count.mockRejectedValueOnce(
      new Error("relation does not exist"),
    );
    mockState.getClient = () => client;
    const repository = new PrismaWaitlistReadinessRepository();

    await expect(repository.getDatabaseSnapshot(input)).resolves.toEqual({
      reachable: true,
      authSchemaReady: true,
      waitlistSchemaReady: false,
      waitlistSchemaBlockers: [WAITLIST_PHASE20B_SCHEMA_BLOCKERS.schemaCheckFailed],
      confirmationEmail: unreachableSnapshot.confirmationEmail,
      campaignRecipients: unreachableSnapshot.campaignRecipients,
    });
  });

  it("reports waitlist schema ready when all Phase 20B objects are present and compatible", async () => {
    const client = createClient();
    mockState.getClient = () => client;
    const repository = new PrismaWaitlistReadinessRepository();

    const snapshot = await repository.getDatabaseSnapshot(input);

    expect(snapshot).toMatchObject({
      reachable: true,
      authSchemaReady: true,
      waitlistSchemaReady: true,
      waitlistSchemaBlockers: [],
    });
    const schemaQueries = client.$queryRawUnsafe.mock.calls
      .map(([query]) => String(query))
      .filter((query) => query.includes("pg_index"));
    expect(schemaQueries).toHaveLength(1);
    expect(schemaQueries[0]).toContain("information_schema.columns");
    expect(schemaQueries[0]).toContain("pg_index");
    expect(schemaQueries[0]).toContain("pg_constraint");
    expect(schemaQueries[0]).not.toMatch(/FROM\s+"WaitlistRegistration"/i);
  });

  it("reports a non-sensitive blocker when the automatic rollout column is missing", async () => {
    const client = createClient({
      $queryRawUnsafe: createCatalogQuery({
        schemaRows: [
          {
            ...healthySchemaRow,
            column_data_type: null,
            column_is_nullable: null,
            column_default: null,
          },
        ],
      }),
    });
    mockState.getClient = () => client;
    const repository = new PrismaWaitlistReadinessRepository();

    const snapshot = await repository.getDatabaseSnapshot(input);

    expect(snapshot.waitlistSchemaReady).toBe(false);
    expect(snapshot.waitlistSchemaBlockers).toEqual([
      WAITLIST_PHASE20B_SCHEMA_BLOCKERS.autoRolloutColumnMissing,
    ]);
  });

  it("reports a non-sensitive blocker when the canonical unique email index is missing", async () => {
    const client = createClient({
      $queryRawUnsafe: createCatalogQuery({
        schemaRows: [
          {
            ...healthySchemaRow,
            canonical_email_index_table: null,
            canonical_email_index_method: null,
            canonical_email_index_unique: null,
            canonical_email_index_valid: null,
            canonical_email_index_ready: null,
            canonical_email_index_partial: null,
            canonical_email_index_key_count: null,
            canonical_email_index_total_attrs: null,
            canonical_email_index_key_options_default: null,
            canonical_email_index_key_expression: null,
          },
        ],
      }),
    });
    mockState.getClient = () => client;
    const repository = new PrismaWaitlistReadinessRepository();

    const snapshot = await repository.getDatabaseSnapshot(input);

    expect(snapshot.waitlistSchemaReady).toBe(false);
    expect(snapshot.waitlistSchemaBlockers).toEqual([
      WAITLIST_PHASE20B_SCHEMA_BLOCKERS.canonicalEmailUniqueIndexMissing,
    ]);
  });

  it("reports a non-sensitive blocker when the automatic rollout index is missing", async () => {
    const client = createClient({
      $queryRawUnsafe: createCatalogQuery({
        schemaRows: [
          {
            ...healthySchemaRow,
            auto_rollout_index_table: null,
            auto_rollout_index_method: null,
            auto_rollout_index_unique: null,
            auto_rollout_index_valid: null,
            auto_rollout_index_ready: null,
            auto_rollout_index_partial: null,
            auto_rollout_index_key_count: null,
            auto_rollout_index_total_attrs: null,
            auto_rollout_index_key_columns: null,
            auto_rollout_index_key_options_default: null,
          },
        ],
      }),
    });
    mockState.getClient = () => client;
    const repository = new PrismaWaitlistReadinessRepository();

    const snapshot = await repository.getDatabaseSnapshot(input);

    expect(snapshot.waitlistSchemaReady).toBe(false);
    expect(snapshot.waitlistSchemaBlockers).toEqual([
      WAITLIST_PHASE20B_SCHEMA_BLOCKERS.autoRolloutIndexMissing,
    ]);
  });

  it("reports a non-sensitive blocker when the canonical email format constraint is missing", async () => {
    const client = createClient({
      $queryRawUnsafe: createCatalogQuery({
        schemaRows: [
          {
            ...healthySchemaRow,
            canonical_email_format_constraint_type: null,
            canonical_email_format_constraint_validated: null,
            canonical_email_format_constraint_definition: null,
          },
        ],
      }),
    });
    mockState.getClient = () => client;
    const repository = new PrismaWaitlistReadinessRepository();

    const snapshot = await repository.getDatabaseSnapshot(input);

    expect(snapshot.waitlistSchemaReady).toBe(false);
    expect(snapshot.waitlistSchemaBlockers).toEqual([
      WAITLIST_PHASE20B_SCHEMA_BLOCKERS.canonicalEmailFormatConstraintMissing,
    ]);
  });

  it.each([
    [
      "nullable automatic rollout column",
      { column_is_nullable: "YES" },
      WAITLIST_PHASE20B_SCHEMA_BLOCKERS.autoRolloutColumnIncompatible,
    ],
    [
      "wrong automatic rollout column default",
      { column_default: "true" },
      WAITLIST_PHASE20B_SCHEMA_BLOCKERS.autoRolloutColumnIncompatible,
    ],
    [
      "wrong automatic rollout column type",
      { column_data_type: "text" },
      WAITLIST_PHASE20B_SCHEMA_BLOCKERS.autoRolloutColumnIncompatible,
    ],
    [
      "non-unique canonical email index",
      { canonical_email_index_unique: false },
      WAITLIST_PHASE20B_SCHEMA_BLOCKERS.canonicalEmailUniqueIndexIncompatible,
    ],
    [
      "canonical email index with wrong expression",
      { canonical_email_index_key_expression: "lower(email)" },
      WAITLIST_PHASE20B_SCHEMA_BLOCKERS.canonicalEmailUniqueIndexIncompatible,
    ],
    [
      "partial canonical email index",
      { canonical_email_index_partial: true },
      WAITLIST_PHASE20B_SCHEMA_BLOCKERS.canonicalEmailUniqueIndexIncompatible,
    ],
    [
      "automatic rollout index with wrong columns",
      {
        auto_rollout_index_key_columns:
          "confirmationEmailStatus,confirmationEmailNextAttemptAt",
      },
      WAITLIST_PHASE20B_SCHEMA_BLOCKERS.autoRolloutIndexIncompatible,
    ],
    [
      "automatic rollout index with wrong uniqueness",
      { auto_rollout_index_unique: true },
      WAITLIST_PHASE20B_SCHEMA_BLOCKERS.autoRolloutIndexIncompatible,
    ],
    [
      "automatic rollout index with non-default sort options",
      { auto_rollout_index_key_options_default: false },
      WAITLIST_PHASE20B_SCHEMA_BLOCKERS.autoRolloutIndexIncompatible,
    ],
    [
      "unvalidated canonical format constraint",
      { canonical_email_format_constraint_validated: false },
      WAITLIST_PHASE20B_SCHEMA_BLOCKERS.canonicalEmailFormatConstraintIncompatible,
    ],
    [
      "canonical format constraint with wrong definition",
      {
        canonical_email_format_constraint_definition:
          "CHECK (length(btrim(email)) > 0)",
      },
      WAITLIST_PHASE20B_SCHEMA_BLOCKERS.canonicalEmailFormatConstraintIncompatible,
    ],
  ] as const)(
    "detects incompatible schema definitions: %s",
    async (_label, override, expectedBlocker) => {
      const client = createClient({
        $queryRawUnsafe: createCatalogQuery({
          schemaRows: [{ ...healthySchemaRow, ...override }],
        }),
      });
      mockState.getClient = () => client;
      const repository = new PrismaWaitlistReadinessRepository();

      const snapshot = await repository.getDatabaseSnapshot(input);

      expect(snapshot.waitlistSchemaReady).toBe(false);
      expect(snapshot.waitlistSchemaBlockers).toEqual([expectedBlocker]);
    },
  );

  it("fails closed without leaking errors when the schema catalog query fails", async () => {
    const client = createClient({
      $queryRawUnsafe: createCatalogQuery({
        schemaError: new Error(
          "password authentication failed for postgresql://secret@127.0.0.1/db",
        ),
      }),
    });
    mockState.getClient = () => client;
    const repository = new PrismaWaitlistReadinessRepository();

    const snapshot = await repository.getDatabaseSnapshot(input);

    expect(snapshot.reachable).toBe(true);
    expect(snapshot.authSchemaReady).toBe(true);
    expect(snapshot.waitlistSchemaReady).toBe(false);
    expect(snapshot.waitlistSchemaBlockers).toEqual([
      WAITLIST_PHASE20B_SCHEMA_BLOCKERS.schemaCheckFailed,
    ]);
    expect(JSON.stringify(snapshot)).not.toContain("postgresql://");
    expect(JSON.stringify(snapshot)).not.toContain("secret");
  });

  it("selects oldest pending records by creation order independent of retry schedule", async () => {
    const client = createClient();
    const confirmationCreatedAt = new Date("2027-01-01T00:00:00.000Z");
    const campaignCreatedAt = new Date("2027-01-02T00:00:00.000Z");
    client.waitlistRegistration.count
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(0);
    client.waitlistRegistration.findFirst.mockResolvedValueOnce({
      createdAt: confirmationCreatedAt,
    });
    client.launchCampaignRecipient.count
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(2)
      .mockResolvedValueOnce(3);
    client.launchCampaignRecipient.findFirst.mockResolvedValueOnce({
      createdAt: campaignCreatedAt,
    });
    mockState.getClient = () => client;
    const repository = new PrismaWaitlistReadinessRepository();

    const snapshot = await repository.getDatabaseSnapshot(input);

    expect(client.waitlistRegistration.findFirst).toHaveBeenCalledWith({
      where: { confirmationEmailStatus: "PENDING" },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { createdAt: true },
    });
    expect(client.launchCampaignRecipient.findFirst).toHaveBeenCalledWith({
      where: { status: "PENDING" },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { createdAt: true },
    });
    expect(snapshot).toEqual({
      reachable: true,
      authSchemaReady: true,
      waitlistSchemaReady: true,
      waitlistSchemaBlockers: [],
      confirmationEmail: {
        pendingCount: 1,
        oldestPendingAt: confirmationCreatedAt.toISOString(),
        oldestPendingAgeSeconds: 950_400,
        failedCount: 1,
        staleSendingCount: 0,
        ...EMPTY_CONFIRMATION_EXTRA,
        ineligibleOrExpiredCount: 1,
      },
      campaignRecipients: {
        pendingCount: 1,
        oldestPendingAt: campaignCreatedAt.toISOString(),
        oldestPendingAgeSeconds: 864_000,
        failedCount: 2,
        staleSendingCount: 3,
      },
    });
  });

  it("reports authSchemaReady=false when a required authentication table is missing", async () => {
    const client = createClient({
      $queryRawUnsafe: createCatalogQuery({
        authTables: [{ table_name: "User" }, { table_name: "RefreshToken" }],
      }),
    });
    mockState.getClient = () => client;
    const repository = new PrismaWaitlistReadinessRepository();

    const snapshot = await repository.getDatabaseSnapshot(input);
    expect(snapshot.reachable).toBe(true);
    expect(snapshot.authSchemaReady).toBe(false);
    expect(snapshot.waitlistSchemaReady).toBe(true);
    expect(snapshot.waitlistSchemaBlockers).toEqual([]);
  });

  it("returns null oldest-pending fields for an empty queue", async () => {
    const client = createClient();
    mockState.getClient = () => client;
    const repository = new PrismaWaitlistReadinessRepository();

    const snapshot = await repository.getDatabaseSnapshot(input);

    expect(snapshot.reachable).toBe(true);
    expect(snapshot.waitlistSchemaReady).toBe(true);
    expect(snapshot.waitlistSchemaBlockers).toEqual([]);
    expect(snapshot.confirmationEmail).toMatchObject({
      pendingCount: 0,
      oldestPendingAt: null,
      oldestPendingAgeSeconds: null,
    });
    expect(snapshot.campaignRecipients).toMatchObject({
      pendingCount: 0,
      oldestPendingAt: null,
      oldestPendingAgeSeconds: null,
    });
  });
});

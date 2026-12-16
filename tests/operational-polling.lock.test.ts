import { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

type ClaimRow = {
  deliveryId: string;
  claimToken: string;
  claimedAt: Date;
  expiresAt: Date;
};

const mockState = vi.hoisted(() => ({
  client: null as unknown,
  env: {
    DATABASE_URL: "postgres://fake/db" as string | undefined,
    NODE_ENV: "test" as string,
  },
}));

vi.mock("../src/config/database.js", () => ({
  getPrismaClient: () => mockState.client,
}));

vi.mock("../src/config/env.js", () => ({
  env: mockState.env,
}));

import { OperationalPollingLock } from "../src/modules/operations/operational-polling.lock.js";

type ClaimWhere = {
  deliveryId: string;
  expiresAt?: { lte?: Date; gt?: Date };
  claimToken?: string;
};

function matchesWhere(row: ClaimRow, where: ClaimWhere): boolean {
  if (row.deliveryId !== where.deliveryId) return false;
  if (where.claimToken && row.claimToken !== where.claimToken) return false;
  if (
    where.expiresAt?.lte &&
    row.expiresAt.getTime() > where.expiresAt.lte.getTime()
  ) {
    return false;
  }
  if (
    where.expiresAt?.gt &&
    row.expiresAt.getTime() <= where.expiresAt.gt.getTime()
  ) {
    return false;
  }
  return true;
}

function createFakePrisma() {
  const claims = new Map<string, ClaimRow>();
  let failNextTransaction = false;
  let failNextDelete = false;

  const client = {
    $transaction: async <T>(
      fn: (tx: {
        operationalPollingClaim: {
          deleteMany: (args: { where: ClaimWhere }) => Promise<{ count: number }>;
          updateMany: (args: {
            where: ClaimWhere;
            data: { expiresAt: Date };
          }) => Promise<{ count: number }>;
          create: (args: { data: ClaimRow }) => Promise<ClaimRow>;
        };
      }) => Promise<T>,
    ): Promise<T> => {
      if (failNextTransaction) {
        failNextTransaction = false;
        throw new Error("database unavailable");
      }
      const tx = {
        operationalPollingClaim: {
          deleteMany: async (args: { where: ClaimWhere }) => {
            if (failNextDelete) {
              failNextDelete = false;
              throw new Error("delete failed");
            }
            const existing = claims.get(args.where.deliveryId);
            if (!existing || !matchesWhere(existing, args.where)) {
              return { count: 0 };
            }
            claims.delete(args.where.deliveryId);
            return { count: 1 };
          },
          updateMany: async (args: {
            where: ClaimWhere;
            data: { expiresAt: Date };
          }) => {
            const existing = claims.get(args.where.deliveryId);
            if (!existing || !matchesWhere(existing, args.where)) {
              return { count: 0 };
            }
            claims.set(existing.deliveryId, {
              ...existing,
              expiresAt: args.data.expiresAt,
            });
            return { count: 1 };
          },
          create: async (args: { data: ClaimRow }) => {
            if (claims.has(args.data.deliveryId)) {
              throw new Prisma.PrismaClientKnownRequestError(
                "Unique constraint failed on deliveryId",
                {
                  code: "P2002",
                  clientVersion: "test",
                  meta: { target: ["deliveryId"] },
                },
              );
            }
            claims.set(args.data.deliveryId, args.data);
            return args.data;
          },
        },
      };
      return fn(tx);
    },
  };

  return {
    client,
    claims,
    failNextTransaction: () => {
      failNextTransaction = true;
    },
    failNextDelete: () => {
      failNextDelete = true;
    },
  };
}

describe("OperationalPollingLock (database claim row)", () => {
  let fake: ReturnType<typeof createFakePrisma>;

  beforeEach(() => {
    fake = createFakePrisma();
    mockState.client = fake.client;
    mockState.env.DATABASE_URL = "postgres://fake/db";
    mockState.env.NODE_ENV = "test";
  });

  it("prevents two lock instances from claiming the same delivery concurrently", async () => {
    const lockA = new OperationalPollingLock();
    const lockB = new OperationalPollingLock();

    const [leaseA, leaseB] = await Promise.all([
      lockA.tryAcquire("delivery-1"),
      lockB.tryAcquire("delivery-1"),
    ]);

    expect([leaseA, leaseB].filter(Boolean)).toHaveLength(1);
    expect(fake.claims.size).toBe(1);

    const winner = leaseA ?? leaseB;
    await winner!.release();
    expect(fake.claims.size).toBe(0);

    const reclaimed = await lockB.tryAcquire("delivery-1");
    expect(reclaimed).not.toBeNull();
    await reclaimed!.release();
  });

  it("releases only the owner's claim token", async () => {
    const lock = new OperationalPollingLock();
    const firstLease = await lock.tryAcquire("delivery-1");
    await firstLease!.release();

    const secondLease = await lock.tryAcquire("delivery-1");
    expect(secondLease).not.toBeNull();

    // Stale release of the first claim must not remove the new claim.
    await firstLease!.release();
    expect(fake.claims.get("delivery-1")).toBeTruthy();

    const other = new OperationalPollingLock();
    expect(await other.tryAcquire("delivery-1")).toBeNull();
    await secondLease!.release();
  });

  it("renews a held lease and extends its expiry", async () => {
    vi.useFakeTimers();
    try {
      const start = new Date("2026-12-15T12:00:00.000Z");
      vi.setSystemTime(start);
      const lock = new OperationalPollingLock({ leaseMs: 60_000 });
      const lease = await lock.tryAcquire("delivery-1");
      const initialExpiry = fake.claims.get("delivery-1")!.expiresAt.getTime();

      await vi.advanceTimersByTimeAsync(1000);
      const renewed = await lease!.renew();

      expect(renewed).toBe(true);
      expect(fake.claims.get("delivery-1")!.expiresAt.getTime()).toBeGreaterThan(
        initialExpiry,
      );
      await lease!.release();
    } finally {
      vi.useRealTimers();
    }
  });

  it("prevents an expired owner from renewing or releasing a claim acquired by another worker", async () => {
    const lockA = new OperationalPollingLock({ leaseMs: 60_000 });
    const lockB = new OperationalPollingLock({ leaseMs: 60_000 });
    const leaseA = await lockA.tryAcquire("delivery-1");

    // Simulate lease expiration, then worker B reclaims it.
    fake.claims.get("delivery-1")!.expiresAt = new Date(Date.now() - 1000);
    const leaseB = await lockB.tryAcquire("delivery-1");
    expect(leaseB).not.toBeNull();
    const claimB = fake.claims.get("delivery-1")!;
    const claimBExpiry = claimB.expiresAt.getTime();

    const renewedByA = await leaseA!.renew();
    expect(renewedByA).toBe(false);
    expect(fake.claims.get("delivery-1")!.claimToken).toBe(claimB.claimToken);
    expect(fake.claims.get("delivery-1")!.expiresAt.getTime()).toBe(
      claimBExpiry,
    );

    await leaseA!.release();
    expect(fake.claims.get("delivery-1")!.claimToken).toBe(claimB.claimToken);
    await leaseB!.release();
  });

  it("reclaims an expired claim", async () => {
    fake.claims.set("delivery-1", {
      deliveryId: "delivery-1",
      claimToken: "stale-token",
      claimedAt: new Date(Date.now() - 600_000),
      expiresAt: new Date(Date.now() - 1_000),
    });
    const lock = new OperationalPollingLock();

    const lease = await lock.tryAcquire("delivery-1");
    expect(lease).not.toBeNull();
    expect(fake.claims.get("delivery-1")?.claimToken).not.toBe("stale-token");
    await lease!.release();
  });

  it("auto-renews a held lease before it expires", async () => {
    vi.useFakeTimers();
    try {
      const lock = new OperationalPollingLock({
        leaseMs: 1000,
        renewIntervalMs: 400,
      });
      const lease = await lock.tryAcquire("delivery-1");
      const initialExpiry = fake.claims.get("delivery-1")!.expiresAt.getTime();

      await vi.advanceTimersByTimeAsync(400);

      expect(fake.claims.get("delivery-1")!.expiresAt.getTime()).toBeGreaterThan(
        initialExpiry,
      );
      await lease!.release();
    } finally {
      vi.useRealTimers();
    }
  });

  it("surfaces database errors instead of silently falling back", async () => {
    const lock = new OperationalPollingLock();
    fake.failNextTransaction();

    await expect(lock.tryAcquire("delivery-1")).rejects.toThrow(
      "database unavailable",
    );
  });

  it("surfaces release errors", async () => {
    const lock = new OperationalPollingLock();
    const lease = await lock.tryAcquire("delivery-1");
    fake.failNextDelete();

    await expect(lease!.release()).rejects.toThrow("delete failed");
  });

  it("throws in production without a database URL", async () => {
    mockState.env.DATABASE_URL = undefined;
    mockState.env.NODE_ENV = "production";
    const lock = new OperationalPollingLock();

    await expect(lock.tryAcquire("delivery-1")).rejects.toThrow(/DATABASE_URL/);
  });
});

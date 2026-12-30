import { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

type ClaimRow = {
  jobName: string;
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

import { DatabaseScheduledJobLock } from "../src/modules/operations/scheduled-job.lock.js";

function createFakePrisma() {
  const claims = new Map<string, ClaimRow>();
  const client = {
    $transaction: async <T>(
      fn: (tx: {
        scheduledJobClaim: {
          deleteMany: (args: {
            where: {
              jobName: string;
              expiresAt?: { lte: Date };
              claimToken?: string;
            };
          }) => Promise<{ count: number }>;
          create: (args: { data: ClaimRow }) => Promise<ClaimRow>;
        };
      }) => Promise<T>,
    ): Promise<T> => {
      const tx = {
        scheduledJobClaim: {
          deleteMany: async (args: {
            where: {
              jobName: string;
              expiresAt?: { lte: Date };
              claimToken?: string;
            };
          }) => {
            const existing = claims.get(args.where.jobName);
            if (!existing) return { count: 0 };
            if (
              args.where.expiresAt &&
              existing.expiresAt.getTime() > args.where.expiresAt.lte.getTime()
            ) {
              return { count: 0 };
            }
            if (
              args.where.claimToken &&
              existing.claimToken !== args.where.claimToken
            ) {
              return { count: 0 };
            }
            claims.delete(args.where.jobName);
            return { count: 1 };
          },
          create: async (args: { data: ClaimRow }) => {
            if (claims.has(args.data.jobName)) {
              throw new Prisma.PrismaClientKnownRequestError(
                "Unique constraint failed on jobName",
                {
                  code: "P2002",
                  clientVersion: "test",
                  meta: { target: ["jobName"] },
                },
              );
            }
            claims.set(args.data.jobName, args.data);
            return args.data;
          },
        },
      };
      return fn(tx);
    },
  };
  return { client, claims };
}

describe("DatabaseScheduledJobLock", () => {
  let fake: ReturnType<typeof createFakePrisma>;

  beforeEach(() => {
    fake = createFakePrisma();
    mockState.client = fake.client;
    mockState.env.DATABASE_URL = "postgres://fake/db";
    mockState.env.NODE_ENV = "test";
  });

  it("allows only one instance to claim a job scope", async () => {
    const lockA = new DatabaseScheduledJobLock();
    const lockB = new DatabaseScheduledJobLock();

    const [releaseA, releaseB] = await Promise.all([
      lockA.tryAcquire("refund-reconciliation", 60_000),
      lockB.tryAcquire("refund-reconciliation", 60_000),
    ]);

    expect([releaseA, releaseB].filter(Boolean)).toHaveLength(1);
    expect(fake.claims.size).toBe(1);

    const winner = releaseA ?? releaseB;
    await winner!();
    expect(fake.claims.size).toBe(0);
  });

  it("does not let a stale owner release a newer claim", async () => {
    const lock = new DatabaseScheduledJobLock();
    const releaseFirst = await lock.tryAcquire("refund-reconciliation", 60_000);
    await releaseFirst!();

    const releaseSecond = await lock.tryAcquire("refund-reconciliation", 60_000);
    expect(releaseSecond).not.toBeNull();
    await releaseFirst!();
    expect(fake.claims.get("refund-reconciliation")).toBeTruthy();
    expect(
      await new DatabaseScheduledJobLock().tryAcquire("refund-reconciliation"),
    ).toBeNull();
    await releaseSecond!();
  });

  it("reclaims an expired job claim", async () => {
    fake.claims.set("refund-reconciliation", {
      jobName: "refund-reconciliation",
      claimToken: "expired-token",
      claimedAt: new Date(Date.now() - 120_000),
      expiresAt: new Date(Date.now() - 1000),
    });
    const lock = new DatabaseScheduledJobLock();

    const release = await lock.tryAcquire("refund-reconciliation", 60_000);
    expect(release).not.toBeNull();
    expect(fake.claims.get("refund-reconciliation")?.claimToken).not.toBe(
      "expired-token",
    );
    await release!();
  });
});

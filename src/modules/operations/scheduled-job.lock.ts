import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { getPrismaClient } from "../../config/database.js";
import { env } from "../../config/env.js";
import { logger } from "../../config/logger.js";

export const DEFAULT_SCHEDULED_JOB_LEASE_MS = 15 * 60 * 1000;

export interface IScheduledJobLock {
  /** Returns a release function when this caller owns `jobName`, else null. */
  tryAcquire(jobName: string, leaseMs?: number): Promise<(() => Promise<void>) | null>;
}

/**
 * Cross-instance lease claim for scheduled background jobs (one owner per
 * jobName). Claim acquisition and release are transactional; expired claims
 * are reclaimable. Release only deletes the caller's own claim token.
 */
export class DatabaseScheduledJobLock implements IScheduledJobLock {
  private readonly inFlight = new Set<string>();

  async tryAcquire(
    jobName: string,
    leaseMs: number = DEFAULT_SCHEDULED_JOB_LEASE_MS,
  ): Promise<(() => Promise<void>) | null> {
    if (this.inFlight.has(jobName)) {
      return null;
    }

    if (!env.DATABASE_URL) {
      if (env.NODE_ENV === "production") {
        throw new Error(
          "DATABASE_URL is required for cross-instance scheduled job locks.",
        );
      }
      this.inFlight.add(jobName);
      return async () => {
        this.inFlight.delete(jobName);
      };
    }

    const claimToken = randomUUID();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + leaseMs);
    this.inFlight.add(jobName);

    let acquired: boolean;
    try {
      acquired = await getPrismaClient().$transaction(async (tx) => {
        await tx.scheduledJobClaim.deleteMany({
          where: { jobName, expiresAt: { lte: now } },
        });
        try {
          await tx.scheduledJobClaim.create({
            data: { jobName, claimToken, expiresAt },
          });
          return true;
        } catch (error) {
          if (
            error instanceof Prisma.PrismaClientKnownRequestError &&
            error.code === "P2002"
          ) {
            return false;
          }
          throw error;
        }
      });
    } catch (error) {
      this.inFlight.delete(jobName);
      logger.error({ jobName, err: error }, "scheduled_job_claim_acquire_failed");
      throw error;
    }

    if (!acquired) {
      this.inFlight.delete(jobName);
      return null;
    }

    return async () => {
      try {
        await getPrismaClient().$transaction(async (tx) => {
          await tx.scheduledJobClaim.deleteMany({
            where: { jobName, claimToken },
          });
        });
      } catch (error) {
        logger.error({ jobName, err: error }, "scheduled_job_claim_release_failed");
        throw error;
      } finally {
        this.inFlight.delete(jobName);
      }
    };
  }
}

export class InMemoryScheduledJobLock implements IScheduledJobLock {
  private readonly inFlight = new Set<string>();

  async tryAcquire(jobName: string): Promise<(() => Promise<void>) | null> {
    if (this.inFlight.has(jobName)) {
      return null;
    }
    this.inFlight.add(jobName);
    return async () => {
      this.inFlight.delete(jobName);
    };
  }
}

export const scheduledJobLock = new DatabaseScheduledJobLock();

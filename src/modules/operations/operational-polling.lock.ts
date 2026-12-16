import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { getPrismaClient } from "../../config/database.js";
import { env } from "../../config/env.js";
import { logger } from "../../config/logger.js";

/**
 * Lease duration for a delivery poll claim. Provider calls are bounded by
 * provider timeout (configured max 120s) plus auth wait/tracking overhead; the
 * lease is renewed periodically while held so long polls do not lose ownership.
 */
export const OPERATIONAL_POLL_CLAIM_LEASE_MS = 5 * 60 * 1000;
export const OPERATIONAL_POLL_CLAIM_RENEW_INTERVAL_MS = 60 * 1000;

export type OperationalPollingLease = {
  /** Extend ownership only if this claim token is still unexpired; false if lost. */
  renew(): Promise<boolean>;
  release(): Promise<void>;
};

export interface IOperationalPollingLock {
  tryAcquire(deliveryId: string): Promise<OperationalPollingLease | null>;
}

export type OperationalPollingLockOptions = {
  leaseMs?: number;
  renewIntervalMs?: number;
};

/**
 * Combines an in-process guard with a database-backed claim row so concurrent
 * poll cycles (including across multiple app instances) do not process the
 * same delivery.
 *
 * Claiming writes one row keyed by deliveryId inside a transaction (deleting an
 * expired claim first); the unique primary key makes concurrent claimants race
 * atomically. While held, the lease is renewed with a conditional update on
 * (deliveryId, claimToken, expiresAt > now) so an expired or superseded owner
 * can never renew or release another worker's claim. Release deletes only the
 * caller's own claim token, also inside a transaction.
 */
export class OperationalPollingLock implements IOperationalPollingLock {
  private readonly inFlight = new Set<string>();
  private readonly leaseMs: number;
  private readonly renewIntervalMs: number;

  constructor(options: OperationalPollingLockOptions = {}) {
    this.leaseMs = options.leaseMs ?? OPERATIONAL_POLL_CLAIM_LEASE_MS;
    this.renewIntervalMs =
      options.renewIntervalMs ?? OPERATIONAL_POLL_CLAIM_RENEW_INTERVAL_MS;
  }

  async tryAcquire(deliveryId: string): Promise<OperationalPollingLease | null> {
    if (this.inFlight.has(deliveryId)) {
      return null;
    }

    if (!env.DATABASE_URL) {
      if (env.NODE_ENV === "production") {
        throw new Error(
          "DATABASE_URL is required for cross-instance operational polling locks.",
        );
      }
      return this.createInProcessLease(deliveryId);
    }

    const claimToken = randomUUID();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + this.leaseMs);
    this.inFlight.add(deliveryId);

    let acquired: boolean;
    try {
      acquired = await getPrismaClient().$transaction(async (tx) => {
        await tx.operationalPollingClaim.deleteMany({
          where: {
            deliveryId,
            expiresAt: { lte: now },
          },
        });
        try {
          await tx.operationalPollingClaim.create({
            data: { deliveryId, claimToken, expiresAt },
          });
          return true;
        } catch (error) {
          if (
            error instanceof Prisma.PrismaClientKnownRequestError &&
            error.code === "P2002"
          ) {
            // Another poller holds a live claim.
            return false;
          }
          throw error;
        }
      });
    } catch (error) {
      this.inFlight.delete(deliveryId);
      logger.error(
        { deliveryId, err: error },
        "operational_polling_claim_acquire_failed",
      );
      throw error;
    }

    if (!acquired) {
      this.inFlight.delete(deliveryId);
      return null;
    }

    return this.createDatabaseLease(deliveryId, claimToken);
  }

  private createInProcessLease(deliveryId: string): OperationalPollingLease {
    this.inFlight.add(deliveryId);
    let held = true;
    return {
      renew: async () => held,
      release: async () => {
        if (!held) {
          return;
        }
        held = false;
        this.inFlight.delete(deliveryId);
      },
    };
  }

  private createDatabaseLease(
    deliveryId: string,
    claimToken: string,
  ): OperationalPollingLease {
    let released = false;
    let renewalTimer: NodeJS.Timeout | null = null;
    let renewalInFlight: Promise<boolean> | null = null;

    const clearTimer = () => {
      if (renewalTimer) {
        clearInterval(renewalTimer);
        renewalTimer = null;
      }
    };

    const renew = (): Promise<boolean> => {
      if (released) {
        return Promise.resolve(false);
      }
      if (renewalInFlight) {
        return renewalInFlight;
      }
      const now = new Date();
      const nextExpiresAt = new Date(now.getTime() + this.leaseMs);
      renewalInFlight = (async () => {
        try {
          const result = await getPrismaClient().$transaction(async (tx) =>
            tx.operationalPollingClaim.updateMany({
              where: {
                deliveryId,
                claimToken,
                expiresAt: { gt: now },
              },
              data: { expiresAt: nextExpiresAt },
            }),
          );
          if (result.count === 0) {
            clearTimer();
            logger.warn(
              { deliveryId },
              "operational_polling_claim_renewal_lost",
            );
            return false;
          }
          return true;
        } finally {
          renewalInFlight = null;
        }
      })();
      return renewalInFlight;
    };

    renewalTimer = setInterval(() => {
      void renew().catch((error: unknown) => {
        logger.error(
          {
            deliveryId,
            err: error instanceof Error ? error.message : "unknown",
          },
          "operational_polling_claim_renewal_failed",
        );
      });
    }, this.renewIntervalMs);
    renewalTimer.unref();

    return {
      renew,
      release: async () => {
        if (released) {
          return;
        }
        clearTimer();
        try {
          await getPrismaClient().$transaction(async (tx) => {
            await tx.operationalPollingClaim.deleteMany({
              where: { deliveryId, claimToken },
            });
          });
          released = true;
        } catch (error) {
          logger.error(
            { deliveryId, err: error },
            "operational_polling_claim_release_failed",
          );
          throw error;
        } finally {
          this.inFlight.delete(deliveryId);
        }
      },
    };
  }
}

export class InMemoryOperationalPollingLock implements IOperationalPollingLock {
  private readonly inFlight = new Set<string>();

  async tryAcquire(deliveryId: string): Promise<OperationalPollingLease | null> {
    if (this.inFlight.has(deliveryId)) {
      return null;
    }
    this.inFlight.add(deliveryId);
    let held = true;
    return {
      renew: async () => held,
      release: async () => {
        if (!held) {
          return;
        }
        held = false;
        this.inFlight.delete(deliveryId);
      },
    };
  }
}

export const operationalPollingLock = new OperationalPollingLock();

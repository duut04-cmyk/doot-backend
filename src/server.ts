import { createApp } from "./app.js";
import { disconnectDatabase, getPrismaClient } from "./config/database.js";
import {
  assertDevelopmentDatabaseSchema,
  assertDevelopmentDatabaseTargets,
} from "./config/development-database-guard.js";
import { env } from "./config/env.js";
import { logger } from "./config/logger.js";
import { configureOperationalRefresh } from "./modules/operations/operational-bootstrap.js";
import { refundReconciliationScheduler } from "./modules/payment/refund-reconciliation.scheduler.js";
import { initializeProviderAdapters } from "./modules/provider/adapters/bootstrap.js";

async function bootstrap(): Promise<void> {
  // Database connections are established lazily when features need Prisma.
  // In development, verify the configured local PostgreSQL auth schema before
  // listening so a missing/migrated-schema mismatch fails clearly at startup
  // instead of only when login attempts to create a RefreshSession.
  if (env.NODE_ENV === "development") {
    assertDevelopmentDatabaseTargets({
      nodeEnv: env.NODE_ENV,
      databaseUrl: env.DATABASE_URL,
      directUrl: env.DIRECT_URL,
    });
    if (env.DATABASE_URL) {
      await assertDevelopmentDatabaseSchema(getPrismaClient(), env.NODE_ENV);
    }
  }

  initializeProviderAdapters();
  configureOperationalRefresh();
  const app = createApp();
  const server = app.listen(env.PORT, "0.0.0.0", () => {
    logger.info({ port: env.PORT, env: env.NODE_ENV }, "Dutt backend listening");
    if (env.NODE_ENV === "development") {
      console.log(`✓ Backend ready on http://localhost:${env.PORT}`);
    }
    refundReconciliationScheduler.start();
  });

  let shuttingDown = false;

  const shutdown = async (signal: string) => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;

    logger.info({ signal }, "Shutting down gracefully");

    const forcedShutdownDelayMs = Math.max(10_000, env.RESEND_SEND_TIMEOUT_MS + 5_000);
    const forcedShutdownTimer = setTimeout(() => {
      logger.error("Forced shutdown after timeout");
      process.exit(1);
    }, forcedShutdownDelayMs);
    forcedShutdownTimer.unref();

    refundReconciliationScheduler.stop();

    server.close(async (closeError) => {
      if (closeError) {
        logger.error({ err: closeError }, "Error while closing HTTP server");
      }

      try {
        await disconnectDatabase();
        logger.info("Shutdown complete");
        process.exit(0);
      } catch (error) {
        logger.error({ err: error }, "Error while disconnecting database");
        process.exit(1);
      }
    });
  };

  process.on("SIGINT", () => {
    void shutdown("SIGINT");
  });
  process.on("SIGTERM", () => {
    void shutdown("SIGTERM");
  });
}
bootstrap().catch((error: unknown) => {
  logger.error(
    {
      err: error,
      reason: error instanceof Error ? error.message : "Unknown startup error",
    },
    "Failed to start server",
  );
  process.exit(1);
});

import cookieParser from "cookie-parser";
import cors from "cors";
import express, { type Request } from "express";
import helmet from "helmet";
import swaggerUi from "swagger-ui-express";
import {
  createCorsOriginCallback,
  resolveCorsAllowedOrigins,
} from "./config/cors.config.js";
import { env } from "./config/env.js";
import { buildOpenApiDocument } from "./config/swagger.js";
import { createHttpRequestLogger } from "./config/http-request-logger.js";
import { devRequestLoggerMiddleware } from "./core/middleware/dev-request-logger.js";
import { ErrorCodes } from "./core/errors/error-codes.js";
import { errorHandlerMiddleware } from "./core/middleware/error-handler.js";
import { notFoundMiddleware } from "./core/middleware/not-found.js";
import { requestIdMiddleware } from "./core/middleware/request-id.js";
import type { AuthController } from "./modules/auth/auth.controller.js";
import type { DeliveryController } from "./modules/delivery/delivery.controller.js";
import type { WaitlistController } from "./modules/waitlist/waitlist.controller.js";
import {
  waitlistReadinessService,
  type WaitlistReadinessService,
} from "./modules/waitlist/waitlist.readiness.js";
import { createApiV1Router } from "./routes/index.js";

export function resolveSwaggerExposure(
  options?: { exposeSwagger?: boolean },
  nodeEnv: string = env.NODE_ENV,
): boolean {
  // Swagger is always disabled in production, even if an explicit option asks
  // for it, to avoid exposing API documentation on production hosts.
  if (nodeEnv === "production") {
    return false;
  }
  return options?.exposeSwagger ?? true;
}

export function createApp(options?: {
  authController?: AuthController;
  deliveryController?: DeliveryController;
  waitlistController?: WaitlistController;
  /** When false, Swagger UI is not mounted. Enabled outside production by default. */
  exposeSwagger?: boolean;
  waitlistReadinessService?: WaitlistReadinessService;
}) {
  const app = express();

  app.disable("x-powered-by");
  app.set("trust proxy", env.TRUST_PROXY_HOPS > 0 ? env.TRUST_PROXY_HOPS : false);

  app.use(helmet());
  app.use(
    cors({
      origin: createCorsOriginCallback({
        allowedOrigins: resolveCorsAllowedOrigins(
          env.FRONTEND_URL,
          env.ADMIN_FRONTEND_URL,
        ),
        nodeEnv: env.NODE_ENV,
      }),
      credentials: true,
      // Cross-origin browser clients read this header to honor 429 retry delays.
      exposedHeaders: ["Retry-After"],
    }),
  );
  app.use(cookieParser());
  app.use(requestIdMiddleware);

  if (env.NODE_ENV === "development") {
    app.use(devRequestLoggerMiddleware);
  } else if (env.NODE_ENV !== "test") {
    app.use(createHttpRequestLogger());
  }

  if (resolveSwaggerExposure(options)) {
    const openApiDocument = buildOpenApiDocument();
    app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(openApiDocument));
  }

  app.use(
    express.json({
      limit: "1mb",
      verify: (req, _res, buf) => {
        (req as Request).rawBody = buf;
      },
    }),
  );
  app.use(express.urlencoded({ extended: true }));

  app.use("/api/v1", createApiV1Router(options));

  app.get("/", (_req, res) => {
    res.status(200).json({
      success: true,
      message: "Dutt backend is running",
    });
  });

  app.get("/health", (_req, res) => {
    res.status(200).json({
      success: true,
      message: "Dutt backend is healthy",
    });
  });

  const readinessService =
    options?.waitlistReadinessService ?? waitlistReadinessService;
  app.get("/ready", async (req, res) => {
    const requestId = (req as Request).requestId ?? "unknown";
    try {
      const summary =
        typeof readinessService.getPublicReadiness === "function"
          ? await readinessService.getPublicReadiness()
          : (() => {
              throw new Error("Public readiness summary is unavailable.");
            })();
      if (summary.status === "ready") {
        res.status(200).json({
          success: true,
          data: {
            status: summary.status,
            checkedAt: summary.checkedAt,
          },
        });
        return;
      }
      res.status(503).json({
        success: false,
        error: {
          code: ErrorCodes.SERVICE_UNAVAILABLE,
          message: "Service is not ready.",
        },
        data: {
          status: summary.status,
          checkedAt: summary.checkedAt,
        },
        requestId,
      });
    } catch {
      res.status(503).json({
        success: false,
        error: {
          code: ErrorCodes.SERVICE_UNAVAILABLE,
          message: "Service is not ready.",
        },
        requestId,
      });
    }
  });

  app.use(notFoundMiddleware);
  app.use(errorHandlerMiddleware);

  return app;
}

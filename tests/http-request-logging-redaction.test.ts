import { Writable } from "node:stream";
import express, { type Request, type Response } from "express";
import pino, { type Logger } from "pino";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createHttpRequestLogger } from "../src/config/http-request-logger.js";
import {
  sanitizeRequestPath,
  serializeSafeError,
  serializeSafeRequest,
  serializeSafeResponse,
} from "../src/config/log-redaction.js";
import { buildLoggerOptions } from "../src/config/logger.js";
import { devRequestLoggerMiddleware } from "../src/core/middleware/dev-request-logger.js";
import { requestIdMiddleware } from "../src/core/middleware/request-id.js";

const SYNTHETIC_BEARER = "synthetic-bearer-credential-0001";
const SYNTHETIC_COOKIE = "synthetic-cookie-session-0002";
const SYNTHETIC_SET_COOKIE = "synthetic-set-cookie-session-0003";
const SYNTHETIC_EMAIL = "synthetic-email-0004@example.test";
const SYNTHETIC_ACCESS_TOKEN = "synthetic-access-query-token-0005";
const SYNTHETIC_REFRESH_TOKEN = "synthetic-refresh-query-token-0006";
const SYNTHETIC_API_KEY = "synthetic-api-key-query-0007";
const SYNTHETIC_NESTED_SECRET = "synthetic-nested-error-secret-0008";
const SYNTHETIC_NESTED_REQUEST_SECRET = "synthetic-nested-request-secret-0009";
const SYNTHETIC_NESTED_COOKIE = "synthetic-nested-cookie-0010";
const SYNTHETIC_QUERY_TOKEN = "synthetic-child-query-token-0011";
const SYNTHETIC_BODY_SECRET = "synthetic-child-body-secret-0012";
const SYNTHETIC_ERROR_CODE = "SYNTHETIC_SAFE_CODE";

type UnknownRecord = Record<string, unknown>;

type CapturedLogs = {
  logger: Logger;
  lines: string[];
  records: () => UnknownRecord[];
  text: () => string;
};

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function createCapturedLogger(): CapturedLogs {
  const lines: string[] = [];
  const stream = new Writable({
    write(
      chunk: Buffer | string,
      _encoding: BufferEncoding,
      callback: (error?: Error | null) => void,
    ) {
      const text = typeof chunk === "string" ? chunk : chunk.toString("utf8");
      for (const line of text.split("\n")) {
        if (line.trim().length > 0) {
          lines.push(line);
        }
      }
      callback();
    },
  });
  const logger = pino(buildLoggerOptions({ level: "info" }), stream);
  return {
    logger,
    lines,
    records: () => {
      const parsed: UnknownRecord[] = [];
      for (const line of lines) {
        try {
          const value: unknown = JSON.parse(line);
          if (isRecord(value)) {
            parsed.push(value);
          }
        } catch {
          // Ignore non-JSON lines in the in-memory capture.
        }
      }
      return parsed;
    },
    text: () => lines.join("\n"),
  };
}

async function settleLogs(): Promise<void> {
  await new Promise<void>((resolve) => setTimeout(resolve, 25));
}

function expectNoSensitiveValues(logText: string, values: string[]): void {
  for (const value of values) {
    expect(logText).not.toContain(value);
  }
}

function createNestedError(): Error {
  const inner = Object.assign(new Error(`inner ${SYNTHETIC_NESTED_SECRET}`), {
    code: "INNER_ERROR",
    statusCode: 502,
    headers: {
      authorization: `Bearer ${SYNTHETIC_NESTED_SECRET}`,
      cookie: `inner=${SYNTHETIC_NESTED_COOKIE}`,
    },
    request: {
      url: `/inner?access_token=${SYNTHETIC_NESTED_REQUEST_SECRET}`,
      headers: { authorization: `Bearer ${SYNTHETIC_NESTED_SECRET}` },
    },
    body: { email: SYNTHETIC_EMAIL, token: SYNTHETIC_NESTED_REQUEST_SECRET },
  });
  const outer = Object.assign(new Error(`outer ${SYNTHETIC_NESTED_SECRET}`), {
    code: SYNTHETIC_ERROR_CODE,
    statusCode: 500,
    cause: inner,
    request: {
      url: `/outer?refresh_token=${SYNTHETIC_NESTED_REQUEST_SECRET}`,
      headers: { cookie: `outer=${SYNTHETIC_NESTED_COOKIE}` },
    },
    body: { note: SYNTHETIC_NESTED_REQUEST_SECRET },
    rawRequest: { headers: { authorization: `Bearer ${SYNTHETIC_NESTED_SECRET}` } },
  });
  return outer;
}

describe("Phase 13 request logging redaction", () => {
  it("logs useful operational metadata without request or response headers", async () => {
    const captured = createCapturedLogger();
    const app = express();
    app.use(requestIdMiddleware);
    app.use(createHttpRequestLogger(captured.logger));
    app.get("/api/v1/health", (_req, res) => {
      res.status(200).json({ success: true });
    });

    const response = await request(app)
      .get("/api/v1/health")
      .set("Authorization", `Bearer ${SYNTHETIC_BEARER}`)
      .set("Cookie", `session=${SYNTHETIC_COOKIE}`)
      .set("X-Request-Id", "phase13-request-123");
    expect(response.status).toBe(200);
    await settleLogs();

    const record = captured
      .records()
      .find((entry) => entry.msg === "request completed");
    expect(record).toBeDefined();
    expect(record?.requestId).toBe("phase13-request-123");
    expect(record?.req).toEqual({ method: "GET", url: "/api/v1/health" });
    expect(record?.res).toEqual({ statusCode: 200 });
    expect(typeof record?.responseTime).toBe("number");
    expectNoSensitiveValues(captured.text(), [
      SYNTHETIC_BEARER,
      SYNTHETIC_COOKIE,
      "authorization",
      "cookie",
      "headers",
    ]);
  });

  it("never logs authorization, cookie, set-cookie, or any sensitive query value", async () => {
    const captured = createCapturedLogger();
    const app = express();
    app.use(requestIdMiddleware);
    app.use(createHttpRequestLogger(captured.logger));
    app.get("/api/v1/query-check", (_req, res) => {
      res.setHeader(
        "Set-Cookie",
        `doot_admin_refresh_token=${SYNTHETIC_SET_COOKIE}; HttpOnly; Path=/`,
      );
      res.status(200).json({ success: true });
    });

    const query = [
      `email=${encodeURIComponent(SYNTHETIC_EMAIL)}`,
      `access_token=${SYNTHETIC_ACCESS_TOKEN}`,
      `refresh_token=${SYNTHETIC_REFRESH_TOKEN}`,
      `api_key=${SYNTHETIC_API_KEY}`,
    ].join("&");
    const response = await request(app)
      .get(`/api/v1/query-check?${query}`)
      .set("Authorization", `Bearer ${SYNTHETIC_BEARER}`)
      .set("Cookie", `doot_admin_access_token=${SYNTHETIC_COOKIE}`);
    expect(response.status).toBe(200);
    expect(response.headers["set-cookie"]).toBeDefined();
    await settleLogs();

    const logText = captured.text();
    expectNoSensitiveValues(logText, [
      SYNTHETIC_BEARER,
      SYNTHETIC_COOKIE,
      SYNTHETIC_SET_COOKIE,
      SYNTHETIC_EMAIL,
      SYNTHETIC_ACCESS_TOKEN,
      SYNTHETIC_REFRESH_TOKEN,
      SYNTHETIC_API_KEY,
      "authorization",
      "cookie",
      "set-cookie",
      "headers",
    ]);
    expect(logText).not.toContain("?");
    expect(logText).not.toContain("access_token");
    expect(logText).not.toContain("refresh_token");
    expect(logText).not.toContain("api_key");
    expect(logText).not.toContain("email=");

    const record = captured
      .records()
      .find((entry) => entry.msg === "request completed");
    expect(record?.req).toEqual({ method: "GET", url: "/api/v1/query-check" });
    expect(record?.res).toEqual({ statusCode: 200 });
  });

  it("logs a failed authentication response safely while preserving status and correlation", async () => {
    const captured = createCapturedLogger();
    const app = express();
    app.use(requestIdMiddleware);
    app.use(createHttpRequestLogger(captured.logger));
    app.get("/api/v1/admin/waitlist", (_req, res) => {
      res.setHeader(
        "Set-Cookie",
        `doot_admin_access_token=${SYNTHETIC_SET_COOKIE}; HttpOnly; Path=/`,
      );
      res.status(401).json({
        success: false,
        error: { code: "UNAUTHORIZED", message: "Authentication required." },
      });
    });

    const response = await request(app)
      .get(
        `/api/v1/admin/waitlist?search=${encodeURIComponent(SYNTHETIC_EMAIL)}&token=${SYNTHETIC_ACCESS_TOKEN}`,
      )
      .set("Authorization", `Bearer ${SYNTHETIC_BEARER}`)
      .set("Cookie", `doot_admin_refresh_token=${SYNTHETIC_COOKIE}`)
      .set("X-Request-Id", "phase13-auth-failure-456");
    expect(response.status).toBe(401);
    await settleLogs();

    const logText = captured.text();
    expectNoSensitiveValues(logText, [
      SYNTHETIC_BEARER,
      SYNTHETIC_COOKIE,
      SYNTHETIC_SET_COOKIE,
      SYNTHETIC_EMAIL,
      SYNTHETIC_ACCESS_TOKEN,
      "authorization",
      "cookie",
      "set-cookie",
      "headers",
    ]);
    const record = captured
      .records()
      .find((entry) => entry.msg === "request completed");
    expect(record?.requestId).toBe("phase13-auth-failure-456");
    expect(record?.req).toEqual({ method: "GET", url: "/api/v1/admin/waitlist" });
    expect(record?.res).toEqual({ statusCode: 401 });
  });

  it("serializes nested request errors and child-logger request data safely", async () => {
    const captured = createCapturedLogger();
    const app = express();
    app.use(requestIdMiddleware);
    app.use(createHttpRequestLogger(captured.logger));
    app.get("/api/v1/nested-error", (req: Request, res: Response) => {
      const error = createNestedError();
      (res as Response & { err?: Error }).err = error;
      req.log.error(
        {
          err: error,
          req,
          res,
          headers: req.headers,
          query: req.query,
          body: { email: SYNTHETIC_EMAIL, token: SYNTHETIC_BODY_SECRET },
          nested: {
            request: {
              url: `/nested?access_token=${SYNTHETIC_QUERY_TOKEN}`,
              headers: { authorization: `Bearer ${SYNTHETIC_NESTED_SECRET}` },
            },
          },
        },
        "synthetic nested request failure",
      );
      res.status(500).json({
        success: false,
        error: { code: "SYNTHETIC_FAILURE", message: "Synthetic failure" },
      });
    });

    const response = await request(app)
      .get(
        `/api/v1/nested-error?email=${encodeURIComponent(SYNTHETIC_EMAIL)}&token=${SYNTHETIC_QUERY_TOKEN}`,
      )
      .set("Authorization", `Bearer ${SYNTHETIC_BEARER}`)
      .set("Cookie", `doot_admin_access_token=${SYNTHETIC_COOKIE}`);
    expect(response.status).toBe(500);
    await settleLogs();

    const logText = captured.text();
    expectNoSensitiveValues(logText, [
      SYNTHETIC_BEARER,
      SYNTHETIC_COOKIE,
      SYNTHETIC_EMAIL,
      SYNTHETIC_QUERY_TOKEN,
      SYNTHETIC_BODY_SECRET,
      SYNTHETIC_NESTED_SECRET,
      SYNTHETIC_NESTED_REQUEST_SECRET,
      SYNTHETIC_NESTED_COOKIE,
      "headers",
      "authorization",
      "cookie",
      "body",
      "query",
      "stack",
    ]);

    const childRecord = captured
      .records()
      .find((entry) => entry.msg === "synthetic nested request failure");
    expect(childRecord).toBeDefined();
    expect(childRecord?.err).toMatchObject({
      type: "Error",
      code: SYNTHETIC_ERROR_CODE,
      statusCode: 500,
      cause: { type: "Error", code: "INNER_ERROR", statusCode: 502 },
    });
    expect(childRecord?.req).toEqual({
      method: "GET",
      url: "/api/v1/nested-error",
    });
    expect(childRecord).not.toHaveProperty("headers");
    expect(childRecord).not.toHaveProperty("query");
    expect(childRecord).not.toHaveProperty("body");
    expect(childRecord?.nested).toEqual({});

    const errorRecord = captured
      .records()
      .find((entry) => entry.msg === "request errored");
    expect(errorRecord).toBeDefined();
    expect(errorRecord?.err).toMatchObject({
      type: "Error",
      code: SYNTHETIC_ERROR_CODE,
      statusCode: 500,
    });
    expect(errorRecord?.req).toEqual({
      method: "GET",
      url: "/api/v1/nested-error",
    });
    expect(errorRecord?.res).toEqual({ statusCode: 500 });
  });

  it("keeps the shared backend logger error serializer safe for nested errors", async () => {
    const captured = createCapturedLogger();
    const error = createNestedError();
    captured.logger.error(
      {
        err: error,
        requestId: "phase13-root-logger-789",
        path: "/api/v1/nested-error",
        method: "GET",
        statusCode: 500,
        code: "INTERNAL_ERROR",
      },
      "Request failed",
    );
    await settleLogs();

    const logText = captured.text();
    expectNoSensitiveValues(logText, [
      SYNTHETIC_NESTED_SECRET,
      SYNTHETIC_NESTED_REQUEST_SECRET,
      SYNTHETIC_NESTED_COOKIE,
      SYNTHETIC_EMAIL,
      "headers",
      "authorization",
      "cookie",
      "body",
      "query",
      "stack",
    ]);
    const record = captured.records().find((entry) => entry.msg === "Request failed");
    expect(record).toBeDefined();
    expect(record?.err).toMatchObject({
      type: "Error",
      code: SYNTHETIC_ERROR_CODE,
      statusCode: 500,
      cause: { type: "Error", code: "INNER_ERROR", statusCode: 502 },
    });
    expect(record?.requestId).toBe("phase13-root-logger-789");
  });

  it("sanitizes URL-like arrays and nested array objects without leaking query secrets", async () => {
    const captured = createCapturedLogger();
    captured.logger.info(
      {
        urls: [
          `/api/v1/test?token=${SYNTHETIC_ACCESS_TOKEN}`,
          `/api/v1/other?email=${encodeURIComponent(SYNTHETIC_EMAIL)}`,
        ],
        tokens: [SYNTHETIC_ACCESS_TOKEN],
        emails: [SYNTHETIC_EMAIL],
        nested: {
          tokens: [SYNTHETIC_REFRESH_TOKEN],
          array: [
            {
              authorization: `Bearer ${SYNTHETIC_BEARER}`,
              cookie: `session=${SYNTHETIC_COOKIE}`,
              token: SYNTHETIC_ACCESS_TOKEN,
              cardNumber: "4111111111111111",
              email: SYNTHETIC_EMAIL,
              visible: "kept",
            },
          ],
        },
      },
      "array sanitization probe",
    );
    await settleLogs();
    const logText = captured.text();
    expectNoSensitiveValues(logText, [
      SYNTHETIC_ACCESS_TOKEN,
      SYNTHETIC_REFRESH_TOKEN,
      SYNTHETIC_EMAIL,
      SYNTHETIC_BEARER,
      SYNTHETIC_COOKIE,
      "4111111111111111",
      "authorization",
      "cookie",
      "token",
    ]);
    const record = captured
      .records()
      .find((entry) => entry.msg === "array sanitization probe");
    expect(record?.urls).toEqual(["/api/v1/test", "/api/v1/other"]);
    expect(record?.nested).toEqual({ array: [{ visible: "kept" }] });
  });

  it("strips raw query strings from the development request logger", async () => {
    const consoleSpy = vi.spyOn(console, "log").mockImplementation(() => undefined);
    try {
      const app = express();
      app.use(requestIdMiddleware);
      app.use(devRequestLoggerMiddleware);
      app.get("/api/v1/dev-check", (_req, res) => {
        res.status(200).json({ success: true });
      });

      const response = await request(app).get(
        `/api/v1/dev-check?email=${encodeURIComponent(SYNTHETIC_EMAIL)}&token=${SYNTHETIC_ACCESS_TOKEN}`,
      );
      expect(response.status).toBe(200);
      await settleLogs();

      const output = consoleSpy.mock.calls
        .map((args) => args.map((arg) => String(arg)).join(" "))
        .join("\n");
      expect(output).toContain("GET /api/v1/dev-check 200 in");
      expectNoSensitiveValues(output, [
        SYNTHETIC_EMAIL,
        SYNTHETIC_ACCESS_TOKEN,
        "?",
        "email=",
        "token=",
      ]);
    } finally {
      consoleSpy.mockRestore();
    }
  });

  it("projects only allowlisted fields in standalone serializers", () => {
    const req = serializeSafeRequest({
      method: "post",
      originalUrl: `/api/v1/test?email=${SYNTHETIC_EMAIL}&token=${SYNTHETIC_ACCESS_TOKEN}`,
      headers: { authorization: `Bearer ${SYNTHETIC_BEARER}` },
      body: { secret: SYNTHETIC_BODY_SECRET },
    });
    expect(req).toEqual({ method: "POST", url: "/api/v1/test" });

    const res = serializeSafeResponse({
      statusCode: 418,
      headers: { "set-cookie": SYNTHETIC_SET_COOKIE },
    });
    expect(res).toEqual({ statusCode: 418 });

    const err = serializeSafeError(createNestedError());
    expect(err).toEqual({
      type: "Error",
      name: "Error",
      code: SYNTHETIC_ERROR_CODE,
      statusCode: 500,
      cause: {
        type: "Error",
        name: "Error",
        code: "INNER_ERROR",
        statusCode: 502,
      },
    });
    expect(sanitizeRequestPath("/path?email=x#fragment")).toBe("/path");
  });
});

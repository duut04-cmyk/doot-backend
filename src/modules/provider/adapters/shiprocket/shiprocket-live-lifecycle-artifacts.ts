import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { ProviderHttpRequest } from "../provider-http-client.js";
import { resolveProviderRequestUrl } from "../provider-http-client.js";
import type { ProviderRuntimeConfig } from "../provider-config.types.js";
import { redactProviderApiJson } from "../provider-api-redaction.js";
import { extractIdsFromHttpBodies } from "../provider-api-extract-ids.js";
import { SHIPROCKET_PROVIDER_CODE } from "./shiprocket.constants.js";

const REDACTED_HEADER_NAMES = new Set([
  "authorization",
  "x-api-key",
  "api-key",
  "x-auth-token",
]);

export type ShiprocketLiveLifecycleHttpExchangeOutcome =
  "success" | "http_error" | "timeout" | "network_error" | "parse_error";

export type ShiprocketLiveLifecycleHttpExchange = {
  sequence: number;
  timestamp: string;
  durationMs: number;
  method: string;
  path: string;
  urlHost: string;
  sanitizedHeaders: Record<string, string>;
  requestBody: unknown;
  status: number | null;
  responseBody: unknown;
  outcome: ShiprocketLiveLifecycleHttpExchangeOutcome;
  errorCategory?: string | null;
  safeErrorMessage?: string | null;
  extractedIds: {
    providerOrderId: string | null;
    shipmentId: string | null;
    awb: string | null;
    courierId: string | null;
  };
};

export type ShiprocketLiveLifecycleDbSnapshot = {
  label: string;
  timestamp: string;
  deliveryId: string | null;
  deliveryStatus: string | null;
  bookingId: string | null;
  bookingStatus: string | null;
  providerOrderId: string | null;
  providerReference: string | null;
  metadataKeys: string[];
  cancellationId?: string | null;
  cancellationStatus?: string | null;
};

export type ShiprocketLiveLifecycleArtifactRecorder = {
  runId: string;
  runDirectory: string;
  recordHttpExchange: (
    exchange: Omit<ShiprocketLiveLifecycleHttpExchange, "sequence">,
  ) => Promise<void>;
  recordDbSnapshot: (snapshot: ShiprocketLiveLifecycleDbSnapshot) => Promise<void>;
};

let activeRecorder: ShiprocketLiveLifecycleArtifactRecorder | null = null;

export function getShiprocketLiveLifecycleArtifactRecorder(): ShiprocketLiveLifecycleArtifactRecorder | null {
  return activeRecorder;
}

export function setShiprocketLiveLifecycleArtifactRecorder(
  recorder: ShiprocketLiveLifecycleArtifactRecorder | null,
): void {
  activeRecorder = recorder;
}

export async function createShiprocketLiveLifecycleArtifactRecorder(input: {
  runId: string;
  reportsRoot?: string;
}): Promise<ShiprocketLiveLifecycleArtifactRecorder> {
  const reportsRoot =
    input.reportsRoot ?? join(process.cwd(), "reports", "shiprocket-live-lifecycle");
  const runDirectory = join(reportsRoot, input.runId);
  await mkdir(reportsRoot, { recursive: true });
  await mkdir(runDirectory, { recursive: false });

  let sequence = 0;

  const recorder: ShiprocketLiveLifecycleArtifactRecorder = {
    runId: input.runId,
    runDirectory,
    recordHttpExchange: async (exchange) => {
      sequence += 1;
      const payload: ShiprocketLiveLifecycleHttpExchange = {
        sequence,
        ...exchange,
        sanitizedHeaders: sanitizeHeaders(exchange.sanitizedHeaders),
        requestBody: redactProviderApiJson(exchange.requestBody),
        responseBody: redactProviderApiJson(exchange.responseBody),
      };
      const base = `${String(sequence).padStart(3, "0")}-${slugifyPath(exchange.path)}`;
      await writeFile(
        join(runDirectory, `${base}-exchange.json`),
        JSON.stringify(payload, null, 2),
        "utf8",
      );
    },
    recordDbSnapshot: async (snapshot) => {
      const file = join(
        runDirectory,
        `db-${slugifyPath(snapshot.label)}-${Date.now()}.json`,
      );
      await writeFile(file, JSON.stringify(snapshot, null, 2), "utf8");
    },
  };

  return recorder;
}

export function sanitizeHeaders(
  headers: Record<string, string>,
): Record<string, string> {
  const output: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    if (REDACTED_HEADER_NAMES.has(key.toLowerCase())) {
      output[key] = "[REDACTED]";
    } else {
      output[key] = value;
    }
  }
  return output;
}

export { redactProviderApiJson as redactArtifactJson } from "../provider-api-redaction.js";

export { extractIdsFromHttpBodies } from "../provider-api-extract-ids.js";

function slugifyPath(path: string): string {
  return (
    path
      .replace(/^\//, "")
      .replace(/[/:?&=]+/g, "-")
      .slice(0, 80) || "root"
  );
}

export async function maybeRecordShiprocketHttpExchange(input: {
  config: ProviderRuntimeConfig;
  request: ProviderHttpRequest;
  requestId: string;
  sanitizedHeaders: Record<string, string>;
  status: number | null;
  requestBody: unknown;
  responseBody: unknown;
  durationMs: number;
  outcome: ShiprocketLiveLifecycleHttpExchangeOutcome;
  errorCategory?: string | null;
  safeErrorMessage?: string | null;
}): Promise<void> {
  const recorder = activeRecorder;
  if (!recorder || input.config.providerCode !== SHIPROCKET_PROVIDER_CODE) {
    return;
  }

  const url = resolveProviderRequestUrl(input.config.baseUrl, input.request.path);
  let urlHost: string;
  try {
    urlHost = new URL(url).hostname;
  } catch {
    urlHost = "unknown";
  }

  await recorder.recordHttpExchange({
    timestamp: new Date().toISOString(),
    durationMs: input.durationMs,
    method: input.request.method,
    path: input.request.path,
    urlHost,
    sanitizedHeaders: input.sanitizedHeaders,
    requestBody: input.requestBody,
    status: input.status,
    responseBody: input.responseBody,
    outcome: input.outcome,
    errorCategory: input.errorCategory ?? null,
    safeErrorMessage: input.safeErrorMessage ?? null,
    extractedIds: extractIdsFromHttpBodies({
      requestBody: input.requestBody,
      responseBody: input.responseBody,
    }),
  });
}

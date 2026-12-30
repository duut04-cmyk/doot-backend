import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { PrismaClient } from "@prisma/client";
import { redactProviderApiJson } from "../../src/modules/provider/adapters/provider-api-redaction.js";

export type FirstLiveEvidenceInput = {
  runId: string;
  startedAt: string;
  git?: { branch: string | null; head: string | null };
  preflight?: Record<string, unknown>;
  stages?: Array<{ stage: string; at: string; detail?: unknown }>;
  errors?: string[];
  warnings?: string[];
};

export async function writeFirstLiveEvidenceReports(
  input: FirstLiveEvidenceInput & {
    prisma?: PrismaClient;
    correlationPrefix?: string;
  },
): Promise<{ directory: string }> {
  const directory = join(
    process.cwd(),
    "reports",
    "shiprocket-first-live-tests",
    input.runId,
  );
  await mkdir(directory, { recursive: true });

  const providerApiCalls = input.prisma
    ? await input.prisma.providerApiCall.findMany({
        where: {
          providerCode: "SHIPROCKET",
          ...(input.correlationPrefix
            ? {
                correlationId: { startsWith: input.correlationPrefix },
              }
            : { createdAt: { gte: new Date(input.startedAt) } }),
        },
        orderBy: { createdAt: "asc" },
        take: 200,
      })
    : [];

  const webhookEvents = input.prisma
    ? await input.prisma.providerWebhookEvent.findMany({
        where: {
          providerCode: "SHIPROCKET",
          receivedAt: { gte: new Date(input.startedAt) },
        },
        orderBy: { receivedAt: "asc" },
        take: 200,
      })
    : [];

  const evidenceReport = {
    runId: input.runId,
    startedAt: input.startedAt,
    git: input.git ?? null,
    preflight: input.preflight ?? null,
    stages: input.stages ?? [],
    errors: input.errors ?? [],
    warnings: input.warnings ?? [],
    providerApiCalls: providerApiCalls.map((row) => ({
      id: row.id,
      correlationId: row.correlationId,
      operation: row.operation,
      httpMethod: row.httpMethod,
      endpointPath: row.endpointPath.split("?")[0],
      httpStatus: row.httpStatus,
      success: row.success,
      providerOrderId: row.providerOrderId,
      providerShipmentId: row.providerShipmentId,
      providerAwb: row.providerAwb,
      createdAt: row.createdAt.toISOString(),
      requestPayload: redactProviderApiJson(row.requestPayload),
      responsePayload: redactProviderApiJson(row.responsePayload),
    })),
    providerWebhookEvents: webhookEvents.map((row) => ({
      id: row.id,
      eventType: row.eventType,
      providerEventKey: row.providerEventKey,
      signatureVerified: row.signatureVerified,
      processingStatus: row.processingStatus,
      processingError: row.processingError,
      providerOrderId: row.providerOrderId,
      deliveryId: row.deliveryId,
      receivedAt: row.receivedAt.toISOString(),
      payload: redactProviderApiJson(row.payload),
      normalizedEvent: redactProviderApiJson(row.normalizedEvent),
    })),
  };

  const runSummary = {
    runId: input.runId,
    startedAt: input.startedAt,
    stage: input.preflight ? "preflight" : "unknown",
    warnings: input.warnings ?? [],
    errors: input.errors ?? [],
    providerApiCallCount: providerApiCalls.length,
    providerWebhookEventCount: webhookEvents.length,
  };

  const timelineLines = [
    `# Shiprocket first live test — ${input.runId}`,
    "",
    `- Started: ${input.startedAt}`,
    ...(input.git?.branch ? [`- Branch: ${input.git.branch}`] : []),
    ...(input.git?.head ? [`- HEAD: ${input.git.head}`] : []),
    "",
    "## Timeline",
    ...(input.stages ?? []).map(
      (s) =>
        `- ${s.at} **${s.stage}**${s.detail ? ` — ${JSON.stringify(s.detail)}` : ""}`,
    ),
    "",
    "## Warnings",
    ...(input.warnings ?? []).map((w) => `- ${w}`),
    "",
    "## Errors",
    ...(input.errors ?? []).map((e) => `- ${e}`),
    "",
    "## Provider API calls",
    ...providerApiCalls.map(
      (r) =>
        `- ${r.createdAt.toISOString()} ${r.httpMethod} ${r.endpointPath.split("?")[0]} status=${r.httpStatus} correlation=${r.correlationId}`,
    ),
    "",
    "## Webhook events",
    ...webhookEvents.map(
      (w) =>
        `- ${w.receivedAt.toISOString()} ${w.eventType} status=${w.processingStatus} verified=${w.signatureVerified}`,
    ),
  ];

  await writeFile(
    join(directory, "evidence-report.json"),
    `${JSON.stringify(evidenceReport, null, 2)}\n`,
    "utf8",
  );
  await writeFile(
    join(directory, "run-summary.json"),
    `${JSON.stringify(runSummary, null, 2)}\n`,
    "utf8",
  );
  await writeFile(
    join(directory, "timeline.md"),
    `${timelineLines.join("\n")}\n`,
    "utf8",
  );

  return { directory };
}

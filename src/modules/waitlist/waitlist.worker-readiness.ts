export type WaitlistWorkerReadinessReason =
  | "disabled"
  | "missing_configuration"
  | "not_started"
  | "running"
  | "stopped"
  | "failed";

export type WaitlistWorkerState = "ready" | "disabled" | "unhealthy";

export type WaitlistWorkerReadiness = {
  requestedEnabled: boolean;
  configured: boolean;
  enabled: boolean;
  started: boolean;
  ready: boolean;
  healthy: boolean;
  state: WaitlistWorkerState;
  reason: WaitlistWorkerReadinessReason;
  lastCycleAt: string | null;
  lastSuccessfulCycleAt: string | null;
  lastFailedCycleAt: string | null;
  lastCycleStatus: "never" | "ok" | "failed";
  maxAttempts: number;
};

export function buildWaitlistWorkerReadiness(input: {
  requestedEnabled: boolean;
  configured: boolean;
  configurationErrors: string[];
  enabled: boolean;
  started: boolean;
  timerActive: boolean;
  stopped: boolean;
  lastCycleAt: Date | null;
  lastSuccessfulCycleAt?: Date | null;
  lastFailedCycleAt?: Date | null;
  lastCycleStatus: "never" | "ok" | "failed";
  maxAttempts: number;
}): WaitlistWorkerReadiness {
  let reason: WaitlistWorkerReadinessReason;
  if (!input.requestedEnabled && !input.enabled) {
    reason = "disabled";
  } else if (!input.configured || input.configurationErrors.length > 0) {
    reason = "missing_configuration";
  } else if (!input.enabled) {
    reason = "disabled";
  } else if (!input.started) {
    reason = input.stopped ? "stopped" : "not_started";
  } else if (!input.timerActive) {
    reason = "stopped";
  } else if (input.lastCycleStatus === "failed") {
    reason = "failed";
  } else {
    reason = "running";
  }

  const ready = reason === "running";
  const state: WaitlistWorkerState =
    reason === "disabled" ? "disabled" : ready ? "ready" : "unhealthy";

  return {
    requestedEnabled: input.requestedEnabled,
    configured: input.configured,
    enabled: input.enabled,
    started: input.started,
    ready,
    healthy: state === "ready",
    state,
    reason,
    lastCycleAt: input.lastCycleAt?.toISOString() ?? null,
    lastSuccessfulCycleAt: input.lastSuccessfulCycleAt?.toISOString() ?? null,
    lastFailedCycleAt: input.lastFailedCycleAt?.toISOString() ?? null,
    lastCycleStatus: input.lastCycleStatus,
    maxAttempts: input.maxAttempts,
  };
}

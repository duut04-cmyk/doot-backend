import type { ProviderEvaluationOutcome } from "../../../orchestration/orchestration.types.js";
import {
  getShiprocketAwbCourierPolicy,
  type ShiprocketAwbCourierPolicy,
} from "./shiprocket-awb-courier-policy.js";
import { toHyperlocalDiagnosticEligibility } from "./shiprocket-hyperlocal-diagnostic-eligibility.js";

export const CONTROLLED_DEFAULT_ASSIGN_WARNING =
  "Indicative hyperlocal quotes (for example historical INR 105) do not guarantee the courier Shiprocket assigns when courier_id is omitted. Inspect order details after assignment.";

export type ControlledTestEligibilityDecision = {
  policy: ShiprocketAwbCourierPolicy;
  serviceable: boolean;
  quoteAvailable: boolean;
  quoteSuccessful: boolean;
  hasValidCourierAssignmentId: boolean;
  normalOrchestrationBookable: boolean;
  normalExclusionReasons: string[];
  allowsDefaultCourierAssign: boolean;
  bookableUnderConfiguredPolicy: boolean;
  warnings: string[];
};

export function evaluateControlledTestEligibility(input: {
  outcome: ProviderEvaluationOutcome;
  policy?: ShiprocketAwbCourierPolicy;
}): ControlledTestEligibilityDecision {
  const policy = input.policy ?? getShiprocketAwbCourierPolicy();
  const diagnostic = toHyperlocalDiagnosticEligibility(input.outcome);
  const normalOrchestrationBookable = input.outcome.status === "ELIGIBLE";
  const normalExclusionReasons = [...input.outcome.exclusionReasons];

  const allowsDefaultCourierAssign =
    policy === "ALLOW_PROVIDER_DEFAULT_ASSIGN" &&
    diagnostic.quoteSuccessful &&
    !diagnostic.hasValidCourierAssignmentId;

  const warnings: string[] = [];
  if (allowsDefaultCourierAssign) {
    warnings.push(CONTROLLED_DEFAULT_ASSIGN_WARNING);
    warnings.push(
      "Production orchestration eligibility is unchanged; this permission applies only to explicitly gated controlled live tests.",
    );
  }

  const bookableUnderConfiguredPolicy =
    normalOrchestrationBookable || allowsDefaultCourierAssign;

  return {
    policy,
    serviceable: diagnostic.serviceable,
    quoteAvailable: diagnostic.quoteAvailable,
    quoteSuccessful: diagnostic.quoteSuccessful,
    hasValidCourierAssignmentId: diagnostic.hasValidCourierAssignmentId,
    normalOrchestrationBookable,
    normalExclusionReasons,
    allowsDefaultCourierAssign,
    bookableUnderConfiguredPolicy,
    warnings,
  };
}

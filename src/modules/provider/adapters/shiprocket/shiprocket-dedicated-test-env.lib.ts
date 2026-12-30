import { resolveActivePaymentGatewayCode } from "../../../payment/payment-gateway.config.js";
import { env } from "../../../../config/env.js";
import {
  assertDisposableShiprocketTestDatabase,
  type ControlledFirstLiveDatabaseIdentity,
} from "./shiprocket-controlled-first-live-database-guard.js";
import { SHIPROCKET_PRE_PILOT_SUPABASE_DATABASE_ID } from "./shiprocket-dedicated-test.constants.js";

export type DisposableShiprocketTestEnvCheck = {
  ok: boolean;
  reasons: string[];
  identity: ControlledFirstLiveDatabaseIdentity | null;
  nodeEnv: string;
  activeCustomerPaymentGateway: ReturnType<typeof resolveActivePaymentGatewayCode>;
  forbiddenIncludesPrePilot: boolean;
  prePilotHardBlock: true;
};

export function validateDisposableShiprocketTestEnvironment(overrides?: {
  connectionUrl?: string;
  approvedId?: string;
  forbiddenIds?: string;
  nodeEnv?: string;
}): DisposableShiprocketTestEnvCheck {
  const reasons: string[] = [];
  let identity: ControlledFirstLiveDatabaseIdentity | null = null;
  const nodeEnv = overrides?.nodeEnv ?? env.NODE_ENV;
  const connectionUrl = overrides?.connectionUrl ?? env.DATABASE_URL;
  const approvedId =
    overrides?.approvedId ?? env.CONTROLLED_FIRST_LIVE_APPROVED_DATABASE_ID;
  const forbiddenIds =
    overrides?.forbiddenIds ?? env.CONTROLLED_FIRST_LIVE_FORBIDDEN_DATABASE_IDS;

  if (nodeEnv === "production") {
    reasons.push("NODE_ENV must not be production for disposable Shiprocket tests.");
  }

  try {
    identity = assertDisposableShiprocketTestDatabase({
      connectionUrl,
      approvedId,
      forbiddenIds,
    });
  } catch (error) {
    reasons.push(error instanceof Error ? error.message : "Database guard failed.");
  }

  const forbiddenRaw = forbiddenIds?.trim() ?? "";
  const forbiddenIncludesPrePilot = forbiddenRaw
    .split(",")
    .map((part) => part.trim())
    .includes(SHIPROCKET_PRE_PILOT_SUPABASE_DATABASE_ID);

  if (!forbiddenIncludesPrePilot) {
    reasons.push(
      `CONTROLLED_FIRST_LIVE_FORBIDDEN_DATABASE_IDS must include ${SHIPROCKET_PRE_PILOT_SUPABASE_DATABASE_ID}.`,
    );
  }

  if (identity?.id === SHIPROCKET_PRE_PILOT_SUPABASE_DATABASE_ID) {
    reasons.push("DATABASE_URL must not target the pre-pilot Supabase project.");
  }

  const activeCustomerPaymentGateway = resolveActivePaymentGatewayCode();
  const ok = reasons.length === 0 && identity !== null;

  return {
    ok,
    reasons,
    identity,
    nodeEnv,
    activeCustomerPaymentGateway,
    forbiddenIncludesPrePilot,
    prePilotHardBlock: true,
  };
}

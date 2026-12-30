import { AppError } from "../../../core/errors/app-error.js";
import { ErrorCodes } from "../../../core/errors/error-codes.js";

/**
 * The gateway explicitly rejected the refund request. The gateway did not
 * create a refund, so refund capacity may be released safely.
 *
 * Raised only when the gateway answer is unambiguous (e.g. HTTP 400/401/403/422).
 */
export class RefundGatewayRejectionError extends AppError {
  constructor(
    message: string,
    options: {
      statusCode?: number;
      cause?: unknown;
      gatewayCode?: string | null;
    } = {},
  ) {
    super(message, {
      statusCode: options.statusCode ?? 502,
      code: ErrorCodes.PAYMENT_GATEWAY_ERROR,
      cause: options.cause,
    });
    this.name = "RefundGatewayRejectionError";
    this.gatewayCode = options.gatewayCode ?? null;
  }

  public readonly gatewayCode: string | null;
}

/**
 * The refund outcome is unknown: timeout, network failure, gateway 5xx,
 * unparseable body, or a duplicate-refund-id conflict. The gateway may or may
 * not have created the refund, therefore the local refund must stay PENDING
 * and keep holding its reserved capacity until reconciled.
 */
export class RefundGatewayAmbiguousError extends AppError {
  constructor(
    message: string,
    options: {
      cause?: unknown;
      gatewayCode?: string | null;
    } = {},
  ) {
    super(message, {
      statusCode: 502,
      code: ErrorCodes.PAYMENT_GATEWAY_ERROR,
      cause: options.cause,
    });
    this.name = "RefundGatewayAmbiguousError";
    this.gatewayCode = options.gatewayCode ?? null;
  }

  public readonly gatewayCode: string | null;
}

/**
 * True only when we are certain the gateway did not create a refund.
 * Anything else (plain Error, timeout, 5xx, parse failure) is ambiguous and
 * must preserve the reservation.
 */
export function isDefinitiveRefundFailure(error: unknown): boolean {
  if (error instanceof RefundGatewayRejectionError) {
    return true;
  }
  if (
    error instanceof AppError &&
    error.code === ErrorCodes.PAYMENT_GATEWAY_NOT_CONFIGURED
  ) {
    return true;
  }
  return false;
}

/** Defensive: an ambiguous classification is the safe default. */
export function classifyRefundGatewayError(error: unknown): {
  ambiguous: boolean;
  message: string;
  code: string | null;
} {
  const message =
    error instanceof Error ? error.message : "Unknown refund gateway error.";
  if (isDefinitiveRefundFailure(error)) {
    return {
      ambiguous: false,
      message,
      code: error instanceof RefundGatewayRejectionError ? error.gatewayCode : null,
    };
  }
  return { ambiguous: true, message, code: null };
}

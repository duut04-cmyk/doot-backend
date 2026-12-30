import { env } from "../../../../config/env.js";
import { AppError } from "../../../../core/errors/app-error.js";
import { ErrorCodes } from "../../../../core/errors/error-codes.js";
import type { OrchestrationOptionDto } from "../../../orchestration/orchestration.types.js";
import type { DeliveryDetailDto } from "../../../delivery/delivery.types.js";
import { getShiprocketAwbCourierPolicy } from "./shiprocket-awb-courier-policy.js";
import { SHIPROCKET_CONTROLLED_FIRST_LIVE_SELECTION_REASON } from "./shiprocket-controlled-first-live.constants.js";
import {
  deliveryMatchesFirstLiveFixture,
  assertShiprocketProviderForControlledFirstLive,
} from "./shiprocket-controlled-first-live.fixture-match.js";
import { isControlledFirstLiveOrchestrationOption } from "./shiprocket-controlled-first-live.selection.js";
import { SHIPROCKET_FIRST_LIVE_BOOK_CONFIRM_PHRASE } from "./shiprocket-live-lifecycle.guards.js";
import { SHIPROCKET_PROVIDER_CODE } from "./shiprocket.constants.js";

const CONTROLLED_FIRST_LIVE_OPERATOR_AUTH_BRAND = Symbol(
  "ControlledFirstLiveOperatorAuth",
);

export type ControlledFirstLiveOperatorOperation = "booking" | "payment";

export type ControlledFirstLiveOperatorAuthorization = {
  readonly [CONTROLLED_FIRST_LIVE_OPERATOR_AUTH_BRAND]: true;
  readonly deliveryId: string;
  readonly operation: ControlledFirstLiveOperatorOperation;
};

export type ControlledFirstLiveOperatorAuthContext = {
  deliveryId: string;
  operation: ControlledFirstLiveOperatorOperation;
};

/**
 * Issues operator auth only from trusted operator paths (lifecycle CLI, operator STUB payment).
 * Binds authorization to a single delivery and operation; not constructible from HTTP DTOs.
 */
export function issueControlledFirstLiveOperatorAuthorizationFromFirstLiveBookConfirm(input: {
  confirmFirstLiveBook: string | undefined;
  deliveryId: string;
  operation: ControlledFirstLiveOperatorOperation;
}): ControlledFirstLiveOperatorAuthorization | undefined {
  if (
    input.confirmFirstLiveBook?.trim() !== SHIPROCKET_FIRST_LIVE_BOOK_CONFIRM_PHRASE
  ) {
    return undefined;
  }
  return {
    [CONTROLLED_FIRST_LIVE_OPERATOR_AUTH_BRAND]: true,
    deliveryId: input.deliveryId,
    operation: input.operation,
  };
}

export function isControlledFirstLiveOperatorAuthorization(
  value: unknown,
  context: ControlledFirstLiveOperatorAuthContext,
): value is ControlledFirstLiveOperatorAuthorization {
  if (
    typeof value !== "object" ||
    value === null ||
    !(CONTROLLED_FIRST_LIVE_OPERATOR_AUTH_BRAND in value)
  ) {
    return false;
  }
  const auth = value as ControlledFirstLiveOperatorAuthorization;
  return auth.deliveryId === context.deliveryId && auth.operation === context.operation;
}

export function rejectCustomerControlledFirstLiveAccess(
  operation: "booking" | "payment",
): never {
  throw new AppError(
    operation === "booking"
      ? "This delivery option is reserved for operator first-live testing and cannot be booked through the customer API."
      : "Payment for this delivery option is only available through the operator first-live path.",
    {
      statusCode: 403,
      code: ErrorCodes.CONTROLLED_FIRST_LIVE_OPERATOR_ONLY,
    },
  );
}

function assertControlledFirstLiveOperatorSelectionAllowed(input: {
  delivery: DeliveryDetailDto;
  selectedOption: OrchestrationOptionDto;
  operatorAuthorization: ControlledFirstLiveOperatorAuthorization;
  operation: ControlledFirstLiveOperatorOperation;
}): void {
  if (
    !isControlledFirstLiveOperatorAuthorization(input.operatorAuthorization, {
      deliveryId: input.delivery.id,
      operation: input.operation,
    })
  ) {
    rejectCustomerControlledFirstLiveAccess(input.operation);
  }

  if (!isControlledFirstLiveOrchestrationOption(input.selectedOption)) {
    throw new AppError("Selected option is not a controlled first-live selection.", {
      statusCode: 422,
      code: ErrorCodes.BOOKING_NOT_ALLOWED,
    });
  }

  if (
    input.selectedOption.selectionReason !==
    SHIPROCKET_CONTROLLED_FIRST_LIVE_SELECTION_REASON
  ) {
    throw new AppError("Controlled first-live selection reason mismatch.", {
      statusCode: 422,
      code: ErrorCodes.BOOKING_NOT_ALLOWED,
    });
  }

  assertShiprocketProviderForControlledFirstLive(input.selectedOption.providerCode);
  if (input.selectedOption.providerCode !== SHIPROCKET_PROVIDER_CODE) {
    throw new AppError("Controlled first-live booking requires SHIPROCKET.", {
      statusCode: 422,
      code: ErrorCodes.BOOKING_NOT_ALLOWED,
    });
  }

  const fixtureMatch = deliveryMatchesFirstLiveFixture(input.delivery);
  if (!fixtureMatch.ok) {
    throw new AppError("Delivery does not match the first-live fixture.", {
      statusCode: 422,
      code: ErrorCodes.BOOKING_NOT_ALLOWED,
    });
  }

  if (getShiprocketAwbCourierPolicy() !== "ALLOW_PROVIDER_DEFAULT_ASSIGN") {
    throw new AppError(
      "Controlled first-live operator path requires ALLOW_PROVIDER_DEFAULT_ASSIGN courier policy.",
      {
        statusCode: 422,
        code: ErrorCodes.BOOKING_NOT_ALLOWED,
      },
    );
  }

  if (env.NODE_ENV === "production") {
    throw new AppError(
      "Controlled first-live operator path is not permitted in production.",
      {
        statusCode: 403,
        code: ErrorCodes.FORBIDDEN,
      },
    );
  }
}

export function assertControlledFirstLiveOperatorBookingAllowed(input: {
  delivery: DeliveryDetailDto;
  selectedOption: OrchestrationOptionDto;
  operatorAuthorization: ControlledFirstLiveOperatorAuthorization;
  shiprocketBookingEnabled?: boolean;
}): void {
  assertControlledFirstLiveOperatorSelectionAllowed({
    delivery: input.delivery,
    selectedOption: input.selectedOption,
    operatorAuthorization: input.operatorAuthorization,
    operation: "booking",
  });

  if (!env.SHIPROCKET_ENABLED) {
    throw new AppError("Shiprocket is not enabled.", {
      statusCode: 422,
      code: ErrorCodes.PROVIDER_BOOKING_UNAVAILABLE,
    });
  }

  const bookingEnabled =
    input.shiprocketBookingEnabled ?? env.SHIPROCKET_BOOKING_ENABLED;
  if (!bookingEnabled) {
    throw new AppError("Shiprocket booking is not enabled.", {
      statusCode: 422,
      code: ErrorCodes.PROVIDER_BOOKING_UNAVAILABLE,
    });
  }
}

export function assertControlledFirstLiveOperatorStubPaymentAllowed(input: {
  delivery: DeliveryDetailDto;
  selectedOption: OrchestrationOptionDto;
  operatorAuthorization: ControlledFirstLiveOperatorAuthorization;
}): void {
  assertControlledFirstLiveOperatorSelectionAllowed({
    delivery: input.delivery,
    selectedOption: input.selectedOption,
    operatorAuthorization: input.operatorAuthorization,
    operation: "payment",
  });
}

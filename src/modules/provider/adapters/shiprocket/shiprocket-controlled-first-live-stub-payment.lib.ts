import type { UserRole } from "@prisma/client";
import { AppError } from "../../../../core/errors/app-error.js";
import { ErrorCodes } from "../../../../core/errors/error-codes.js";
import {
  deliveryRepository,
  toDeliveryDetailDto,
  type IDeliveryRepository,
} from "../../../delivery/delivery.repository.js";
import type { IPaymentRepository } from "../../../payment/payment.repository.js";
import {
  orchestrationRepository,
  type IOrchestrationRepository,
} from "../../../orchestration/orchestration.repository.js";
import { PaymentService } from "../../../payment/payment.service.js";
import { resolveActivePaymentGatewayCode } from "../../../payment/payment-gateway.config.js";
import { env } from "../../../../config/env.js";
import {
  assertControlledFirstLiveOperatorStubPaymentAllowed,
  issueControlledFirstLiveOperatorAuthorizationFromFirstLiveBookConfirm,
} from "./shiprocket-controlled-first-live-operator-auth.js";
import { isControlledFirstLiveOrchestrationOption } from "./shiprocket-controlled-first-live.selection.js";
import { SHIPROCKET_FIRST_LIVE_BOOK_CONFIRM_PHRASE } from "./shiprocket-live-lifecycle.guards.js";
import { assertControlledFirstLiveApprovedDatabase } from "./shiprocket-controlled-first-live-database-guard.js";

export type ControlledFirstLiveStubPaymentCliInput = {
  deliveryId: string;
  confirmFirstLiveBook?: string;
  execute: boolean;
  validateOnly: boolean;
  userId?: string;
  role?: UserRole;
  requestId: string;
  idempotencyKey?: string;
  requestHash: string;
};

export type ControlledFirstLiveStubPaymentValidation = {
  ok: boolean;
  deliveryId: string;
  deliveryStatus: string | null;
  controlledSelection: boolean;
  /** Active gateway for normal customer/API payment flows. */
  activeCustomerGateway: ReturnType<typeof resolveActivePaymentGatewayCode>;
  /** Gateway used by the isolated operator CLI PaymentService (always STUB). */
  executeGateway: "STUB";
  canExecute: boolean;
  reasons: string[];
};

export function resolveControlledFirstLiveStubPaymentCliInput(values: {
  deliveryId?: string;
  execute?: boolean;
  validateOnly?: boolean;
  confirmFirstLiveBook?: string;
  customerId?: string;
  requestId?: string;
  idempotencyKey?: string;
}): ControlledFirstLiveStubPaymentCliInput {
  const deliveryId = values.deliveryId?.trim();
  if (!deliveryId) {
    throw new AppError("--delivery-id is required.", {
      statusCode: 422,
      code: ErrorCodes.VALIDATION_ERROR,
    });
  }

  const execute = values.execute === true;
  const validateOnly = values.validateOnly === true || !execute;

  return {
    deliveryId,
    confirmFirstLiveBook: values.confirmFirstLiveBook,
    execute,
    validateOnly,
    userId: values.customerId?.trim(),
    role: "ADMIN",
    requestId: values.requestId?.trim() || `ctrl-stub-pay-${deliveryId.slice(0, 8)}`,
    idempotencyKey: values.idempotencyKey?.trim(),
    requestHash: `ctrl-stub:${deliveryId}`,
  };
}

export async function validateControlledFirstLiveStubPayment(
  input: ControlledFirstLiveStubPaymentCliInput,
  deps?: {
    deliveryRepo?: IDeliveryRepository;
    orchestrationRepo?: IOrchestrationRepository;
  },
): Promise<ControlledFirstLiveStubPaymentValidation> {
  const deliveryRepo = deps?.deliveryRepo ?? deliveryRepository;
  const orchestrationRepo = deps?.orchestrationRepo ?? orchestrationRepository;
  const reasons: string[] = [];

  if (env.NODE_ENV === "production") {
    reasons.push("NODE_ENV must not be production.");
  }

  const activeCustomerGateway = resolveActivePaymentGatewayCode();
  const executeGateway = "STUB" as const;

  const record = await deliveryRepo.findById(input.deliveryId);
  if (!record) {
    reasons.push("Delivery not found.");
    return {
      ok: false,
      deliveryId: input.deliveryId,
      deliveryStatus: null,
      controlledSelection: false,
      activeCustomerGateway,
      executeGateway,
      canExecute: false,
      reasons,
    };
  }

  const delivery = toDeliveryDetailDto(record);
  const orchestration = await orchestrationRepo.findLatestCompletedByDeliveryId(
    input.deliveryId,
  );
  const selectedOption = orchestration?.selectedOption;
  const controlledSelection = Boolean(
    selectedOption && isControlledFirstLiveOrchestrationOption(selectedOption),
  );

  if (!controlledSelection) {
    reasons.push("Delivery does not have a controlled first-live selected option.");
  }

  const operatorAuthorization =
    issueControlledFirstLiveOperatorAuthorizationFromFirstLiveBookConfirm({
      confirmFirstLiveBook: input.confirmFirstLiveBook,
      deliveryId: input.deliveryId,
      operation: "payment",
    });
  if (!operatorAuthorization) {
    reasons.push(
      `Missing or invalid --confirm-first-live-book (${SHIPROCKET_FIRST_LIVE_BOOK_CONFIRM_PHRASE}).`,
    );
  } else if (selectedOption) {
    try {
      assertControlledFirstLiveOperatorStubPaymentAllowed({
        delivery,
        selectedOption,
        operatorAuthorization,
      });
    } catch (error) {
      if (error instanceof AppError) {
        reasons.push(error.message);
      } else {
        reasons.push("Controlled fixture validation failed.");
      }
    }
  }

  const ok = reasons.length === 0;
  return {
    ok,
    deliveryId: input.deliveryId,
    deliveryStatus: delivery.status,
    controlledSelection,
    activeCustomerGateway,
    executeGateway,
    canExecute: ok,
    reasons,
  };
}

export async function runControlledFirstLiveStubPayment(input: {
  cli: ControlledFirstLiveStubPaymentCliInput;
  paymentService?: PaymentService;
  deliveryRepo?: IDeliveryRepository;
  paymentRepo?: IPaymentRepository;
  orchestrationRepo?: IOrchestrationRepository;
}) {
  assertControlledFirstLiveApprovedDatabase();
  const validation = await validateControlledFirstLiveStubPayment(input.cli, {
    deliveryRepo: input.deliveryRepo,
    orchestrationRepo: input.orchestrationRepo,
  });

  if (input.cli.validateOnly) {
    return { ok: validation.ok, dryRun: true as const, validation, payment: null };
  }

  if (!validation.canExecute) {
    throw new AppError(validation.reasons.join(" "), {
      statusCode: 422,
      code: ErrorCodes.VALIDATION_ERROR,
    });
  }

  const deliveryRepo = input.deliveryRepo ?? deliveryRepository;
  const record = await deliveryRepo.findById(input.cli.deliveryId);
  if (!record) {
    throw new AppError("Delivery not found.", {
      statusCode: 404,
      code: ErrorCodes.DELIVERY_NOT_FOUND,
    });
  }

  if (!input.paymentService && !input.paymentRepo) {
    throw new AppError("Payment repository is required for execute.", {
      statusCode: 500,
      code: ErrorCodes.INTERNAL_ERROR,
    });
  }

  const paymentService =
    input.paymentService ??
    new PaymentService(
      input.paymentRepo!,
      deliveryRepo,
      input.orchestrationRepo ?? orchestrationRepository,
      "STUB",
    );

  const result = await paymentService.createStubPaymentForControlledFirstLiveOperator({
    deliveryId: input.cli.deliveryId,
    userId: input.cli.userId ?? record.customerId,
    role: input.cli.role ?? "ADMIN",
    requestId: input.cli.requestId,
    confirmFirstLiveBook: input.cli.confirmFirstLiveBook!,
    idempotencyKey: input.cli.idempotencyKey,
    requestHash: input.cli.requestHash,
  });

  return {
    ok: true,
    dryRun: false as const,
    validation,
    payment: {
      id: result.data.payment.id,
      deliveryId: result.data.payment.deliveryId,
      status: result.data.payment.status,
      gateway: result.data.payment.gateway,
      amount: result.data.payment.amount,
      currency: result.data.payment.currency,
    },
  };
}

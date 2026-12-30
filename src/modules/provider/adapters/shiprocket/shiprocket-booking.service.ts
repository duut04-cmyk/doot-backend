import { env } from "../../../../config/env.js";
import type { BookingRequest } from "../../contracts/booking.js";
import type { NormalizedBookingResult } from "../../contracts/booking.js";
import { ProviderAdapterError } from "../../contracts/provider-error.js";
import type { AdapterExecutionContext } from "../provider-adapter.types.js";
import { ProviderHttpClient } from "../provider-http-client.js";
import {
  SHIPROCKET_ASSIGN_AWB_PATH,
  SHIPROCKET_CREATE_ADHOC_ORDER_PATH,
  SHIPROCKET_ORDER_SHOW_PATH_PREFIX,
} from "./shiprocket.constants.js";
import {
  assertShiprocketBookingCourierAssignmentReady,
  buildShiprocketAssignAwbRequestBody,
  type ShiprocketAssignAwbMode,
} from "./shiprocket-awb-courier-policy.js";
import { reconcilePostAssignCourier } from "./shiprocket-post-assign-courier-reconciliation.js";
import { resolveOrderShowProbeResult } from "./shiprocket-order-show.probe.js";
import {
  confirmedShiprocketAwbCode,
  parseShiprocketOrderShowDetails,
} from "./shiprocket-order-show.parse.js";
import {
  parseShiprocketOrderShowAwbCharges,
  shiprocketOrderShowChargesToJson,
} from "./shiprocket-order-show-charges.parse.js";
import { decimalToInrNumber } from "./shiprocket-provider-cost-absorption.js";
import { logger } from "../../../../config/logger.js";
import {
  bookingRequestChannelOrderId,
  type ShiprocketCreatedOrderSnapshot,
} from "./shiprocket-order.util.js";
import {
  ShiprocketAuthService,
  shiprocketAuthService,
} from "./shiprocket-auth.service.js";
import { shiprocketAuthenticatedReadRequest } from "./shiprocket-authenticated-http.util.js";
import { SHIPROCKET_JSON_READ_HEADERS } from "./shiprocket.constants.js";
import {
  buildShiprocketAdhocOrderPayload,
  isStrictLiveShiprocketBooking,
} from "./shiprocket-booking-payload.js";
import { requireShiprocketPickupLocationForBooking } from "./shiprocket-pickup-location.js";
import {
  extractShiprocketAssignAwb,
  shiprocketAssignAwbResponseSchema,
  shiprocketCreateAdhocOrderResponseSchema,
} from "./shiprocket.types.js";

function assertBookingEnabled(): void {
  if (!env.SHIPROCKET_BOOKING_ENABLED && env.NODE_ENV !== "test") {
    throw new ProviderAdapterError({
      providerCode: "SHIPROCKET",
      operation: "createBooking",
      category: "PROVIDER_UNSUPPORTED_OPERATION",
      safeMessage: "Shiprocket booking is disabled.",
      retryable: false,
    });
  }
  requireShiprocketPickupLocationForBooking();
}

function parseCreateOrderResponse(body: unknown): ShiprocketCreatedOrderSnapshot {
  const parsed = shiprocketCreateAdhocOrderResponseSchema.safeParse(body);
  if (
    !parsed.success ||
    parsed.data.order_id == null ||
    parsed.data.shipment_id == null
  ) {
    throw new ProviderAdapterError({
      providerCode: "SHIPROCKET",
      operation: "createBooking",
      category: "PROVIDER_UNKNOWN_ERROR",
      safeMessage: "Shiprocket create order returned an unexpected response.",
      retryable: false,
    });
  }
  return {
    orderId: String(parsed.data.order_id),
    shipmentId: String(parsed.data.shipment_id),
    status: parsed.data.status ?? "NEW",
    awbCode: confirmedShiprocketAwbCode(
      typeof parsed.data.awb_code === "string" ? parsed.data.awb_code : null,
    ),
  };
}

function returnBookedWithAwb(input: {
  created: ShiprocketCreatedOrderSnapshot;
  awbCode: string;
  request: BookingRequest;
  ctx: AdapterExecutionContext;
  courierId: number | null;
  assignedCourierId: string | null;
  assignedCourierName: string | null;
  assignMode: ShiprocketAssignAwbMode;
  courierReconciliationStatus: string;
  channelOrderId: string;
  orderShowBody?: unknown;
}): NormalizedBookingResult {
  const {
    created,
    awbCode,
    request,
    courierId,
    assignedCourierId,
    assignedCourierName,
    assignMode,
    courierReconciliationStatus,
    channelOrderId,
    orderShowBody,
  } = input;
  const confirmedAwb = confirmedShiprocketAwbCode(awbCode);
  if (!confirmedAwb) {
    return unknownAfterOrderCreated({
      created,
      channelOrderId,
      courierId: courierId ?? undefined,
      reason: "Shiprocket AWB was present but failed validation.",
    });
  }

  const charges = orderShowBody
    ? parseShiprocketOrderShowAwbCharges(orderShowBody)
    : null;
  const freightAmount =
    charges?.bookedFreightCandidate != null
      ? decimalToInrNumber(charges.bookedFreightCandidate)
      : null;

  return {
    success: true,
    outcome: "BOOKED",
    providerBookingId: created.orderId,
    providerReference: created.shipmentId,
    status: created.status,
    bookedAt: new Date().toISOString(),
    estimatedPickupAt: null,
    estimatedDeliveryAt: null,
    trackingUrl: null,
    driver: null,
    service: request.serviceCode
      ? {
          serviceCode: request.serviceCode,
          serviceName: null,
          vehicleType: null,
        }
      : null,
    amount:
      freightAmount != null
        ? { amount: freightAmount, currency: "INR" as const }
        : null,
    reason: null,
    metadata: {
      shiprocketOrderId: created.orderId,
      shiprocketShipmentId: created.shipmentId,
      shiprocketAwbCode: confirmedAwb,
      ...(courierId != null ? { shiprocketCourierId: courierId } : {}),
      ...(assignedCourierId ? { shiprocketAssignedCourierId: assignedCourierId } : {}),
      ...(assignedCourierName
        ? { shiprocketAssignedCourierName: assignedCourierName }
        : {}),
      shiprocketAssignMode: assignMode,
      shiprocketCourierReconciliationStatus: courierReconciliationStatus,
      shiprocketChannelOrderId: channelOrderId,
      ...(charges
        ? {
            shiprocketOrderShowCharges: shiprocketOrderShowChargesToJson(charges),
            shiprocketProviderCostSource: charges.bookedFreightSource,
          }
        : {
            shiprocketOrderShowCharges: null,
            shiprocketProviderCostSource: null,
          }),
    },
  };
}

function unknownAfterOrderCreated(input: {
  created: ShiprocketCreatedOrderSnapshot;
  channelOrderId: string;
  reason: string;
  assignHttpStatus?: number;
  courierId?: number;
}): NormalizedBookingResult {
  return {
    success: false,
    outcome: "UNKNOWN",
    providerBookingId: input.created.orderId,
    providerReference: input.created.shipmentId,
    status: input.created.status,
    bookedAt: null,
    estimatedPickupAt: null,
    estimatedDeliveryAt: null,
    trackingUrl: null,
    driver: null,
    service: null,
    reason: input.reason,
    metadata: {
      shiprocketOrderId: input.created.orderId,
      shiprocketShipmentId: input.created.shipmentId,
      shiprocketChannelOrderId: input.channelOrderId,
      ...(input.courierId != null ? { shiprocketCourierId: input.courierId } : {}),
      ...(input.assignHttpStatus != null
        ? { shiprocketAssignAwbHttpStatus: input.assignHttpStatus }
        : {}),
    },
  };
}

export class ShiprocketBookingService {
  constructor(
    private readonly http: ProviderHttpClient = new ProviderHttpClient(),
    private readonly auth: ShiprocketAuthService = shiprocketAuthService,
  ) {}

  async createBooking(
    request: BookingRequest,
    ctx: AdapterExecutionContext,
  ): Promise<NormalizedBookingResult> {
    assertBookingEnabled();

    const channelOrderId = bookingRequestChannelOrderId(request);
    const assignment = assertShiprocketBookingCourierAssignmentReady({
      providerMetadata: request.providerMetadata,
      providerQuoteId: request.providerQuoteId,
    });
    logger.info(
      {
        requestId: ctx.requestId,
        assignMode: assignment.assignMode,
        policy: assignment.policy,
        hasQuoteCourierId: assignment.courierId != null,
      },
      "shiprocket_awb_assignment_policy",
    );

    const token = await this.auth.getBearerToken({
      config: ctx.config,
      requestId: ctx.requestId,
    });

    let created = (await this.fetchExistingOrderSnapshot(channelOrderId, ctx)) ?? null;

    if (!created) {
      created = await this.createAdhocOrder(request, token, ctx, channelOrderId);
    }

    return this.assignAwbAndFinalize({
      request,
      ctx,
      token,
      created,
      courierId: assignment.courierId,
      assignMode: assignment.assignMode,
      channelOrderId,
    });
  }

  private async fetchExistingOrderSnapshot(
    lookupId: string,
    ctx: AdapterExecutionContext,
  ): Promise<ShiprocketCreatedOrderSnapshot | null> {
    const response = await shiprocketAuthenticatedReadRequest({
      http: this.http,
      auth: this.auth,
      config: ctx.config,
      requestId: ctx.requestId,
      operation: "getBooking",
      resourceLabel: "order",
      allowErrorResponseBody: true,
      request: {
        method: "GET",
        path: `${SHIPROCKET_ORDER_SHOW_PATH_PREFIX}${encodeURIComponent(lookupId)}`,
        headers: SHIPROCKET_JSON_READ_HEADERS,
      },
    });

    return resolveOrderShowProbeResult({
      status: response.status,
      data: response.data,
      operation: "getBooking",
      requestId: ctx.requestId,
    });
  }

  private async createAdhocOrder(
    request: BookingRequest,
    token: string,
    ctx: AdapterExecutionContext,
    channelOrderId: string,
  ): Promise<ShiprocketCreatedOrderSnapshot> {
    let createResponse;
    try {
      createResponse = await this.http.request({
        config: ctx.config,
        operation: "createBooking",
        requestId: ctx.requestId,
        request: {
          method: "POST",
          path: SHIPROCKET_CREATE_ADHOC_ORDER_PATH,
          headers: { authorization: `Bearer ${token}` },
          body: buildShiprocketAdhocOrderPayload({
            request,
            strictLive: isStrictLiveShiprocketBooking(ctx.config.environment),
          }),
        },
        allowErrorResponseBody: true,
      });
    } catch (error) {
      if (error instanceof ProviderAdapterError) {
        const recovered = await this.fetchExistingOrderSnapshot(channelOrderId, ctx);
        if (recovered) {
          return recovered;
        }
      }
      throw error;
    }

    if (createResponse.status === 498) {
      throw new ProviderAdapterError({
        providerCode: "SHIPROCKET",
        operation: "createBooking",
        category: "PROVIDER_SERVICE_UNAVAILABLE",
        safeMessage: "Shiprocket access was denied by edge infrastructure.",
        retryable: false,
        requestId: ctx.requestId,
      });
    }

    if (createResponse.status < 200 || createResponse.status >= 300) {
      const recovered = await this.fetchExistingOrderSnapshot(channelOrderId, ctx);
      if (recovered) {
        return recovered;
      }
      throw new ProviderAdapterError({
        providerCode: "SHIPROCKET",
        operation: "createBooking",
        category:
          createResponse.status === 401
            ? "PROVIDER_AUTHENTICATION_ERROR"
            : "PROVIDER_VALIDATION_ERROR",
        safeMessage: "Shiprocket rejected the create order request.",
        retryable: false,
        requestId: ctx.requestId,
      });
    }

    return parseCreateOrderResponse(createResponse.data);
  }

  private async assignAwbAndFinalize(input: {
    request: BookingRequest;
    ctx: AdapterExecutionContext;
    token: string;
    created: ShiprocketCreatedOrderSnapshot;
    courierId: number | null;
    assignMode: ShiprocketAssignAwbMode;
    channelOrderId: string;
  }): Promise<NormalizedBookingResult> {
    const { request, ctx, token, created, courierId, assignMode, channelOrderId } =
      input;

    let orderSnapshot = created;

    const existingAwb = confirmedShiprocketAwbCode(orderSnapshot.awbCode);
    if (existingAwb) {
      return returnBookedWithAwb({
        created: { ...orderSnapshot, awbCode: existingAwb },
        awbCode: existingAwb,
        request,
        ctx,
        courierId,
        assignedCourierId: null,
        assignedCourierName: null,
        assignMode,
        courierReconciliationStatus: "NOT_APPLICABLE",
        channelOrderId,
      });
    }

    const awbBody = buildShiprocketAssignAwbRequestBody({
      shipmentId: orderSnapshot.shipmentId,
      courierId,
      assignMode,
    });

    let assignResponse;
    try {
      assignResponse = await this.http.request({
        config: ctx.config,
        operation: "createBooking",
        requestId: ctx.requestId,
        request: {
          method: "POST",
          path: SHIPROCKET_ASSIGN_AWB_PATH,
          headers: { authorization: `Bearer ${token}` },
          body: awbBody,
        },
        allowErrorResponseBody: true,
      });
    } catch (error) {
      if (error instanceof ProviderAdapterError) {
        return unknownAfterOrderCreated({
          created: orderSnapshot,
          channelOrderId,
          courierId: courierId ?? undefined,
          reason: "Shiprocket order exists but AWB assignment could not be confirmed.",
        });
      }
      throw error;
    }

    if (assignResponse.status === 498) {
      return unknownAfterOrderCreated({
        created: orderSnapshot,
        channelOrderId,
        courierId: courierId ?? undefined,
        reason: "Shiprocket order created but AWB assignment could not be confirmed.",
        assignHttpStatus: assignResponse.status,
      });
    }

    if (assignResponse.status < 200 || assignResponse.status >= 300) {
      return unknownAfterOrderCreated({
        created: orderSnapshot,
        channelOrderId,
        courierId: courierId ?? undefined,
        reason: "Shiprocket order created but AWB assignment failed.",
        assignHttpStatus: assignResponse.status,
      });
    }

    shiprocketAssignAwbResponseSchema.parse(assignResponse.data);

    let awbCode = confirmedShiprocketAwbCode(
      extractShiprocketAssignAwb(assignResponse.data),
    );
    if (!awbCode) {
      const afterAssignShow = await this.fetchExistingOrderSnapshot(
        channelOrderId,
        ctx,
      );
      const showAwb = confirmedShiprocketAwbCode(afterAssignShow?.awbCode ?? null);
      if (showAwb && afterAssignShow) {
        awbCode = showAwb;
        orderSnapshot = {
          ...orderSnapshot,
          awbCode: showAwb,
          orderId: afterAssignShow.orderId,
          shipmentId: afterAssignShow.shipmentId,
          status: afterAssignShow.status,
        };
      }
    }

    if (!awbCode) {
      return unknownAfterOrderCreated({
        created: orderSnapshot,
        channelOrderId,
        courierId: courierId ?? undefined,
        reason:
          "Shiprocket AWB assignment was acknowledged but the AWB is not yet confirmed.",
      });
    }

    const orderShow = await this.loadOrderShowRaw(channelOrderId, ctx);
    const orderShowDetails = orderShow
      ? parseShiprocketOrderShowDetails(orderShow.body)
      : null;
    const reconciliation = reconcilePostAssignCourier({
      assignMode,
      providerMetadata: request.providerMetadata,
      orderShow: orderShowDetails,
    });

    if (
      assignMode === "PROVIDER_DEFAULT_OMIT_COURIER_ID" &&
      (reconciliation.status === "AMBIGUOUS_COURIER_ASSIGNMENT" ||
        reconciliation.status === "ASSIGNED_COURIER_UNKNOWN")
    ) {
      return unknownAfterOrderCreated({
        created: orderSnapshot,
        channelOrderId,
        courierId: courierId ?? undefined,
        reason: reconciliation.message ?? reconciliation.status,
      });
    }

    return returnBookedWithAwb({
      created: orderSnapshot,
      awbCode,
      request,
      ctx,
      courierId,
      assignedCourierId: reconciliation.assignedCourierId,
      assignedCourierName: reconciliation.assignedCourierName,
      assignMode,
      courierReconciliationStatus: reconciliation.status,
      channelOrderId,
      orderShowBody: orderShow?.body,
    });
  }

  private async loadOrderShowRaw(
    channelOrderId: string,
    ctx: AdapterExecutionContext,
  ): Promise<{ body: unknown } | null> {
    const response = await shiprocketAuthenticatedReadRequest({
      http: this.http,
      auth: this.auth,
      config: ctx.config,
      requestId: ctx.requestId,
      operation: "getBooking",
      resourceLabel: "order",
      allowErrorResponseBody: true,
      request: {
        method: "GET",
        path: `${SHIPROCKET_ORDER_SHOW_PATH_PREFIX}${encodeURIComponent(channelOrderId)}`,
        headers: SHIPROCKET_JSON_READ_HEADERS,
      },
    });
    if (response.status < 200 || response.status >= 300) {
      return null;
    }
    return { body: response.data };
  }
}

export const shiprocketBookingService = new ShiprocketBookingService();

export { buildShiprocketExternalOrderId } from "./shiprocket-order.util.js";

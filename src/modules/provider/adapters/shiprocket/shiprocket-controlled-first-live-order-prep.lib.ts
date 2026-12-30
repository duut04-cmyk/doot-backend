import type { ProviderEnvironment } from "@prisma/client";
import { env } from "../../../../config/env.js";
import { resolveShiprocketProviderMetadata } from "../../../booking/booking.quote-snapshot.js";
import type { QuoteSnapshot } from "../../../booking/booking.types.js";
import {
  validateSelectedService,
  isProviderBookingEligible,
} from "../../../booking/booking.eligibility.js";
import {
  deliveryRepository,
  toDeliveryDetailDto,
  type IDeliveryRepository,
} from "../../../delivery/delivery.repository.js";
import type { IOrchestrationRepository } from "../../../orchestration/orchestration.repository.js";
import type { IPaymentRepository } from "../../../payment/payment.repository.js";
import type { IProviderRepository } from "../../../provider/provider.repository.js";
import { toBookingRequest } from "../delivery-provider.mapper.js";
import {
  buildShiprocketAssignAwbRequestBody,
  resolveShiprocketBookingCourierAssignment,
} from "./shiprocket-awb-courier-policy.js";
import {
  buildShiprocketAdhocOrderPayload,
  isStrictLiveShiprocketBooking,
} from "./shiprocket-booking-payload.js";
import {
  deliveryMatchesFirstLiveFixture,
  providerMetadataMatchesFirstLiveRoute,
} from "./shiprocket-controlled-first-live.fixture-match.js";
import { isControlledFirstLiveOrchestrationOption } from "./shiprocket-controlled-first-live.selection.js";
import { SHIPROCKET_PROVIDER_CODE } from "./shiprocket.constants.js";
import {
  SHIPROCKET_CREATE_ADHOC_ORDER_PATH,
  SHIPROCKET_ASSIGN_AWB_PATH,
} from "./shiprocket.constants.js";
import { assertControlledFirstLiveApprovedDatabase } from "./shiprocket-controlled-first-live-database-guard.js";

export type ControlledFirstLiveOrderPrepResult = {
  ok: boolean;
  deliveryId: string;
  deliveryReference: string | null;
  blockers: string[];
  warnings: string[];
  fixtureMatch: ReturnType<typeof deliveryMatchesFirstLiveFixture>;
  metadataPostcodeMatch: ReturnType<typeof providerMetadataMatchesFirstLiveRoute>;
  controlledSelection: boolean;
  courierAssignment: ReturnType<typeof resolveShiprocketBookingCourierAssignment>;
  bookingSteps: {
    createOrder: { method: string; path: string; assignMode: string };
    assignAwb: { method: string; path: string; bodyShape: string };
    orderShowReconciliation: string;
  };
  addressFieldProvenance: {
    billing_address: string;
    shipping_address: string;
    pickup_location: string;
    billing_pincode: string;
    shipping_pincode: string;
  };
  deliveryContacts: {
    pickupAddressPreview: string;
    dropAddressPreview: string;
    pickupConfiguredPanelLabel: boolean;
  };
  redactedAdhocOrderPayload: Record<string, unknown> | null;
  redactedAssignAwbBody: Record<string, unknown> | null;
  preRetryOrderVerification: string[];
};

function previewAddress(text: string, max = 80): string {
  const trimmed = text.trim();
  if (trimmed.length <= max) {
    return trimmed;
  }
  return `${trimmed.slice(0, max - 1)}…`;
}

export function redactShiprocketAdhocOrderPayloadForReport(
  payload: Record<string, unknown>,
): Record<string, unknown> {
  const clone = { ...payload };
  for (const phoneKey of ["billing_phone", "shipping_phone"] as const) {
    const raw = clone[phoneKey];
    if (typeof raw === "number") {
      const digits = String(raw);
      clone[phoneKey] = `***${digits.slice(-4)}`;
    }
  }
  if (typeof clone.billing_email === "string") {
    const [local, domain] = clone.billing_email.split("@");
    clone.billing_email =
      local && domain ? `${local.slice(0, 2)}…@${domain}` : "[redacted]";
  }
  return clone;
}

export async function prepareControlledFirstLiveOrderAttempt(input: {
  deliveryId: string;
  deliveryRepo?: IDeliveryRepository;
  orchestrationRepo: IOrchestrationRepository;
  paymentRepo: IPaymentRepository;
  providerRepo: IProviderRepository;
}): Promise<ControlledFirstLiveOrderPrepResult> {
  assertControlledFirstLiveApprovedDatabase();
  const blockers: string[] = [];
  const warnings: string[] = [];

  const deliveryRepo = input.deliveryRepo ?? deliveryRepository;
  const record = await deliveryRepo.findById(input.deliveryId);
  if (!record) {
    return {
      ok: false,
      deliveryId: input.deliveryId,
      deliveryReference: null,
      blockers: ["Delivery not found."],
      warnings,
      fixtureMatch: { ok: false, reasons: ["Delivery not found."] },
      metadataPostcodeMatch: { ok: false, reasons: [] },
      controlledSelection: false,
      courierAssignment: resolveShiprocketBookingCourierAssignment({}),
      bookingSteps: {
        createOrder: {
          method: "POST",
          path: SHIPROCKET_CREATE_ADHOC_ORDER_PATH,
          assignMode: "n/a",
        },
        assignAwb: {
          method: "POST",
          path: SHIPROCKET_ASSIGN_AWB_PATH,
          bodyShape: "n/a",
        },
        orderShowReconciliation:
          "GET order show by channel order id after assign (or on ambiguity)",
      },
      addressFieldProvenance: {
        billing_address: "delivery.pickup.addressText",
        shipping_address: "delivery.drop.addressText",
        pickup_location:
          "env.SHIPROCKET_PICKUP_LOCATION — seller panel label; separate from billing_address",
        billing_pincode: "quote metadata shiprocketPickupPostcode (geocoded at quote)",
        shipping_pincode: "quote metadata shiprocketDeliveryPostcode",
      },
      deliveryContacts: {
        pickupAddressPreview: "",
        dropAddressPreview: "",
        pickupConfiguredPanelLabel: Boolean(env.SHIPROCKET_PICKUP_LOCATION?.trim()),
      },
      redactedAdhocOrderPayload: null,
      redactedAssignAwbBody: null,
      preRetryOrderVerification: [
        "GET order show using channel order id (external order id derived from delivery reference).",
        "Check ProviderBooking row: status UNKNOWN requires reconciliation before retry.",
        "Lifecycle runner records before_book / after_book DB snapshots under reports/shiprocket-live-lifecycle-tests/<runId>/.",
        "Do not call create order again while providerOrderId or UNKNOWN booking exists.",
      ],
    };
  }

  const delivery = toDeliveryDetailDto(record);
  const fixtureMatch = deliveryMatchesFirstLiveFixture(delivery);
  if (!fixtureMatch.ok) {
    blockers.push(...fixtureMatch.reasons);
  }

  if (!env.SHIPROCKET_BOOKING_ENABLED) {
    blockers.push("SHIPROCKET_BOOKING_ENABLED is not true (required for live order).");
  }
  if (!env.SHIPROCKET_PICKUP_LOCATION?.trim()) {
    blockers.push(
      "SHIPROCKET_PICKUP_LOCATION is unset (seller panel label required; does not replace customer pickup address in payload).",
    );
  }
  if (env.SHIPROCKET_AWB_COURIER_POLICY !== "ALLOW_PROVIDER_DEFAULT_ASSIGN") {
    blockers.push(
      "SHIPROCKET_AWB_COURIER_POLICY must be ALLOW_PROVIDER_DEFAULT_ASSIGN for Quick quotes without courier id.",
    );
  }
  if (!env.SHIPROCKET_CONTROLLED_FIRST_LIVE_ORCHESTRATION_ENABLED) {
    blockers.push(
      "SHIPROCKET_CONTROLLED_FIRST_LIVE_ORCHESTRATION_ENABLED must be true (non-production NODE_ENV only).",
    );
  }

  const orchestration = await input.orchestrationRepo.findLatestCompletedByDeliveryId(
    input.deliveryId,
  );
  const selectedOption = orchestration?.selectedOption;
  const controlledSelection =
    selectedOption != null && isControlledFirstLiveOrchestrationOption(selectedOption);

  if (!orchestration || !selectedOption) {
    blockers.push("No completed orchestration with selected option.");
  } else if (!controlledSelection) {
    blockers.push(
      "Selected option is not a controlled first-live Shiprocket selection.",
    );
  } else if (selectedOption.providerCode !== SHIPROCKET_PROVIDER_CODE) {
    blockers.push("Selected provider must be SHIPROCKET.");
  }

  if (record.status !== "OPTION_READY") {
    blockers.push(`Delivery status must be OPTION_READY (current: ${record.status}).`);
  }

  const payment = await input.paymentRepo.findByDeliveryId(input.deliveryId);
  if (!payment || payment.status !== "PAID") {
    blockers.push("Payment must be PAID before booking.");
  }

  let redactedAdhocOrderPayload: Record<string, unknown> | null = null;
  let redactedAssignAwbBody: Record<string, unknown> | null = null;
  let courierAssignment = resolveShiprocketBookingCourierAssignment({});
  let assignModeLabel = "n/a";
  let assignBodyShape = "n/a";

  const winnerEvaluation = orchestration?.evaluations.find(
    (evaluation) => evaluation.id === selectedOption?.evaluationId,
  );
  const quoteSnapshot = selectedOption?.quoteSnapshot as QuoteSnapshot | undefined;
  const providerMetadata = quoteSnapshot
    ? resolveShiprocketProviderMetadata(
        quoteSnapshot,
        winnerEvaluation?.providerMetadata ?? null,
      )
    : undefined;

  const metadataPostcodeMatch = providerMetadataMatchesFirstLiveRoute(providerMetadata);
  if (!metadataPostcodeMatch.ok) {
    warnings.push(
      "Quote metadata postcodes differ from fixture 160071/160022 — re-run controlled orchestrate to refresh quote.",
    );
    blockers.push(...metadataPostcodeMatch.reasons);
  }

  if (selectedOption) {
    const provider = await input.providerRepo.findById(selectedOption.providerId);
    if (!provider) {
      blockers.push("Selected provider record not found.");
    } else {
      if (provider.environment !== "LIVE") {
        blockers.push("Provider.environment must be LIVE.");
      }
      if (!isProviderBookingEligible(provider)) {
        blockers.push("Provider is not eligible for booking.");
      }
      const serviceValidation = validateSelectedService({
        provider,
        providerServiceId: selectedOption.providerServiceId,
        providerServiceCode: selectedOption.providerServiceCode,
      });
      if (!serviceValidation.valid) {
        blockers.push("Selected provider service is invalid.");
      }

      if (quoteSnapshot && serviceValidation.valid) {
        courierAssignment = resolveShiprocketBookingCourierAssignment({
          providerMetadata,
          providerQuoteId: quoteSnapshot.providerQuoteId ?? null,
        });
        assignModeLabel = courierAssignment.assignMode ?? "blocked";
        if (courierAssignment.assignMode == null) {
          blockers.push(
            "Courier assignment blocked under current AWB policy (missing courier id).",
          );
        }

        const bookingRequest = toBookingRequest(delivery, {
          serviceCode: serviceValidation.serviceCode ?? undefined,
          providerQuoteId: quoteSnapshot.providerQuoteId ?? null,
          providerMetadata,
        });

        try {
          const strictLive = isStrictLiveShiprocketBooking(
            provider.environment as ProviderEnvironment,
          );
          const payload = buildShiprocketAdhocOrderPayload({
            request: bookingRequest,
            strictLive,
          });
          redactedAdhocOrderPayload =
            redactShiprocketAdhocOrderPayloadForReport(payload);

          if (
            typeof payload.billing_address === "string" &&
            payload.billing_address !== delivery.pickup?.addressText.slice(0, 200)
          ) {
            blockers.push(
              "Internal error: billing_address does not match delivery pickup addressText.",
            );
          }
          if (
            typeof payload.shipping_address === "string" &&
            payload.shipping_address !== delivery.drop?.addressText.slice(0, 200)
          ) {
            blockers.push(
              "Internal error: shipping_address does not match delivery drop addressText.",
            );
          }
          if (
            env.SHIPROCKET_PICKUP_LOCATION?.trim() &&
            payload.pickup_location !== env.SHIPROCKET_PICKUP_LOCATION.trim()
          ) {
            blockers.push(
              "Internal error: pickup_location must equal SHIPROCKET_PICKUP_LOCATION only.",
            );
          }

          if (courierAssignment.assignMode) {
            const awbBody = buildShiprocketAssignAwbRequestBody({
              shipmentId: "900000001",
              courierId: courierAssignment.courierId,
              assignMode: courierAssignment.assignMode,
            });
            assignBodyShape =
              courierAssignment.assignMode === "PROVIDER_DEFAULT_OMIT_COURIER_ID"
                ? "{ shipment_id } only (no courier_id)"
                : "{ shipment_id, courier_id }";
            redactedAssignAwbBody = {
              ...awbBody,
              shipment_id: "[from create order response]",
            };
          }
        } catch (error) {
          blockers.push(
            error instanceof Error
              ? error.message
              : "Failed to build live booking payload.",
          );
        }
      }
    }
  }

  if (env.PAYMENT_GATEWAY === "cashfree") {
    warnings.push(
      "PAYMENT_GATEWAY=cashfree — controlled operator STUB payment path requires temporary PAYMENT_GATEWAY=stub for the stub-payment CLI only; restore cashfree after.",
    );
  }

  return {
    ok: blockers.length === 0,
    deliveryId: input.deliveryId,
    deliveryReference: record.reference,
    blockers,
    warnings,
    fixtureMatch,
    metadataPostcodeMatch,
    controlledSelection,
    courierAssignment,
    bookingSteps: {
      createOrder: {
        method: "POST",
        path: SHIPROCKET_CREATE_ADHOC_ORDER_PATH,
        assignMode: assignModeLabel,
      },
      assignAwb: {
        method: "POST",
        path: SHIPROCKET_ASSIGN_AWB_PATH,
        bodyShape: assignBodyShape,
      },
      orderShowReconciliation:
        "ShiprocketBookingService probes GET order show before create; after assign, order show confirms AWB (UNKNOWN stops lifecycle).",
    },
    addressFieldProvenance: {
      billing_address: "delivery.pickup.addressText → POST adhoc billing_address",
      shipping_address: "delivery.drop.addressText → POST adhoc shipping_address",
      pickup_location:
        "env.SHIPROCKET_PICKUP_LOCATION → pickup_location (panel label; not a substitute for billing_address)",
      billing_pincode: "quote metadata shiprocketPickupPostcode",
      shipping_pincode: "quote metadata shiprocketDeliveryPostcode",
    },
    deliveryContacts: {
      pickupAddressPreview: previewAddress(delivery.pickup?.addressText ?? ""),
      dropAddressPreview: previewAddress(delivery.drop?.addressText ?? ""),
      pickupConfiguredPanelLabel: Boolean(env.SHIPROCKET_PICKUP_LOCATION?.trim()),
    },
    redactedAdhocOrderPayload,
    redactedAssignAwbBody,
    preRetryOrderVerification: [
      "GET /v1/external/orders/show/{channelOrderId} — channel id from buildShiprocketExternalOrderId.",
      "Inspect latest ProviderBooking: BOOKED/UNKNOWN/CANCELLED; never retry confirm on UNKNOWN without reconciliation.",
      "If create order returned 4xx, redacted responseBody is in reports/.../http-exchanges.json when lifecycle artifact recorder is active.",
      "Pickup/location rejection: stop — no automatic panel fallback, retry, courier change, or cancel.",
    ],
  };
}

import type { ShiprocketOrderShowDetails } from "./shiprocket-order-show.parse.js";

export type PostAssignCourierReconciliationStatus =
  | "MATCHED"
  | "AMBIGUOUS_COURIER_ASSIGNMENT"
  | "ASSIGNED_COURIER_UNKNOWN"
  | "NOT_APPLICABLE";

export type PostAssignCourierReconciliation = {
  status: PostAssignCourierReconciliationStatus;
  quotedCourierName: string | null;
  assignedCourierName: string | null;
  assignedCourierId: string | null;
  message: string | null;
};

function normalizeCourierName(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed.toLowerCase() : null;
}

export function readQuotedCourierName(
  providerMetadata?: Record<string, unknown> | null,
): string | null {
  if (!providerMetadata) {
    return null;
  }
  const direct = providerMetadata.shiprocketCourierName;
  if (typeof direct === "string" && direct.trim().length > 0) {
    return direct.trim();
  }
  const rate = providerMetadata.shiprocketHyperlocalRate;
  if (rate && typeof rate === "object") {
    const name = (rate as Record<string, unknown>).courier_name;
    if (typeof name === "string" && name.trim().length > 0) {
      return name.trim();
    }
  }
  return null;
}

export function reconcilePostAssignCourier(input: {
  assignMode: "QUOTE_COURIER_ID" | "PROVIDER_DEFAULT_OMIT_COURIER_ID";
  providerMetadata?: Record<string, unknown> | null;
  orderShow: ShiprocketOrderShowDetails | null;
}): PostAssignCourierReconciliation {
  if (input.assignMode === "QUOTE_COURIER_ID") {
    return {
      status: "NOT_APPLICABLE",
      quotedCourierName: readQuotedCourierName(input.providerMetadata),
      assignedCourierName: input.orderShow?.courierName ?? null,
      assignedCourierId: input.orderShow?.courierId ?? null,
      message: null,
    };
  }

  const quotedCourierName = readQuotedCourierName(input.providerMetadata);
  const assignedCourierName = input.orderShow?.courierName ?? null;
  const assignedCourierId = input.orderShow?.courierId ?? null;

  if (!assignedCourierName && !assignedCourierId) {
    return {
      status: "ASSIGNED_COURIER_UNKNOWN",
      quotedCourierName,
      assignedCourierName,
      assignedCourierId,
      message:
        "Shiprocket did not return an assigned courier identity after default AWB assignment.",
    };
  }

  const quotedNorm = normalizeCourierName(quotedCourierName);
  const assignedNorm = normalizeCourierName(assignedCourierName);

  if (quotedNorm && assignedNorm && quotedNorm !== assignedNorm) {
    return {
      status: "AMBIGUOUS_COURIER_ASSIGNMENT",
      quotedCourierName,
      assignedCourierName,
      assignedCourierId,
      message:
        "Assigned courier differs from the quoted hyperlocal courier; reconciliation is required.",
    };
  }

  return {
    status: "MATCHED",
    quotedCourierName,
    assignedCourierName,
    assignedCourierId,
    message: null,
  };
}

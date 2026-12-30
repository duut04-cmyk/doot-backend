const REDACTED_HEADER_NAMES = new Set([
  "authorization",
  "x-api-key",
  "api-key",
  "x-auth-token",
  "x-dv-auth-token",
]);

const REDACT_JSON_KEYS = new Set([
  "authorization",
  "token",
  "password",
  "api_key",
  "apikey",
  "x-api-key",
  "otp",
  "pickup_otp",
  "delivery_otp",
  "pickup_code",
  "delivery_code",
]);

const MASK_IDENTIFIER_JSON_KEYS = new Set([
  "billing_customer_name",
  "shipping_customer_name",
  "customer_name",
  "billing_phone",
  "shipping_phone",
  "phone",
  "billing_email",
  "shipping_email",
  "email",
]);

const REDACT_ADDRESS_KEYS = new Set([
  "billing_address",
  "shipping_address",
  "address",
  "address_1",
  "address_2",
  "pickup_address",
  "delivery_address",
  "drop_address",
]);

const REDACT_COORD_KEYS = new Set(["latitude", "longitude", "lat", "lng"]);

const PRESERVE_NAME_KEYS = new Set([
  "courier_name",
  "status",
  "track_status",
  "package_type",
]);

function classifyRedactArtifactKey(
  key: string,
): "secret" | "mask" | "address" | "coord" | "none" {
  const lower = key.toLowerCase();
  if (REDACT_JSON_KEYS.has(lower)) {
    return "secret";
  }
  if (REDACT_COORD_KEYS.has(lower)) {
    return "coord";
  }
  if (REDACT_ADDRESS_KEYS.has(lower)) {
    return "address";
  }
  if (MASK_IDENTIFIER_JSON_KEYS.has(lower)) {
    return "mask";
  }
  if (PRESERVE_NAME_KEYS.has(lower)) {
    return "none";
  }
  if (lower.endsWith("_phone") || lower.endsWith("_mobile") || lower === "mobile") {
    return "mask";
  }
  if (lower.endsWith("_email") || lower === "email") {
    return "mask";
  }
  if (lower.includes("address") && !lower.includes("address_id")) {
    return "address";
  }
  if (
    lower.endsWith("_name") ||
    lower === "contact_name" ||
    lower === "first_name" ||
    lower === "last_name"
  ) {
    return "mask";
  }
  if (lower === "pickup" || lower === "drop" || lower === "contact") {
    return "none";
  }
  return "none";
}

function maskIdentifier(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length <= 4) {
    return "****";
  }
  return `${trimmed.slice(0, 2)}***${trimmed.slice(-2)}`;
}

export function redactProviderApiJson(value: unknown, depth = 0): unknown {
  if (depth > 32) {
    return "[truncated]";
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactProviderApiJson(item, depth + 1));
  }
  if (value && typeof value === "object") {
    const output: Record<string, unknown> = {};
    const record = value as Record<string, unknown>;
    for (const [key, nested] of Object.entries(record)) {
      const lower = key.toLowerCase();
      if (
        lower === "name" &&
        ("sku" in record || "selling_price" in record || "units" in record)
      ) {
        output[key] = nested;
        continue;
      }
      const kind = classifyRedactArtifactKey(key);
      if (kind === "secret") {
        output[key] = "[REDACTED]";
        continue;
      }
      if (kind === "coord") {
        output[key] = "[REDACTED_COORD]";
        continue;
      }
      if (kind === "address" && typeof nested === "string") {
        output[key] = "[REDACTED_ADDRESS]";
        continue;
      }
      if (kind === "mask") {
        output[key] =
          typeof nested === "string" || typeof nested === "number"
            ? maskIdentifier(String(nested))
            : "[REDACTED]";
        continue;
      }
      output[key] = redactProviderApiJson(nested, depth + 1);
    }
    return output;
  }
  return value;
}

export function redactProviderHttpHeaders(
  headers: Record<string, string>,
): Record<string, string> {
  const redacted: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    redacted[key] = REDACTED_HEADER_NAMES.has(key.toLowerCase()) ? "[REDACTED]" : value;
  }
  return redacted;
}

export function truncateRawWebhookBody(rawBody: string, maxBytes = 8192): string {
  const buf = Buffer.from(rawBody, "utf8");
  if (buf.byteLength <= maxBytes) {
    return rawBody;
  }
  return buf.subarray(0, maxBytes).toString("utf8") + "…[truncated]";
}

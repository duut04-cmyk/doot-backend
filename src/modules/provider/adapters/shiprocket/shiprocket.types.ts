import { z } from "zod";

export const shiprocketLoginResponseSchema = z
  .object({
    token: z.string().min(1).optional(),
    data: z
      .object({
        token: z.string().min(1).optional(),
      })
      .optional(),
  })
  .passthrough();

export type ShiprocketLoginResponse = z.infer<typeof shiprocketLoginResponseSchema>;

export const shiprocketHyperlocalRateEntrySchema = z
  .object({
    courier_name: z.string().optional(),
    courier_company_id: z.union([z.number(), z.string()]).optional(),
    courier_id: z.union([z.number(), z.string()]).optional(),
    rate_id: z.union([z.number(), z.string()]).optional(),
    id: z.union([z.number(), z.string()]).optional(),
    rates: z.union([z.number(), z.string()]).optional(),
    rate: z.union([z.number(), z.string()]).optional(),
    etd: z.union([z.string(), z.number()]).optional(),
    eta: z.union([z.string(), z.number()]).optional(),
    estimated_delivery_days: z.union([z.string(), z.number()]).optional(),
  })
  .passthrough();

export const shiprocketHyperlocalServiceabilityResponseSchema = z
  .object({
    status: z.union([z.boolean(), z.number(), z.string()]).optional(),
    message: z.string().optional(),
    data: z.array(shiprocketHyperlocalRateEntrySchema).optional(),
  })
  .passthrough();

export type ShiprocketHyperlocalRateEntry = z.infer<
  typeof shiprocketHyperlocalRateEntrySchema
>;

export type ParsedHyperlocalRateCandidate = {
  courierName: string | null;
  amountInr: number;
  providerQuoteId: string;
  estimatedDeliveryMinutes: number | null;
  raw: ShiprocketHyperlocalRateEntry;
};

export const shiprocketCreateAdhocOrderResponseSchema = z
  .object({
    order_id: z.union([z.number(), z.string()]).optional(),
    shipment_id: z.union([z.number(), z.string()]).optional(),
    status: z.string().optional(),
    status_code: z.union([z.number(), z.string()]).optional(),
    awb_code: z.union([z.string(), z.null()]).optional(),
    courier_company_id: z.union([z.number(), z.string(), z.null()]).optional(),
    courier_name: z.union([z.string(), z.null()]).optional(),
  })
  .passthrough();

export const shiprocketAssignAwbResponseSchema = z
  .object({
    success: z.union([z.boolean(), z.string()]).optional(),
    message: z.string().optional(),
    awb_code: z.union([z.string(), z.null()]).optional(),
    awb: z.union([z.string(), z.null()]).optional(),
  })
  .passthrough();

/** Best-effort AWB extraction from assign/awb JSON (top-level fields only). */
export function extractShiprocketAssignAwb(body: unknown): string | null {
  const parsed = shiprocketAssignAwbResponseSchema.safeParse(body);
  if (!parsed.success) {
    return null;
  }
  const row = parsed.data;
  const candidates = [row.awb_code, row.awb];
  for (const value of candidates) {
    if (typeof value === "string" && value.trim().length > 0) {
      return value.trim();
    }
  }
  return null;
}

export const shiprocketOrderShowResponseSchema = z
  .object({
    data: z
      .object({
        id: z.union([z.number(), z.string()]).optional(),
        status: z.string().optional(),
        status_code: z.union([z.number(), z.string()]).optional(),
        awb_code: z.union([z.string(), z.null()]).optional(),
        shipments: z
          .union([
            z.array(z.record(z.string(), z.unknown())),
            z.record(z.string(), z.unknown()),
          ])
          .optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

export const shiprocketPickupLocationRowSchema = z
  .object({
    id: z.union([z.number(), z.string()]).optional(),
    pickup_location: z.string().optional(),
    pickup_code: z.string().optional(),
    name: z.string().optional(),
    address: z.string().optional(),
    address_2: z.string().optional(),
    city: z.string().optional(),
    state: z.string().optional(),
    country: z.string().optional(),
    pin_code: z.union([z.string(), z.number()]).optional(),
    email: z.string().optional(),
    phone: z.union([z.string(), z.number()]).optional(),
    lat: z.union([z.string(), z.number()]).optional(),
    long: z.union([z.string(), z.number()]).optional(),
    status: z.union([z.number(), z.string()]).optional(),
  })
  .passthrough();

export type ShiprocketPickupLocationRow = z.infer<
  typeof shiprocketPickupLocationRowSchema
>;

export const shiprocketPickupLocationsResponseSchema = z
  .object({
    data: z
      .object({
        shipping_address: z.array(shiprocketPickupLocationRowSchema).optional(),
        allow_more: z.union([z.string(), z.boolean()]).optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

export const shiprocketAddPickupLocationRequestSchema = z.object({
  pickup_location: z.string().min(1).max(36),
  name: z.string().min(1).max(100),
  email: z.string().email().max(100),
  phone: z.union([z.string().regex(/^[6-9]\d{9}$/), z.number().int().positive()]),
  address: z.string().min(1).max(80),
  address_2: z.string().max(80).optional(),
  city: z.string().min(1).max(50),
  state: z.string().min(1).max(50),
  country: z.string().min(1).max(50),
  pin_code: z.union([z.string().regex(/^\d{6}$/), z.number().int()]),
  lat: z.number().optional(),
  long: z.number().optional(),
});

export type ShiprocketAddPickupLocationRequest = z.infer<
  typeof shiprocketAddPickupLocationRequestSchema
>;

export const shiprocketTrackingResponseSchema = z
  .object({
    tracking_data: z.record(z.string(), z.unknown()).optional(),
    shipment_status: z.union([z.string(), z.number()]).optional(),
    shipment_track: z.array(z.record(z.string(), z.unknown())).optional(),
    shipment_track_activities: z.array(z.record(z.string(), z.unknown())).optional(),
    track_status: z.union([z.number(), z.string()]).optional(),
    track_url: z.string().optional(),
    error: z.string().optional(),
  })
  .passthrough();

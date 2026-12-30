import { z } from "zod";
import {
  DEFAULT_LIST_LIMIT,
  DEFAULT_LIST_PAGE,
  MAX_LIST_LIMIT,
} from "../delivery/delivery.constants.js";

export const trackingHistoryQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(DEFAULT_LIST_PAGE),
  limit: z.coerce
    .number()
    .int()
    .positive()
    .max(MAX_LIST_LIMIT)
    .default(DEFAULT_LIST_LIMIT),
});

export type TrackingHistoryQuery = z.infer<typeof trackingHistoryQuerySchema>;

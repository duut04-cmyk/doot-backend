import { z } from "zod";
import {
  DEFAULT_WAITLIST_LIST_LIMIT,
  DEFAULT_WAITLIST_LIST_PAGE,
  MAX_CAMPAIGN_BODY_LENGTH,
  MAX_CAMPAIGN_NAME_LENGTH,
  MAX_CAMPAIGN_SUBJECT_LENGTH,
  MAX_WAITLIST_LIST_LIMIT,
  MAX_WAITLIST_SEARCH_LENGTH,
} from "./waitlist.constants.js";

const registrationStatuses = ["REGISTERED", "UNSUBSCRIBED"] as const;
const eligibilityStatuses = ["ELIGIBLE", "INELIGIBLE"] as const;
const deliveryStatuses = ["PENDING", "SENDING", "SENT", "FAILED"] as const;

const paginationFields = {
  page: z.coerce.number().int().positive().default(DEFAULT_WAITLIST_LIST_PAGE),
  limit: z.coerce
    .number()
    .int()
    .positive()
    .max(MAX_WAITLIST_LIST_LIMIT)
    .default(DEFAULT_WAITLIST_LIST_LIMIT),
};

function hasControlCharacter(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

export const listWaitlistRegistrationsQuerySchema = z
  .object({
    ...paginationFields,
    search: z.string().trim().min(1).max(MAX_WAITLIST_SEARCH_LENGTH).optional(),
    status: z.enum(registrationStatuses).optional(),
    eligibilityStatus: z.enum(eligibilityStatuses).optional(),
    confirmationEmailStatus: z.enum(deliveryStatuses).optional(),
    from: z.string().datetime({ offset: true }).optional(),
    to: z.string().datetime({ offset: true }).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.from && data.to) {
      const from = new Date(data.from);
      const to = new Date(data.to);
      if (from.getTime() > to.getTime()) {
        ctx.addIssue({
          code: "custom",
          path: ["to"],
          message: "to must be on or after from (inclusive registration range).",
        });
      }
    }
  });

export const waitlistRegistrationIdParamsSchema = z.object({
  id: z.string().uuid("Invalid waitlist registration id"),
});

export const waitlistPaginationQuerySchema = z.object({
  ...paginationFields,
});

export const campaignIdParamsSchema = z.object({
  id: z.string().uuid("Invalid campaign id"),
});

export const createLaunchCampaignBodySchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Campaign name is too short")
    .max(MAX_CAMPAIGN_NAME_LENGTH, "Campaign name is too long")
    .refine((value) => !hasControlCharacter(value), {
      message: "Campaign name contains invalid control characters",
    }),
  subject: z
    .string()
    .trim()
    .min(3, "Campaign subject is too short")
    .max(MAX_CAMPAIGN_SUBJECT_LENGTH, "Campaign subject is too long")
    .refine((value) => !hasControlCharacter(value), {
      message: "Campaign subject must be a single line without control characters",
    }),
  body: z
    .string()
    .trim()
    .min(1, "Campaign body is required")
    .max(MAX_CAMPAIGN_BODY_LENGTH, "Campaign body is too long")
    .refine((value) => !value.includes("\u0000"), {
      message: "Campaign body contains invalid characters",
    })
    .transform((value) => value.replaceAll("\r\n", "\n").replaceAll("\r", "\n")),
});

export type ListWaitlistRegistrationsQuery = z.infer<
  typeof listWaitlistRegistrationsQuerySchema
>;
export type WaitlistRegistrationIdParams = z.infer<
  typeof waitlistRegistrationIdParamsSchema
>;
export type WaitlistPaginationQuery = z.infer<typeof waitlistPaginationQuerySchema>;
export type CampaignIdParams = z.infer<typeof campaignIdParamsSchema>;
export type CreateLaunchCampaignBody = z.infer<typeof createLaunchCampaignBodySchema>;

export const resolveWaitlistReconciliationBodySchema = z
  .object({
    action: z.enum([
      "CONFIRM_PROVIDER_ACCEPTED",
      "CONFIRM_NOT_ACCEPTED",
      "KEEP_BLOCKED",
    ]),
    reason: z
      .string()
      .trim()
      .min(8, "A specific reconciliation reason is required.")
      .max(500, "Reconciliation reason is too long.")
      .refine((value) => !hasControlCharacter(value), {
        message: "Reconciliation reason contains invalid control characters.",
      }),
    providerMessageId: z
      .string()
      .trim()
      .min(1)
      .max(256)
      .regex(/^[A-Za-z0-9._:-]+$/, "Invalid provider message id.")
      .optional(),
  })
  .strict();

export type ResolveWaitlistReconciliationBody = z.infer<
  typeof resolveWaitlistReconciliationBodySchema
>;

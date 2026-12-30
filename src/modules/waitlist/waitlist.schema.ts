import { z } from "zod";

const sourceSchema = z
  .string()
  .trim()
  .min(1, "Source is invalid")
  .max(64, "Source is too long")
  .regex(
    /^[A-Za-z0-9][A-Za-z0-9_-]*$/,
    "Source must contain only letters, numbers, underscores, or hyphens",
  );

/**
 * Public waitlist registration body.
 *
 * Unknown keys (including client-supplied eligibility, timestamps, promotion
 * windows, fee percentages, or customer identity) are stripped by Zod and are
 * never read by the service.
 */
export const registerWaitlistSchema = z.object({
  name: z.string().trim().min(2, "Name is too short").max(100, "Name is too long"),
  email: z
    .string()
    .trim()
    .email("Invalid email address")
    .max(320, "Email is too long")
    .transform((value) => value.toLowerCase()),
  source: sourceSchema.optional(),
});

export type RegisterWaitlistBody = z.infer<typeof registerWaitlistSchema>;

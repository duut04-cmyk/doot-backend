const waitlistErrorSchema = {
  type: "object",
  properties: {
    success: { type: "boolean", example: false },
    error: {
      type: "object",
      properties: {
        code: { type: "string" },
        message: { type: "string" },
      },
      required: ["code", "message"],
    },
    requestId: { type: "string" },
  },
  required: ["success", "error", "requestId"],
} as const;

const waitlistRegistrationSuccessSchema = {
  type: "object",
  properties: {
    success: { type: "boolean", example: true },
    data: {
      type: "object",
      properties: {
        status: {
          type: "string",
          enum: ["REGISTERED", "ALREADY_REGISTERED"],
          example: "REGISTERED",
        },
        confirmationEmail: {
          type: "string",
          enum: ["ACCEPTED", "FAILED", "RECONCILIATION_REQUIRED", "NOT_SENT"],
          example: "ACCEPTED",
          description:
            "Separate email-delivery outcome. ACCEPTED means the provider accepted the message (inbox delivery is not confirmed); FAILED means direct delivery definitively failed; RECONCILIATION_REQUIRED means the outcome is ambiguous. NOT_SENT is used only for duplicate registrations.",
        },
      },
      required: ["status", "confirmationEmail"],
    },
    message: { type: "string" },
  },
  required: ["success", "data", "message"],
} as const;

export const waitlistSwaggerPaths = {
  "/api/v1/waitlist": {
    post: {
      tags: ["Waitlist"],
      summary: "Join the launch waitlist",
      description:
        "Public endpoint (no authentication required). Persists and commits a normalized waitlist registration before the inclusive cutoff (January 12, 2027, 23:59:59 IST), then attempts one direct synchronous confirmation-email delivery through the existing Resend integration without holding a database transaction open during the network call. The response separates registration success from the email outcome (ACCEPTED, FAILED, or RECONCILIATION_REQUIRED). Duplicate normalized emails return the generic ALREADY_REGISTERED/NOT_SENT response without creating another registration or triggering another email. Client-supplied eligibility, timestamps, promotion windows, fee fields, and identity are ignored.",
      requestBody: {
        required: true,
        content: {
          "application/json": {
            schema: {
              type: "object",
              required: ["name", "email"],
              properties: {
                name: {
                  type: "string",
                  minLength: 2,
                  maxLength: 100,
                  example: "Jane Doe",
                },
                email: {
                  type: "string",
                  format: "email",
                  maxLength: 320,
                  example: "jane@example.com",
                  description: "Trimmed and lowercased before uniqueness checks.",
                },
                source: {
                  type: "string",
                  maxLength: 64,
                  example: "WAITLIST_PAGE",
                  description:
                    "Optional source metadata; never affects eligibility or pricing.",
                },
              },
            },
          },
        },
      },
      responses: {
        201: {
          description:
            "Newly registered. The separate confirmationEmail field reports direct email delivery as ACCEPTED (provider accepted, inbox delivery unconfirmed), FAILED (definitive failure), or RECONCILIATION_REQUIRED (ambiguous outcome requiring reconciliation). Registration remains successful even when email delivery fails or is ambiguous.",
          content: {
            "application/json": {
              schema: waitlistRegistrationSuccessSchema,
            },
          },
        },
        200: {
          description:
            "Normalized email was already registered; no new registration was created and no email was sent (confirmationEmail: NOT_SENT).",
          content: {
            "application/json": {
              schema: waitlistRegistrationSuccessSchema,
            },
          },
        },
        400: {
          description: "Validation error",
          content: {
            "application/json": { schema: waitlistErrorSchema },
          },
        },
        410: {
          description: "Waitlist registration closed after the cutoff",
          content: {
            "application/json": { schema: waitlistErrorSchema },
          },
        },
        429: {
          description: "Rate limit exceeded",
          content: {
            "application/json": { schema: waitlistErrorSchema },
          },
        },
        503: {
          description: "Registration temporarily unavailable",
          content: {
            "application/json": { schema: waitlistErrorSchema },
          },
        },
      },
    },
  },
  "/api/v1/waitlist/policy": {
    get: {
      tags: ["Waitlist"],
      summary: "Get canonical waitlist launch policy",
      description:
        "Public endpoint (no authentication required). Returns the canonical machine-readable policy instants and display strings for launch, registration cutoff, promotional period, platform fee defaults, and GST. Launch: January 13, 2027, 00:00:00 IST. Registration cutoff: January 12, 2027, 23:59:59 IST. Promotional period: January 13, 2027 through April 12, 2027 inclusive IST.",
      responses: {
        200: {
          description: "Canonical waitlist launch policy",
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  success: { type: "boolean", example: true },
                  data: {
                    type: "object",
                    properties: {
                      timeZone: { type: "string", example: "Asia/Kolkata" },
                      launchAt: {
                        type: "string",
                        format: "date-time",
                        example: "2027-01-12T18:30:00.000Z",
                      },
                      registrationCutoffAt: {
                        type: "string",
                        format: "date-time",
                        example: "2027-01-12T18:29:59.000Z",
                      },
                      promotionStartsAt: {
                        type: "string",
                        format: "date-time",
                        example: "2027-01-12T18:30:00.000Z",
                      },
                      promotionEndsAt: {
                        type: "string",
                        format: "date-time",
                        example: "2027-04-12T18:30:00.000Z",
                      },
                      promotionFeePercent: { type: "integer", example: 5 },
                      regularPlatformFeeDefaultPercent: {
                        type: "integer",
                        example: 10,
                      },
                      gstPercent: { type: "integer", example: 18 },
                      display: {
                        type: "object",
                        properties: {
                          launchDate: {
                            type: "string",
                            example: "January 13, 2027",
                          },
                          launchDateTimeIst: {
                            type: "string",
                            example: "January 13, 2027, 00:00:00 IST",
                          },
                          cutoffDateTimeIst: {
                            type: "string",
                            example: "January 12, 2027, 23:59:59 IST",
                          },
                          promotionPeriodIst: {
                            type: "string",
                            example:
                              "January 13, 2027 through April 12, 2027 inclusive IST",
                          },
                        },
                      },
                    },
                  },
                },
                required: ["success", "data"],
              },
            },
          },
        },
      },
    },
  },
} as const;

const adminErrorSchema = {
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

const adminSecurity = [{ bearerAuth: [] }] as const;

const errorResponse = (description: string) => ({
  description,
  content: { "application/json": { schema: adminErrorSchema } },
});

const paginationSchema = {
  type: "object",
  properties: {
    page: { type: "integer", example: 1 },
    limit: { type: "integer", example: 20 },
    total: { type: "integer", example: 42 },
    totalPages: { type: "integer", example: 3 },
  },
  required: ["page", "limit", "total", "totalPages"],
} as const;

const registrationListItemSchema = {
  type: "object",
  properties: {
    id: { type: "string", format: "uuid" },
    name: { type: "string" },
    email: { type: "string", format: "email" },
    registeredAt: { type: "string", format: "date-time" },
    status: { type: "string", enum: ["REGISTERED", "UNSUBSCRIBED"] },
    eligibilityStatus: { type: "string", enum: ["ELIGIBLE", "INELIGIBLE"] },
    confirmationEmailStatus: {
      type: "string",
      enum: ["PENDING", "SENDING", "SENT", "FAILED"],
    },
    confirmationEmailAutoRolloutEligible: { type: "boolean" },
    confirmationEmailAttempts: { type: "integer" },
    confirmationEmailSentAt: {
      type: "string",
      format: "date-time",
      nullable: true,
    },
  },
} as const;

const registrationDetailSchema = {
  type: "object",
  properties: {
    id: { type: "string", format: "uuid" },
    name: { type: "string" },
    email: { type: "string", format: "email" },
    source: { type: "string" },
    registeredAt: { type: "string", format: "date-time" },
    status: { type: "string", enum: ["REGISTERED", "UNSUBSCRIBED"] },
    eligibilityStatus: { type: "string", enum: ["ELIGIBLE", "INELIGIBLE"] },
    promotionStartsAt: { type: "string", format: "date-time" },
    promotionEndsAt: { type: "string", format: "date-time" },
    promotionPolicyStatus: {
      type: "string",
      enum: ["CURRENT_POLICY", "HISTORICAL_STORED"],
      description:
        "CURRENT_POLICY when the stored promotion window exactly matches the current policy window (January 13, 2027 through April 12, 2027 inclusive IST); HISTORICAL_STORED when the registration retains a previously stored promotion window.",
    },
    confirmationEmailStatus: {
      type: "string",
      enum: ["PENDING", "SENDING", "SENT", "FAILED"],
    },
    confirmationEmailAutoRolloutEligible: { type: "boolean" },
    confirmationEmailAttempts: { type: "integer" },
    confirmationEmailLastAttemptAt: {
      type: "string",
      format: "date-time",
      nullable: true,
    },
    confirmationEmailSentAt: {
      type: "string",
      format: "date-time",
      nullable: true,
    },
    confirmationEmailErrorCode: { type: "string", nullable: true },
    confirmationEmailErrorMessage: { type: "string", nullable: true },
  },
} as const;

const campaignCountsSchema = {
  type: "object",
  properties: {
    recipientCount: { type: "integer" },
    pendingCount: { type: "integer" },
    sendingCount: { type: "integer" },
    sentCount: { type: "integer" },
    failedCount: { type: "integer" },
  },
  required: [
    "recipientCount",
    "pendingCount",
    "sendingCount",
    "sentCount",
    "failedCount",
  ],
} as const;

const campaignSummarySchema = {
  type: "object",
  properties: {
    id: { type: "string", format: "uuid" },
    name: { type: "string" },
    subject: { type: "string" },
    status: {
      type: "string",
      enum: ["QUEUED", "RUNNING", "COMPLETED", "COMPLETED_WITH_FAILURES", "FAILED"],
    },
    createdAt: { type: "string", format: "date-time" },
    startedAt: { type: "string", format: "date-time", nullable: true },
    completedAt: { type: "string", format: "date-time", nullable: true },
    ...campaignCountsSchema.properties,
  },
  required: [
    "id",
    "name",
    "subject",
    "status",
    "createdAt",
    "startedAt",
    "completedAt",
    "recipientCount",
    "pendingCount",
    "sendingCount",
    "sentCount",
    "failedCount",
  ],
} as const;

const campaignDetailSchema = {
  type: "object",
  properties: {
    ...campaignSummarySchema.properties,
    body: { type: "string" },
  },
  required: [...campaignSummarySchema.required, "body"],
} as const;

const campaignRecipientSchema = {
  type: "object",
  properties: {
    id: { type: "string", format: "uuid" },
    waitlistRegistrationId: { type: "string", format: "uuid" },
    email: { type: "string", format: "email" },
    status: {
      type: "string",
      enum: ["PENDING", "SENDING", "SENT", "FAILED"],
    },
    attempts: { type: "integer" },
    nextAttemptAt: { type: "string", format: "date-time", nullable: true },
    lastAttemptAt: { type: "string", format: "date-time", nullable: true },
    sentAt: { type: "string", format: "date-time", nullable: true },
    failureCode: { type: "string", nullable: true },
    failureMessage: { type: "string", nullable: true },
  },
} as const;

export const waitlistAdminSwaggerPaths = {
  "/api/v1/admin/waitlist": {
    get: {
      tags: ["Admin Waitlist"],
      summary: "List waitlist registrations",
      description:
        "Requires ADMIN role. Paginated list ordered newest registrations first, with optional search by name/email, status/eligibility/confirmation-email filters, and inclusive registration date range.",
      security: adminSecurity,
      parameters: [
        { name: "page", in: "query", schema: { type: "integer", default: 1 } },
        {
          name: "limit",
          in: "query",
          schema: { type: "integer", default: 20, maximum: 100 },
        },
        { name: "search", in: "query", schema: { type: "string" } },
        {
          name: "status",
          in: "query",
          schema: { type: "string", enum: ["REGISTERED", "UNSUBSCRIBED"] },
        },
        {
          name: "eligibilityStatus",
          in: "query",
          schema: { type: "string", enum: ["ELIGIBLE", "INELIGIBLE"] },
        },
        {
          name: "confirmationEmailStatus",
          in: "query",
          schema: {
            type: "string",
            enum: ["PENDING", "SENDING", "SENT", "FAILED"],
          },
        },
        { name: "from", in: "query", schema: { type: "string", format: "date-time" } },
        { name: "to", in: "query", schema: { type: "string", format: "date-time" } },
      ],
      responses: {
        200: {
          description: "Paginated waitlist registrations",
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  success: { type: "boolean", example: true },
                  data: {
                    type: "object",
                    properties: {
                      items: {
                        type: "array",
                        items: registrationListItemSchema,
                      },
                      ...paginationSchema.properties,
                    },
                  },
                },
              },
            },
          },
        },
        400: errorResponse("Validation error"),
        401: errorResponse("Unauthorized"),
        403: errorResponse("Forbidden — ADMIN role required"),
      },
    },
  },
  "/api/v1/admin/waitlist/stats": {
    get: {
      tags: ["Admin Waitlist"],
      summary: "Get waitlist aggregate statistics",
      description:
        "Requires ADMIN role. Counts are a point-in-time snapshot computed from grouped database aggregates (and a cutoff count) in a repeatable-read transaction. `snapshotAt` is the response generation timestamp. Eligible counts reflect persisted eligibilityStatus; `afterCutoffRegistrations` counts registrations with registeredAt after the inclusive cutoff.",
      security: adminSecurity,
      responses: {
        200: {
          description: "Point-in-time waitlist statistics snapshot",
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  success: { type: "boolean", example: true },
                  data: {
                    type: "object",
                    properties: {
                      totalRegistrations: { type: "integer" },
                      eligibleRegistrations: { type: "integer" },
                      ineligibleRegistrations: { type: "integer" },
                      afterCutoffRegistrations: { type: "integer" },
                      unsubscribedRegistrations: { type: "integer" },
                      confirmationEmailPending: { type: "integer" },
                      confirmationEmailSending: { type: "integer" },
                      confirmationEmailSent: { type: "integer" },
                      confirmationEmailFailed: { type: "integer" },
                      snapshotAt: { type: "string", format: "date-time" },
                    },
                  },
                },
              },
            },
          },
        },
        401: errorResponse("Unauthorized"),
        403: errorResponse("Forbidden — ADMIN role required"),
      },
    },
  },
  "/api/v1/admin/waitlist/{id}": {
    get: {
      tags: ["Admin Waitlist"],
      summary: "Get waitlist registration detail",
      description:
        "Requires ADMIN role. Returns safe registration and confirmation-email metadata. Never returns claim tokens or internal provider identifiers.",
      security: adminSecurity,
      parameters: [
        {
          name: "id",
          in: "path",
          required: true,
          schema: { type: "string", format: "uuid" },
        },
      ],
      responses: {
        200: {
          description: "Waitlist registration detail",
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  success: { type: "boolean", example: true },
                  data: registrationDetailSchema,
                },
              },
            },
          },
        },
        400: errorResponse("Validation error"),
        401: errorResponse("Unauthorized"),
        403: errorResponse("Forbidden — ADMIN role required"),
        404: errorResponse("Waitlist registration not found"),
      },
    },
    delete: {
      tags: ["Admin Waitlist"],
      summary: "Delete a waitlist registration",
      description:
        "Requires ADMIN role. Permanently deletes an unlinked waitlist registration and its confirmation-email state. Registrations referenced by a launch campaign recipient are protected by the foreign-key restriction and return 409 WAITLIST_REGISTRATION_HAS_CAMPAIGN_RECIPIENTS. Missing registrations return 404 WAITLIST_REGISTRATION_NOT_FOUND.",
      security: adminSecurity,
      parameters: [
        {
          name: "id",
          in: "path",
          required: true,
          schema: { type: "string", format: "uuid" },
        },
      ],
      responses: {
        200: {
          description: "Waitlist registration deleted",
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  success: { type: "boolean", example: true },
                  data: {
                    type: "object",
                    properties: {
                      id: { type: "string", format: "uuid" },
                      deleted: { type: "boolean", example: true },
                    },
                    required: ["id", "deleted"],
                  },
                },
              },
            },
          },
        },
        400: errorResponse("Validation error"),
        401: errorResponse("Unauthorized"),
        403: errorResponse("Forbidden — ADMIN role required"),
        404: errorResponse("Waitlist registration not found"),
        409: errorResponse(
          "Waitlist registration is linked to a launch campaign recipient",
        ),
      },
    },
  },
  "/api/v1/admin/waitlist/campaigns": {
    get: {
      tags: ["Admin Waitlist"],
      summary: "List launch announcement campaigns",
      description:
        "Requires ADMIN role. Paginated campaign list with recipient status counts.",
      security: adminSecurity,
      parameters: [
        { name: "page", in: "query", schema: { type: "integer", default: 1 } },
        {
          name: "limit",
          in: "query",
          schema: { type: "integer", default: 20, maximum: 100 },
        },
      ],
      responses: {
        200: {
          description: "Paginated campaign list",
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  success: { type: "boolean", example: true },
                  data: {
                    type: "object",
                    properties: {
                      items: {
                        type: "array",
                        items: campaignSummarySchema,
                      },
                      ...paginationSchema.properties,
                    },
                  },
                },
              },
            },
          },
        },
        401: errorResponse("Unauthorized"),
        403: errorResponse("Forbidden — ADMIN role required"),
      },
    },
    post: {
      tags: ["Admin Waitlist"],
      summary: "Create a launch campaign draft",
      description:
        "Requires ADMIN role. Creates a QUEUED campaign draft; does not send email or create recipients. Campaign subject/body are stored as plain text and HTML-escaped when rendered. Supports optional Idempotency-Key header (max 128 chars); replaying the same key and payload returns the existing campaign, while a different payload returns 409 IDEMPOTENCY_CONFLICT. Audience policy for later start: status=REGISTERED, eligibilityStatus=ELIGIBLE, and registeredAt within the inclusive cutoff.",
      security: adminSecurity,
      parameters: [
        {
          name: "Idempotency-Key",
          in: "header",
          required: false,
          schema: { type: "string", maxLength: 128 },
        },
      ],
      requestBody: {
        required: true,
        content: {
          "application/json": {
            schema: {
              type: "object",
              required: ["name", "subject", "body"],
              properties: {
                name: { type: "string", minLength: 2, maxLength: 120 },
                subject: {
                  type: "string",
                  minLength: 3,
                  maxLength: 200,
                  description:
                    "Single-line plain-text subject; control characters/newlines are rejected.",
                },
                body: {
                  type: "string",
                  minLength: 1,
                  maxLength: 5000,
                  description:
                    "Plain-text announcement body; rendered with HTML escaping and not as raw HTML.",
                },
              },
            },
          },
        },
      },
      responses: {
        201: {
          description: "Campaign draft created or idempotently replayed",
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  success: { type: "boolean", example: true },
                  data: campaignDetailSchema,
                },
              },
            },
          },
        },
        400: errorResponse("Validation error"),
        401: errorResponse("Unauthorized"),
        403: errorResponse("Forbidden — ADMIN role required"),
        409: errorResponse("Idempotency key reused with different payload"),
      },
    },
  },
  "/api/v1/admin/waitlist/campaigns/{id}": {
    get: {
      tags: ["Admin Waitlist"],
      summary: "Get campaign detail with paginated recipients",
      description:
        "Requires ADMIN role. Returns aggregate campaign progress and paginated recipient delivery metadata (no claim tokens or provider internals).",
      security: adminSecurity,
      parameters: [
        {
          name: "id",
          in: "path",
          required: true,
          schema: { type: "string", format: "uuid" },
        },
        { name: "page", in: "query", schema: { type: "integer", default: 1 } },
        {
          name: "limit",
          in: "query",
          schema: { type: "integer", default: 20, maximum: 100 },
        },
      ],
      responses: {
        200: {
          description: "Campaign detail and paginated recipients",
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  success: { type: "boolean", example: true },
                  data: {
                    type: "object",
                    properties: {
                      campaign: campaignDetailSchema,
                      recipients: {
                        type: "object",
                        properties: {
                          items: {
                            type: "array",
                            items: campaignRecipientSchema,
                          },
                          ...paginationSchema.properties,
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        400: errorResponse("Validation error"),
        401: errorResponse("Unauthorized"),
        403: errorResponse("Forbidden — ADMIN role required"),
        404: errorResponse("Campaign not found"),
      },
    },
  },
  "/api/v1/admin/waitlist/campaigns/{id}/start": {
    post: {
      tags: ["Admin Waitlist"],
      summary: "Start a launch campaign",
      description:
        "Requires ADMIN role. Blocked with 409 WAITLIST_CAMPAIGN_NOT_YET_LAUNCHED before January 13, 2027, 00:00:00 IST (inclusive launch instant) with no campaign or recipient mutation. At/after launch, transactionally claims a QUEUED campaign and snapshots recipients under the approved audience policy: status=REGISTERED, eligibilityStatus=ELIGIBLE, and registration at/before cutoff; unsubscribed and ineligible registrations are excluded. Recipient emails are snapshotted. The admin request then delivers eligible recipients immediately through the configured provider on the request path without a background worker; failed recipients remain FAILED for explicit admin retry. Zero-recipient campaigns finish as COMPLETED. Repeating start returns a safe existing-state response without duplicating recipients or resending.",
      security: adminSecurity,
      parameters: [
        {
          name: "id",
          in: "path",
          required: true,
          schema: { type: "string", format: "uuid" },
        },
      ],
      responses: {
        200: {
          description: "Campaign started or existing started-state returned",
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  success: { type: "boolean", example: true },
                  data: {
                    type: "object",
                    properties: {
                      id: { type: "string", format: "uuid" },
                      status: {
                        type: "string",
                        enum: [
                          "QUEUED",
                          "RUNNING",
                          "COMPLETED",
                          "COMPLETED_WITH_FAILURES",
                          "FAILED",
                        ],
                      },
                      recipientCount: { type: "integer" },
                      startedAt: {
                        type: "string",
                        format: "date-time",
                        nullable: true,
                      },
                      alreadyStarted: { type: "boolean" },
                    },
                  },
                },
              },
            },
          },
        },
        400: errorResponse("Validation error"),
        401: errorResponse("Unauthorized"),
        403: errorResponse("Forbidden — ADMIN role required"),
        404: errorResponse("Campaign not found"),
        409: errorResponse(
          "Campaign start blocked before January 13, 2027, 00:00:00 IST",
        ),
      },
    },
  },
  "/api/v1/admin/waitlist/campaigns/{id}/retry-failed": {
    post: {
      tags: ["Admin Waitlist"],
      summary: "Requeue failed campaign recipients",
      description:
        "Requires ADMIN role. Explicitly requeues only FAILED recipients back to PENDING for another delivery cycle without creating duplicate recipients or resending already-SENT recipients. Preserves recipient identity/email snapshot and last error metadata until the next attempt. Idempotent when no failed recipients remain.",
      security: adminSecurity,
      parameters: [
        {
          name: "id",
          in: "path",
          required: true,
          schema: { type: "string", format: "uuid" },
        },
      ],
      responses: {
        200: {
          description: "Failed recipients requeued or safe no-op state",
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  success: { type: "boolean", example: true },
                  data: {
                    type: "object",
                    properties: {
                      id: { type: "string", format: "uuid" },
                      status: {
                        type: "string",
                        enum: [
                          "QUEUED",
                          "RUNNING",
                          "COMPLETED",
                          "COMPLETED_WITH_FAILURES",
                          "FAILED",
                        ],
                      },
                      recipientCount: { type: "integer" },
                      requeuedCount: { type: "integer" },
                    },
                  },
                },
              },
            },
          },
        },
        400: errorResponse("Validation error"),
        401: errorResponse("Unauthorized"),
        403: errorResponse("Forbidden — ADMIN role required"),
        404: errorResponse("Campaign not found"),
      },
    },
  },
  "/api/v1/admin/waitlist/{id}/retry-confirmation-email": {
    post: {
      tags: ["Admin Waitlist"],
      summary: "Retry a failed confirmation email",
      description:
        "Requires ADMIN role. Atomically resets only a FAILED confirmation email to PENDING with attempts reset to 0 and nextAttemptAt set to now, then performs one direct delivery attempt through the configured provider on the request path without a background confirmation worker. SENT, PENDING, and SENDING jobs are never modified; non-FAILED requests return 409 WAITLIST_CONFIRMATION_EMAIL_NOT_FAILED. Preserves last-attempt/error audit fields and provider idempotency/retry-window safeguards. The response reports the actual persisted state observed after the direct delivery attempt.",
      security: adminSecurity,
      parameters: [
        {
          name: "id",
          in: "path",
          required: true,
          schema: { type: "string", format: "uuid" },
        },
      ],
      responses: {
        200: {
          description: "Failed confirmation email reset and direct delivery attempted",
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  success: { type: "boolean", example: true },
                  data: {
                    type: "object",
                    properties: {
                      id: { type: "string", format: "uuid" },
                      confirmationEmailStatus: {
                        type: "string",
                        enum: ["PENDING", "SENDING", "SENT", "FAILED"],
                      },
                      confirmationEmailAttempts: { type: "integer", example: 0 },
                      confirmationEmailNextAttemptAt: {
                        type: "string",
                        format: "date-time",
                        nullable: true,
                      },
                      requeuedCount: { type: "integer", example: 1 },
                    },
                  },
                },
              },
            },
          },
        },
        400: errorResponse("Validation error"),
        401: errorResponse("Unauthorized"),
        403: errorResponse("Forbidden — ADMIN role required"),
        404: errorResponse("Waitlist registration not found"),
        409: errorResponse("Only failed confirmation emails can be retried"),
      },
    },
  },
} as const;

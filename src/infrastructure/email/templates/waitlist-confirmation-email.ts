import type { WaitlistEligibilityStatus } from "@prisma/client";
import {
  resolveWaitlistPromotionPeriodIst,
  WAITLIST_POLICY_COPY,
} from "../../../modules/waitlist/waitlist.copy.js";

export type WaitlistConfirmationEmailContent = {
  subject: string;
  preheader: string;
  text: string;
  html: string;
};

type PolicyDetail = {
  label: string;
  value: string;
};

type ConfirmationPolicyCopy = {
  label: string;
  paragraphs: string[];
  details: PolicyDetail[];
};

function resolveConfirmationPolicyCopy(
  eligibilityStatus: WaitlistEligibilityStatus | null | undefined,
  promotionStartsAt?: Date | string | null,
  promotionEndsAt?: Date | string | null,
): ConfirmationPolicyCopy {
  const policy = WAITLIST_POLICY_COPY;
  const promotionPeriodIst = resolveWaitlistPromotionPeriodIst(
    promotionStartsAt,
    promotionEndsAt,
  );

  switch (eligibilityStatus) {
    case "ELIGIBLE":
      return {
        label: "Waitlist launch promotion",
        paragraphs: [
          "Your registration qualifies for the Waitlist launch promotion.",
          `You qualify for a reduced ${policy.promotionFeePercent}% platform fee on eligible bookings during the promotion period. This ${policy.promotionFeePercent}% is the platform fee, not a discount on the entire booking amount.`,
        ],
        details: [
          { label: "Promotion period", value: `${promotionPeriodIst}.` },
          {
            label: "Regular fee",
            value: `${policy.regularFeeDescription} applies when the promotion does not apply.`,
          },
          { label: "Taxes", value: `${policy.gstDescription}.` },
        ],
      };

    case "INELIGIBLE":
      return {
        label: "Registration details",
        paragraphs: [
          "This waitlist registration is not eligible for the Waitlist launch promotion.",
          `Standard platform fee: ${policy.regularFeeDescription} applies to bookings from this registration.`,
        ],
        details: [{ label: "Taxes", value: `${policy.gstDescription}.` }],
      };

    default:
      return {
        label: "Registration details",
        paragraphs: [
          "Your delivery quote will show the platform fee that applies to your booking.",
        ],
        details: [{ label: "Taxes", value: `${policy.gstDescription}.` }],
      };
  }
}

const WAITLIST_BENEFITS = [
  {
    number: "01",
    title: "One simpler way",
    description: "Local pickup and delivery, without the unnecessary complexity.",
  },
  {
    number: "02",
    title: "Built around your city",
    description: "A simpler way to send anything locally.",
  },
  {
    number: "03",
    title: "Stay tuned",
    description: "Watch for further launch updates from us.",
  },
] as const;

const FEE_BASIS_NOTE =
  "Platform fees are calculated on the provider quote, not the final payable amount.";

/**
 * Resolves a safe natural greeting name from the persisted registration name.
 * Returns the first whitespace-delimited name token and falls back to "there"
 * for missing, blank, or non-name values. Capitalization is preserved exactly.
 */
function resolveRecipientGreetingName(
  recipientName: string | null | undefined,
): string {
  const trimmed = typeof recipientName === "string" ? recipientName.trim() : "";
  if (!trimmed) {
    return "there";
  }
  const [firstName] = trimmed.split(/\s+/);
  if (!firstName || !/\p{L}/u.test(firstName)) {
    return "there";
  }
  return firstName;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/**
 * Waitlist registration confirmation email — a launch invitation in the Doot
 * brand system. Promotional wording is driven only by the persisted
 * eligibility status and stored promotion window supplied by the caller;
 * missing, unknown, or unrecognized eligibility renders neutral copy, and
 * missing/invalid stored windows fall back to current policy copy.
 */
export function buildWaitlistConfirmationEmail(input: {
  appName: string;
  recipientName?: string | null;
  eligibilityStatus?: WaitlistEligibilityStatus | null;
  promotionStartsAt?: Date | string | null;
  promotionEndsAt?: Date | string | null;
}): WaitlistConfirmationEmailContent {
  const {
    appName,
    recipientName,
    eligibilityStatus,
    promotionStartsAt,
    promotionEndsAt,
  } = input;

  const policy = WAITLIST_POLICY_COPY;
  const greetingName = resolveRecipientGreetingName(recipientName);
  const subject = `You're on the ${appName} waitlist. Something exciting is coming.`;
  const preheader = `Your place is confirmed. Get ready for the ${appName} launch.`;
  const policyCopy = resolveConfirmationPolicyCopy(
    eligibilityStatus,
    promotionStartsAt,
    promotionEndsAt,
  );

  const text = [
    subject,
    "",
    preheader,
    "",
    "Something exciting is taking shape.",
    "And you're invited to be part of it.",
    "",
    `Hi ${greetingName},`,
    "",
    "Registration confirmed.",
    "",
    `You're officially on the ${appName} waitlist.`,
    "",
    `Thank you for joining the ${appName} waitlist. Your registration has been successfully received, and we're excited to have you with us.`,
    "",
    "We'll keep you informed as we get closer to launch.",
    "",
    "LAUNCH DETAILS",
    `${appName} launches ${policy.launchDate} (${policy.launchDateTimeIst}).`,
    `${policyCopy.label}:`,
    ...policyCopy.paragraphs,
    ...policyCopy.details.map((detail) => `- ${detail.label}: ${detail.value}`),
    FEE_BASIS_NOTE,
    "",
    "WHAT'S AHEAD",
    ...WAITLIST_BENEFITS.map((benefit) => `- ${benefit.title}: ${benefit.description}`),
    "",
    "We're building something special, and we're glad you're part of the journey.",
    "",
    "See you at launch.",
    "",
    `The ${appName} Team`,
    "",
    `You're receiving this email because you registered for the ${appName} waitlist.`,
    `${appName} — Local deliveries, simplified.`,
  ].join("\n");

  const htmlPolicyParagraphs = policyCopy.paragraphs
    .map(
      (paragraph) =>
        `<p style="margin:0 0 9px 0;font-size:13px;line-height:20px;color:#4B5563;">${escapeHtml(paragraph)}</p>`,
    )
    .join("\n                      ");
  const htmlPolicyDetails = policyCopy.details
    .map(
      (detail) =>
        `<p style="margin:0 0 6px 0;font-size:13px;line-height:19px;color:#4B5563;"><strong style="color:#2F363E;">${escapeHtml(detail.label)}:</strong> ${escapeHtml(detail.value)}</p>`,
    )
    .join("\n                      ");
  const htmlBenefits = WAITLIST_BENEFITS.map(
    (benefit) => `
                  <tr>
                    <td width="42" valign="top" style="width:42px;padding:0 12px 14px 0;">
                      <table role="presentation" width="36" cellspacing="0" cellpadding="0" border="0" style="width:36px;border-collapse:separate;border-spacing:0;background-color:#FFF0E3;border-radius:10px;">
                        <tr>
                          <td align="center" valign="middle" style="height:36px;padding:0;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:11px;line-height:14px;font-weight:800;letter-spacing:0.06em;color:#A83A00;">${benefit.number}</td>
                        </tr>
                      </table>
                    </td>
                    <td valign="top" style="padding:0 0 14px 0;">
                      <p style="margin:0 0 3px 0;font-size:15px;line-height:21px;font-weight:700;color:#191919;">${escapeHtml(benefit.title)}</p>
                      <p style="margin:0;font-size:13px;line-height:20px;color:#5B6470;">${escapeHtml(benefit.description)}</p>
                    </td>
                  </tr>`,
  ).join("");

  const html = `<!DOCTYPE html>
<html lang="en" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="x-apple-disable-message-reformatting" />
    <meta name="color-scheme" content="light only" />
    <meta name="supported-color-schemes" content="light only" />
    <title>${escapeHtml(subject)}</title>
    <style>
      :root { color-scheme: light only; supported-color-schemes: light only; }
      body, table, td, a { -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; }
      table, td { mso-table-lspace: 0pt !important; mso-table-rspace: 0pt !important; }
      @media screen and (max-width: 600px) {
        .email-container { width: 100% !important; max-width: 100% !important; }
        .mobile-px { padding-left: 20px !important; padding-right: 20px !important; }
        .mobile-px-x { padding-left: 14px !important; padding-right: 14px !important; }
        .hero-pad { padding: 28px 22px 26px 22px !important; }
        .hero-headline { font-size: 30px !important; line-height: 34px !important; }
        .hero-subheadline { font-size: 21px !important; line-height: 27px !important; }
        .launch-date { font-size: 30px !important; line-height: 35px !important; }
        .confirmation-panel { padding: 22px 20px !important; }
        .hero-card { border-radius: 18px !important; }
        .helpful-cell { display: block !important; width: 100% !important; }
        .hide-mobile { display: none !important; }
      }
    </style>
  </head>
  <body style="margin:0;padding:0;width:100%;background-color:#FFF9F3;color:#191919;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;">
    <div style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;color:#FFF9F3;">${escapeHtml(preheader)}</div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;background-color:#FFF9F3;border-collapse:collapse;">
      <tr>
        <td align="center" style="padding:28px 12px 36px 12px;">
          <!--[if mso]>
          <table role="presentation" width="640" cellspacing="0" cellpadding="0" border="0"><tr><td>
          <![endif]-->
          <table role="presentation" width="100%" class="email-container" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:640px;border-collapse:separate;border-spacing:0;background-color:#FFFDF9;border:1px solid #EAE7E3;border-radius:24px;">
            <tr>
              <td class="mobile-px" style="padding:26px 40px 20px 40px;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                  <tr>
                    <td align="left" valign="middle">
                      <table role="presentation" cellspacing="0" cellpadding="0" border="0">
                        <tr>
                          <td width="38" height="38" align="center" valign="middle" bgcolor="#FF6B0A" style="width:38px;height:38px;background-color:#FF6B0A;border-radius:10px;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:21px;line-height:38px;font-weight:800;color:#FFFFFF;text-align:center;">D</td>
                          <td style="padding-left:12px;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:24px;line-height:28px;font-weight:800;letter-spacing:-0.04em;color:#171717;">${escapeHtml(appName)}</td>
                        </tr>
                      </table>
                    </td>
                    <td align="right" valign="middle">
                      <span style="display:inline-block;padding:7px 12px;border:1px solid #FFD7BC;border-radius:999px;background-color:#FFF0E3;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:10px;line-height:12px;font-weight:800;letter-spacing:0.12em;text-transform:uppercase;color:#A83A00;">Waitlist confirmed</span>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td class="mobile-px-x" style="padding:0 24px 24px 24px;">
                <table role="presentation" width="100%" class="hero-card" cellspacing="0" cellpadding="0" border="0" style="width:100%;border-collapse:separate;border-spacing:0;background-color:#171717;border-radius:22px;border-top:4px solid #FF6B0A;">
                  <tr>
                    <td class="hero-pad" style="padding:34px 32px 30px 32px;">
                      <p style="margin:0 0 14px 0;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:11px;line-height:16px;font-weight:800;letter-spacing:0.16em;text-transform:uppercase;color:#FFB27D;">${escapeHtml(appName)} — Launch invitation</p>
                      <h1 class="hero-headline" style="margin:0 0 10px 0;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:36px;line-height:40px;font-weight:800;letter-spacing:-0.03em;color:#FFFFFF;">Something exciting is taking shape.</h1>
                      <p class="hero-subheadline" style="margin:0 0 18px 0;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:24px;line-height:30px;font-weight:700;letter-spacing:-0.02em;color:#FF9A5C;">And you're invited to be part of it.</p>
                      <p style="margin:0;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:24px;color:#D8D3CE;">We're building a simpler way to handle local deliveries — and we're glad you're here for what comes next.</p>
                      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;border-collapse:collapse;">
                        <tr>
                          <td style="padding-top:22px;">
                            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;border-collapse:separate;border-spacing:0;background-color:#FFFBF5;border:1px solid #FFE1CC;border-radius:16px;">
                              <tr>
                                <td class="confirmation-panel" style="padding:20px 22px;">
                                  <p style="margin:0 0 7px 0;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:11px;line-height:15px;font-weight:800;letter-spacing:0.14em;text-transform:uppercase;color:#A83A00;">Registration confirmed</p>
                                  <p style="margin:0 0 6px 0;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:23px;color:#3F464E;">Hi ${escapeHtml(greetingName)},</p>
                                  <h2 style="margin:0 0 9px 0;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:21px;line-height:27px;font-weight:800;letter-spacing:-0.02em;color:#191919;">You're officially on the ${escapeHtml(appName)} waitlist.</h2>
                                  <p style="margin:0 0 10px 0;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:23px;color:#3F464E;">Thank you for joining the ${escapeHtml(appName)} waitlist. Your registration has been successfully received, and we're excited to have you with us.</p>
                                  <p style="margin:0;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:23px;color:#3F464E;">We'll keep you informed as we get closer to launch.</p>
                                </td>
                              </tr>
                            </table>
                          </td>
                        </tr>
                      </table>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td class="mobile-px" style="padding:0 40px 20px 40px;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;border-collapse:separate;border-spacing:0;background-color:#FFFFFF;border:1px solid #EAE7E3;border-radius:18px;">
                  <tr>
                    <td style="padding:24px 24px 20px 24px;">
                      <p style="margin:0 0 8px 0;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:11px;line-height:15px;font-weight:800;letter-spacing:0.14em;text-transform:uppercase;color:#A83A00;">Save the date</p>
                      <p class="launch-date" style="margin:0 0 4px 0;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:34px;line-height:40px;font-weight:800;letter-spacing:-0.03em;color:#171717;">${escapeHtml(policy.launchDate)}</p>
                      <p style="margin:0 0 15px 0;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:13px;line-height:20px;font-weight:600;color:#5B6470;">${escapeHtml(policy.launchDateTimeIst)}</p>
                      <p style="margin:0 0 16px 0;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:23px;color:#3F464E;">${escapeHtml(appName)} launches ${escapeHtml(policy.launchDate)}. We'll share further launch updates with you along the way.</p>
                      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;border-collapse:collapse;">
                        <tr>
                          <td style="padding:16px 0 0 0;border-top:1px solid #EAE7E3;">
                            <p style="margin:0 0 8px 0;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:11px;line-height:15px;font-weight:800;letter-spacing:0.12em;text-transform:uppercase;color:#5B6470;">${escapeHtml(policyCopy.label)}</p>
                            ${htmlPolicyParagraphs}
                            ${htmlPolicyDetails}
                            <p style="margin:10px 0 0 0;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:12px;line-height:18px;color:#626B78;">${escapeHtml(FEE_BASIS_NOTE)}</p>
                          </td>
                        </tr>
                      </table>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td class="mobile-px" style="padding:2px 40px 8px 40px;">
                <p style="margin:0 0 8px 0;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:11px;line-height:15px;font-weight:800;letter-spacing:0.14em;text-transform:uppercase;color:#A83A00;">What's ahead</p>
                <h2 style="margin:0 0 16px 0;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:23px;line-height:29px;font-weight:800;letter-spacing:-0.02em;color:#171717;">A simpler way to send anything locally.</h2>
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;border-collapse:collapse;">
${htmlBenefits}
                </table>
              </td>
            </tr>
            <tr>
              <td class="mobile-px" style="padding:8px 40px 0 40px;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;border-collapse:separate;border-spacing:0;background-color:#FFF0E3;border:1px solid #FFE0C7;border-radius:18px;">
                  <tr>
                    <td style="padding:22px 24px 22px 24px;">
                      <p style="margin:0 0 8px 0;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:23px;color:#3F464E;">We're building something special, and we're glad you're part of the journey.</p>
                      <p style="margin:0 0 14px 0;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:23px;font-weight:700;color:#171717;">See you at launch.</p>
                      <p style="margin:0;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:14px;line-height:20px;font-weight:700;color:#A83A00;">The ${escapeHtml(appName)} Team</p>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td class="mobile-px" style="padding:18px 40px 28px 40px;">
                <p style="margin:0 0 6px 0;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:12px;line-height:18px;color:#626B78;">You're receiving this email because you registered for the ${escapeHtml(appName)} waitlist.</p>
                <p style="margin:0;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:12px;line-height:18px;color:#626B78;">${escapeHtml(appName)} — Local deliveries, simplified.</p>
              </td>
            </tr>
          </table>
          <!--[if mso]>
          </td></tr></table>
          <![endif]-->
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject, preheader, text, html };
}

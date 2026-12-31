import {
  resolveWaitlistPromotionPeriodIst,
  WAITLIST_POLICY_COPY,
  WAITLIST_PROMOTION_OFFER_EXPLANATION,
} from "../../../modules/waitlist/waitlist.copy.js";

export type WaitlistCampaignEmailContent = {
  subject: string;
  text: string;
  html: string;
};

/**
 * Launch announcement email. Admin-provided campaign subject/body are treated
 * as plain text and HTML-escaped; fixed copy is limited to approved launch and
 * promotion facts (no extra discounts beyond the approved offer, benefits, or links).
 */
export function buildWaitlistCampaignEmail(input: {
  appName: string;
  campaignName: string;
  subject: string;
  body: string;
  promotionStartsAt?: Date | string | null;
  promotionEndsAt?: Date | string | null;
}): WaitlistCampaignEmailContent {
  const { appName, campaignName, promotionStartsAt, promotionEndsAt } = input;
  const subject = input.subject;
  const normalizedBody = input.body.replaceAll("\r\n", "\n").replaceAll("\r", "\n");

  const policy = WAITLIST_POLICY_COPY;
  const promotionPeriodIst = resolveWaitlistPromotionPeriodIst(
    promotionStartsAt,
    promotionEndsAt,
  );
  const text = [
    "Hello,",
    "",
    normalizedBody,
    "",
    `Application launch date: ${policy.launchDate}`,
    `Waitlist promotion: ${WAITLIST_PROMOTION_OFFER_EXPLANATION}`,
    `Promotion period: ${promotionPeriodIst}.`,
    `Regular fee: ${policy.regularFeeDescription} applies when the promotion does not apply.`,
    `Taxes: ${policy.gstDescription}.`,
    "",
    `Thank you,`,
    appName,
  ].join("\n");

  const escapedBodyHtml = escapeHtml(normalizedBody).replaceAll("\n", "<br />");
  const html = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(subject)}</title>
  </head>
  <body style="margin:0;padding:0;background:#f4f6f8;font-family:Arial,Helvetica,sans-serif;color:#111827;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4f6f8;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#ffffff;border-radius:8px;padding:32px;">
            <tr>
              <td>
                <p style="margin:0 0 8px;font-size:14px;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;color:#ea580c;">${escapeHtml(appName)}</p>
                <p style="margin:0 0 16px;font-size:12px;line-height:1.4;color:#6b7280;">${escapeHtml(campaignName)}</p>
                <h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;">${escapeHtml(subject)}</h1>
                <p style="margin:0 0 16px;font-size:15px;line-height:1.5;">Hello,</p>
                <p style="margin:0 0 20px;font-size:15px;line-height:1.6;">${escapedBodyHtml}</p>
                <div style="margin:0 0 20px;padding:16px;border-radius:6px;background:#fff7ed;">
                  <p style="margin:0 0 8px;font-size:15px;line-height:1.5;"><strong>Application launch date:</strong> ${policy.launchDate}</p>
                  <p style="margin:0 0 8px;font-size:15px;line-height:1.5;"><strong>Waitlist promotion:</strong> ${escapeHtml(WAITLIST_PROMOTION_OFFER_EXPLANATION)}</p>
                  <p style="margin:0 0 8px;font-size:15px;line-height:1.5;"><strong>Promotion period:</strong> ${escapeHtml(promotionPeriodIst)}.</p>
                  <p style="margin:0 0 8px;font-size:15px;line-height:1.5;"><strong>Regular fee:</strong> ${policy.regularFeeDescription} applies when the promotion does not apply.</p>
                  <p style="margin:0;font-size:15px;line-height:1.5;"><strong>Taxes:</strong> ${policy.gstDescription}.</p>
                </div>
                <p style="margin:0;font-size:13px;line-height:1.5;color:#6b7280;">Thank you,<br />${escapeHtml(appName)}</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject, text, html };
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

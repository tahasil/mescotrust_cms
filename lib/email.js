/**
 * Email service.
 *
 * Configure via env:
 *   EMAIL_FROM      – default "From" address
 *   EMAIL_TO        – admin recipient for inbox-style notifications
 *   ADMIN_EMAIL     – fallback for EMAIL_TO
 *
 * Delivery provider (see lib/mailTransport.js for resolution order):
 *   SMTP_*          – used when SMTP_HOST and SMTP_USER are set (nodemailer)
 *   RESEND_API_KEY  – used as fallback when SMTP is not configured
 *
 * If neither provider is configured, sends are skipped and logged so dev
 * environments don't error out.
 */

import {
  renderDonationReceiptHtml,
  renderDonationReceiptSubject,
  renderDonationReceiptText,
} from "@/lib/emailTemplates/donationReceipt";
import {
  getDonorCodeCopy,
  renderDonorHistoryOtpHtml,
  renderDonorHistoryOtpText,
} from "@/lib/emailTemplates/donorHistoryOtp";
import { renderEventRsvpEmail } from "@/lib/emailTemplates/eventRsvp";
import { renderAlumniEmail } from "@/lib/emailTemplates/alumni";
import { renderEventRegistrationEmail, renderOfficeMessage, renderVisitorReply } from "@/lib/emailTemplates/formMessages";
import { isVolunteerSubmission } from "@/lib/contacts/submissionType";
import {
  getActiveMailProvider,
  getDefaultAdminEmail,
  getDefaultFromAddress,
  isEmailConfigured as isTransportConfigured,
  sendMail,
} from "@/lib/mailTransport";

/** Default "From" address (SMTP_FROM, else EMAIL_FROM). */
function defaultFrom() {
  return getDefaultFromAddress();
}

/** Default admin/inbox recipient (ADMIN_NOTIFICATION_EMAIL, else EMAIL_TO). */
function defaultAdminEmail() {
  return getDefaultAdminEmail();
}

/**
 * True when real mail delivery is configured. Callers that must guarantee a
 * donor actually received mail can surface this instead of assuming success.
 */
export function isEmailConfigured() {
  return isTransportConfigured();
}

/** "SMTP" | "Resend" | null — for logs and diagnostics. */
export function getMailProvider() {
  return getActiveMailProvider();
}

/**
 * Thin wrapper so every call site in this file shares one delivery path and
 * the same "skip loudly instead of failing silently" behaviour.
 */
async function deliver({ from, to, subject, html, text, replyTo, attachments }) {
  const result = await sendMail({ from, to, subject, html, text, replyTo, attachments });
  if (result.error) {
    console.error(`[Email] Send failed via ${result.provider}:`, result.error);
  }
  return result;
}

function formatInr(amount) {
  const n = Number(amount);
  if (!Number.isFinite(n)) return "—";
  try {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 0,
    }).format(n);
  } catch {
    return `₹${n.toLocaleString("en-IN")}`;
  }
}

function formatDate(d) {
  try {
    return new Date(d).toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Asia/Kolkata",
    });
  } catch {
    return String(d);
  }
}

const messageKind = (submission) =>
  submission.source === "footer-feedback" ? "feedback" : isVolunteerSubmission(submission) ? "volunteer" : "contact";

/** To the office. Reply goes to the person who wrote. */
export async function sendContactNotification(submission) {
  const payload = submission.payload || submission;
  const { subject, html, text } = renderOfficeMessage({ kind: messageKind(submission), payload, page: submission.page });
  await deliver({
    from: defaultFrom() || "noreply@example.com",
    to: defaultAdminEmail() || "admin@example.com",
    subject,
    html,
    text,
    replyTo: payload.email || undefined,
  });
}

export async function sendContactAutoReply(submission) {
  const payload = submission.payload || submission;
  if (!payload.email) return;
  const { subject, html, text } = renderVisitorReply({ kind: messageKind(submission), name: payload.name });
  await deliver({ from: defaultFrom() || "noreply@example.com", to: payload.email, subject, html, text });
}

/**
 * Event registration acknowledgement — sent to the visitor and (best-effort)
 * to the admin inbox after a successful submission via /api/public/event-registrations.
 *
 * Best-effort: errors are logged but never thrown to the caller (we don't want
 * a failed email to break the form submission UX).
 *
 * @param {object} registration - EventRegistration document (after save)
 * @param {object} [orgInfo] - Optional org details from ThemeConfig
 */
export async function sendEventRegistrationAck(registration, orgInfo = {}) {
  try {
    const applicantEmail = registration?.payload?.email;
    if (!applicantEmail) {
      console.log("[EventRegAck] No applicant email; skipping");
      return { skipped: true };
    }

    const orgName = orgInfo.siteTitle || "MESCO Trust";
    const orgEmail = orgInfo.footerEmail || defaultFrom() || "";
    const from = defaultFrom() || `noreply@${(orgEmail.split("@")[1] || "example.com")}`;
    const adminTo = defaultAdminEmail();
    const details = {
      payload: registration.payload,
      eventTitle: registration.eventTitle,
      eventDate: registration.eventDate,
      submitted: formatDate(registration.createdAt || new Date()),
      orgName,
      orgEmail,
      orgPhone: orgInfo.footerPhone || "",
    };

    await deliver({ from, to: applicantEmail, replyTo: orgEmail || undefined, ...renderEventRegistrationEmail(details) });

    // Best-effort admin notification
    if (adminTo) {
      try {
        await deliver({ from, to: adminTo, replyTo: applicantEmail, ...renderEventRegistrationEmail({ ...details, forOffice: true }) });
      } catch (e) {
        console.error("[EventRegAck] Admin copy failed:", e?.message || e);
      }
    }

    return { sent: true };
  } catch (err) {
    console.error("[EventRegAck] Failed:", err?.message || err);
    return { error: err?.message || String(err) };
  }
}

/**
 * Event RSVP email to the person replying. No admin copy: replies arrive in
 * bulk, and the admin panel shows them with live totals.
 */
export async function sendEventRsvpEmail(details, orgInfo = {}) {
  try {
    if (!details?.to) return { skipped: true };
    const orgName = orgInfo.siteTitle || "MESCO Trust";
    const orgEmail = orgInfo.footerEmail || defaultFrom() || "";
    const from = defaultFrom() || `noreply@${(orgEmail.split("@")[1] || "example.com")}`;
    const { subject, html, text } = renderEventRsvpEmail({ ...details, orgName });
    await deliver({ from, to: details.to, subject, html, text, replyTo: orgEmail || undefined });
    return { sent: true };
  } catch (err) {
    console.error("[EventRsvpEmail] Failed:", err?.message || err);
    return { error: err?.message || String(err) };
  }
}

/**
 * Donation receipt email — sent to the donor only after a payment succeeds.
 *
 * Best-effort by design: errors are logged but never rethrown, so a mail
 * failure can never change the payment outcome shown to the donor.
 *
 * @param {object} donation - Donation document (after status="success" save)
 * @param {object} [orgInfo] - Optional org details from ThemeConfig
 * @param {object} [options]
 * @param {boolean} [options.adminCopy=true] - Also send the "[Donation Received]"
 *   copy to the admin inbox. Turned off when a donor re-sends an old receipt
 *   from the donation history page, so it doesn't look like a new donation.
 */
// Content-ID of the inline logo in the receipt email (the HTML shows it with src="cid:...").
const RECEIPT_LOGO_CID = "mesco-logo@mescotrust";

export async function sendDonationReceipt(donation, orgInfo = {}, { adminCopy = true } = {}) {
  try {
    if (!donation?.donor?.email) {
      console.log("[DonationReceipt] No donor email; skipping");
      return { skipped: true };
    }

    const orgName = orgInfo.siteTitle || "MESCO Trust";
    const orgEmail = orgInfo.footerEmail || defaultFrom() || "";

    const from = defaultFrom() || `noreply@${(orgEmail.split("@")[1] || "example.com")}`;
    const to = donation.donor.email;
    const adminTo = defaultAdminEmail();

    const amountStr = formatInr(donation.amount);

    const templateParams = {
      donorName: donation.donor.name,
      transactionId: donation.payment?.transactionId || donation.orderId,
      paymentMode: donation.payment?.paymentMode,
      amount: donation.amount,
      currency: donation.currency || "INR",
      transactionDate: donation.completedAt || donation.updatedAt || donation.createdAt,
      purpose: donation.purpose,
      donationCategory: donation.donationCategory || "",
      note: donation.note,
      orgName,
      orderId: donation.orderId,
      receiptNumber: donation.receiptNumber || "",
      // Admin wording from Admin > System > Receipts (BRD-22); the
      // template falls back to the built-in text for anything left empty.
      emailSettings: orgInfo.receiptEmail || {},
      // MESCO's logo, attached inline below; without it the header is text.
      logoCid: orgInfo.logo ? RECEIPT_LOGO_CID : "",
    };
    const attachments = orgInfo.logo
      ? [{ filename: "mesco-logo.jpg", content: orgInfo.logo, contentType: "image/jpeg", cid: RECEIPT_LOGO_CID }]
      : [];

    const html = renderDonationReceiptHtml(templateParams);
    const text = renderDonationReceiptText(templateParams);
    const dateStr = formatDate(donation.completedAt || donation.createdAt || new Date());

    const donorResult = await deliver({
      from,
      to,
      subject: renderDonationReceiptSubject(templateParams, templateParams.emailSettings),
      html,
      text,
      replyTo: orgEmail || undefined,
      attachments,
    });

    // Best-effort admin copy
    if (adminCopy && adminTo) {
      await deliver({
        from,
        to: adminTo,
        subject: `[Donation Received] ${amountStr} from ${donation.donor.name}`,
        html,
        text,
        attachments,
      });
    }

    // `delivered` is false when the provider rejected the mail (`error` says
    // why) or when no provider is set up (`noProvider`), so callers can record
    // the real reason.
    return {
      sent: true,
      delivered: donorResult?.delivered === true,
      error: donorResult?.error || "",
      noProvider: !donorResult?.error && donorResult?.skipped === true,
    };
  } catch (err) {
    // Never throw — donation success path must not be blocked by email failures.
    console.error("[DonationReceipt] Failed:", err?.message || err);
    return { error: err?.message || String(err) };
  }
}

/**
 * One-time code for the public donation history page (UAT DON-05) or the
 * Donate form's existing donor check, by `purpose` (lib/donations/emailCodes.js).
 * Goes to the donor only; no admin copy.
 *
 * @returns {Promise<{delivered: boolean, error?: string}>}
 */
export async function sendDonorHistoryOtp({ to, code, orgName, validMinutes = 10, purpose }) {
  try {
    const name = orgName || "MESCO Trust";
    const result = await deliver({
      from: defaultFrom(),
      to,
      subject: `${code} is your ${name} ${getDonorCodeCopy(purpose).title}`,
      html: renderDonorHistoryOtpHtml({ code, orgName: name, validMinutes, purpose }),
      text: renderDonorHistoryOtpText({ code, orgName: name, validMinutes, purpose }),
    });
    return { delivered: result?.delivered === true, error: result?.error };
  } catch (err) {
    console.error("[DonorHistoryOtp] Failed:", err?.message || err);
    return { delivered: false, error: err?.message || String(err) };
  }
}

/**
 * Alumni portal emails (UAT3 T3-14). `kind` is one of the kinds in
 * lib/emailTemplates/alumni.js. Admin notices go to the alumni contact from
 * the Alumni settings, else the default admin address.
 *
 * @returns {Promise<{delivered: boolean, skipped?: boolean, error?: string}>}
 */
export async function sendAlumniEmail({ to, replyTo, ...details }) {
  try {
    const recipient = to === "admin" ? defaultAdminEmail() : to;
    if (!recipient) return { delivered: false, skipped: true };
    const { subject, html, text } = renderAlumniEmail(details);
    const result = await deliver({ from: defaultFrom(), to: recipient, subject, html, text, replyTo });
    return { delivered: result?.delivered === true, error: result?.error };
  } catch (err) {
    console.error("[AlumniEmail] Failed:", err?.message || err);
    return { delivered: false, error: err?.message || String(err) };
  }
}

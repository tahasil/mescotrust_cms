/**
 * Mail transport selection.
 *
 * Two providers are supported, resolved once per send from environment:
 *
 *   1. SMTP (nodemailer) — used when SMTP_HOST and SMTP_USER are set.
 *      This is what cPanel / Hostinger / Gmail / Office365 accounts give you.
 *   2. Resend (HTTP API) — used when SMTP is absent but RESEND_API_KEY is set.
 *      Kept as the fallback so existing Resend deployments keep working
 *      without any config change.
 *
 * If neither is configured the caller gets `{ sent: false, skipped: true }`
 * and nothing is thrown — a mail failure must never break a donation.
 */

const RESEND_ENDPOINT = "https://api.resend.com/emails";

function envValue(key) {
  return String(process.env[key] || "").trim();
}

/** SMTP is considered configured when a host and a user are both present. */
export function isSmtpConfigured() {
  return Boolean(envValue("SMTP_HOST") && envValue("SMTP_USER"));
}

export function isResendConfigured() {
  return Boolean(envValue("RESEND_API_KEY"));
}

/** True when either provider can deliver mail. */
export function isEmailConfigured() {
  return isSmtpConfigured() || isResendConfigured();
}

/** "SMTP" | "Resend" | null — useful for logs and diagnostics. */
export function getActiveMailProvider() {
  if (isSmtpConfigured()) return "SMTP";
  if (isResendConfigured()) return "Resend";
  return null;
}

/**
 * Resolves the single "From" address used for every outgoing message.
 *
 * `SMTP_FROM` wins when present, because it sits next to the SMTP credentials
 * it must belong to: a provider only accepts a sender it can verify, and that
 * pairing is the one thing an operator changing the credentials must not get
 * wrong. `EMAIL_FROM` remains supported as a fallback so existing deployments
 * that never set `SMTP_FROM` keep working untouched.
 *
 * Returns an empty string when neither is configured; callers decide whether
 * that is fatal.
 */
export function getDefaultFromAddress() {
  return envValue("SMTP_FROM") || envValue("EMAIL_FROM");
}

/**
 * Resolves the admin/inbox recipient for notification copies.
 * `ADMIN_NOTIFICATION_EMAIL` wins for the same reason as above.
 */
export function getDefaultAdminEmail() {
  return (
    envValue("ADMIN_NOTIFICATION_EMAIL") ||
    envValue("EMAIL_TO") ||
    envValue("ADMIN_EMAIL")
  );
}

/**
 * nodemailer is loaded lazily so the Resend-only path never pays the require
 * cost, and so the dependency is optional in environments that only use one.
 */
async function sendViaSmtp({ from, to, subject, html, text, replyTo, attachments = [] }) {
  const nodemailer = (await import("nodemailer")).default;

  const port = Number(envValue("SMTP_PORT")) || 587;
  const useSecure = envValue("SMTP_SECURE")
    ? /^(1|true|yes|on)$/i.test(envValue("SMTP_SECURE"))
    : port === 465;

  const transport = nodemailer.createTransport({
    host: envValue("SMTP_HOST"),
    port,
    secure: useSecure,
    // cPanel/hosting providers commonly present a self-signed certificate.
    // Set SMTP_ALLOW_SELF_SIGNED=true to accept it (dev/staging only).
    ignoreTLS: false,
    tls: {
      rejectUnauthorized: !/^(1|true|yes|on)$/i.test(envValue("SMTP_ALLOW_SELF_SIGNED")),
    },
    auth: {
      user: envValue("SMTP_USER"),
      pass: envValue("SMTP_PASS"),
    },
  });

  const info = await transport.sendMail({
    from,
    to: Array.isArray(to) ? to.join(", ") : to,
    subject,
    html,
    text,
    ...(replyTo ? { replyTo } : {}),
    ...(attachments.length
      ? {
        attachments: attachments.map((file) => ({
          filename: file.filename,
          content: file.content,
          contentType: file.contentType,
          ...(file.cid ? { cid: file.cid } : {}),
        })),
      }
      : {}),
  });

  return { provider: "SMTP", messageId: info?.messageId || "" };
}

async function sendViaResend({ from, to, subject, html, text, replyTo, attachments = [] }) {
  const response = await fetch(RESEND_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${envValue("RESEND_API_KEY")}`,
    },
    body: JSON.stringify({
      from,
      to: Array.isArray(to) ? to : [to],
      subject,
      html,
      text,
      ...(replyTo ? { reply_to: replyTo } : {}),
      ...(attachments.length
        ? {
          attachments: attachments.map((file) => ({
            filename: file.filename,
            content: Buffer.from(file.content).toString("base64"),
            content_type: file.contentType,
            ...(file.cid ? { content_id: file.cid } : {}),
          })),
        }
        : {}),
    }),
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.message || `Resend failed (${response.status})`);
  }

  const result = await response.json().catch(() => ({}));
  return { provider: "Resend", messageId: result?.id || "" };
}

/**
 * Sends one email through whichever provider is configured.
 *
 * @returns {Promise<{sent: boolean, delivered: boolean, skipped?: boolean, provider?: string, messageId?: string, error?: string}>}
 */
export async function sendMail({ from, to, subject, html, text, replyTo, attachments = [] }) {
  if (!to) return { sent: false, delivered: false, skipped: true };

  if (!isEmailConfigured()) {
    console.warn("[Email] No SMTP_HOST/SMTP_USER and no RESEND_API_KEY — email NOT sent:", {
      to,
      subject,
    });
    return { sent: false, delivered: false, skipped: true };
  }

  try {
    let result;
    if (isSmtpConfigured()) {
      result = await sendViaSmtp({ from, to, subject, html, text, replyTo, attachments });
    } else {
      try {
        result = await sendViaResend({ from, to, subject, html, text, replyTo, attachments });
      } catch (err) {
        // An attachment (the receipt logo) must never cost the donor their
        // email: if Resend refuses the message with attachments, send it
        // without them. An inline image's cid: link then shows its alt text.
        if (!attachments.length) throw err;
        console.warn("[Email] Resend refused the attachments, sending without them:", err?.message || err);
        result = await sendViaResend({ from, to, subject, html, text, replyTo });
      }
    }

    return { sent: true, delivered: true, ...result };
  } catch (err) {
    // Thrown for the caller to log; never bubbles into the donation flow.
    return {
      sent: false,
      delivered: false,
      error: err?.message || String(err),
      provider: isSmtpConfigured() ? "SMTP" : "Resend",
    };
  }
}
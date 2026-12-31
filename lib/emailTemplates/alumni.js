/**
 * Alumni portal emails (UAT3 T3-14).
 *
 * Same table-based, inline-styled layout and navy header as the donation
 * receipt and RSVP emails, so every MESCO email looks like one family. The
 * relative import keeps this usable from the plain-node contract tests.
 *
 *   code            sign-in code
 *   admin_member    to MESCO: someone asked to join
 *   admin_post      to MESCO: a post is waiting for approval
 *   member_approved / member_rejected
 *   post_published  / post_rejected
 */

import { DONATION_RECEIPT_BRAND } from "./donationReceipt.js";

const BODY_TEXT = "#444444";
const MUTED_TEXT = "#8A8A8A";
const BORDER = "#EEEEEE";

function esc(value) {
  if (value == null) return "";
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const oneLine = (value) => String(value ?? "").replace(/[\r\n]+/g, " ").trim();

function detailRows(rows) {
  return rows
    .map(([label, value], index) => {
      const divider = index === rows.length - 1 ? "" : `border-bottom:1px solid ${BORDER};`;
      return (
        "<tr>" +
        `<td align="left" valign="top" style="padding:10px 16px;${divider}color:#666666;font-size:14px;width:38%;">${esc(label)}</td>` +
        `<td align="left" valign="top" style="padding:10px 16px;${divider}color:#222222;font-size:14px;font-weight:600;">${esc(value)}</td>` +
        "</tr>"
      );
    })
    .join("");
}

function button(href, label) {
  const red = DONATION_RECEIPT_BRAND.red;
  return (
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="display:inline-table;margin:0 6px 8px;">' +
    `<tr><td align="center" bgcolor="${red}" style="background:${red};border-radius:8px;">` +
    `<a href="${esc(href)}" style="display:inline-block;padding:12px 22px;font-size:14px;font-weight:700;line-height:1.2;color:#FFFFFF;text-decoration:none;">${esc(label)}</a>` +
    "</td></tr></table>"
  );
}

function layout({ orgName, title, subtitle, paragraphs = [], code = "", details = [], quote = "", action = null, note = "" }) {
  const { navy, red } = DONATION_RECEIPT_BRAND;
  const rows = details.filter(([, value]) => value !== undefined && value !== null && String(value).trim());
  return [
    "<!doctype html>",
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8" />',
    '<meta name="viewport" content="width=device-width,initial-scale=1" />',
    '<meta name="color-scheme" content="light" />',
    `<title>${esc(title)} - ${esc(orgName)}</title>`,
    "</head>",
    `<body style="margin:0;padding:0;background:#F4F4F5;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:${BODY_TEXT};">`,
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background:#F4F4F5;padding:24px 12px;">',
    '<tr><td align="center">',
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:560px;background:#FFFFFF;border-radius:14px;overflow:hidden;border:1px solid ${BORDER};">`,
    `<tr><td align="center" bgcolor="${navy}" style="background:${navy};padding:28px 24px 24px;">`,
    `<div style="font-size:22px;line-height:1.2;font-weight:700;letter-spacing:1px;color:#FFFFFF;margin:0 0 14px;">${esc(orgName)}</div>`,
    `<h1 style="margin:0;font-size:20px;line-height:1.35;font-weight:700;color:#FFFFFF;">${esc(title)}</h1>`,
    subtitle
      ? `<p style="margin:8px 0 0;font-size:14px;line-height:1.6;color:rgba(255,255,255,0.94);">${esc(subtitle)}</p>`
      : "",
    "</td></tr>",
    ...paragraphs.map(
      (text) =>
        `<tr><td style="padding:20px 32px 0;font-size:15px;line-height:1.7;color:${BODY_TEXT};">${esc(text)}</td></tr>`,
    ),
    code
      ? '<tr><td align="center" style="padding:20px 32px 0;">' +
        `<div style="display:inline-block;font-size:32px;line-height:1.2;font-weight:700;letter-spacing:8px;color:${red};padding:12px 20px;border:1px dashed ${BORDER};border-radius:10px;">${esc(code)}</div>` +
        "</td></tr>"
      : "",
    quote
      ? `<tr><td style="padding:20px 32px 0;"><div style="border-left:3px solid ${red};padding:8px 14px;font-size:14px;line-height:1.7;color:#333333;background:#FAFAFA;white-space:pre-line;">${esc(quote)}</div></td></tr>`
      : "",
    rows.length
      ? '<tr><td style="padding:20px 32px 0;">' +
        `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border:1px solid ${BORDER};border-radius:10px;border-collapse:separate;">${detailRows(rows)}</table>` +
        "</td></tr>"
      : "",
    action?.href
      ? `<tr><td align="center" style="padding:24px 24px 0;">${button(action.href, action.label)}</td></tr>`
      : "",
    `<tr><td style="padding:20px 32px 28px;font-size:13px;line-height:1.7;color:${MUTED_TEXT};">${esc(note)}</td></tr>`,
    "</table>",
    "</td></tr>",
    "</table>",
    "</body></html>",
  ].join("");
}

function textVersion({ orgName, title, paragraphs = [], code = "", details = [], quote = "", action = null, note = "" }) {
  return [
    `${orgName}: ${title}`,
    "",
    ...paragraphs.flatMap((text) => [text, ""]),
    ...(code ? [`Code: ${code}`, ""] : []),
    ...(quote ? [quote, ""] : []),
    ...details
      .filter(([, value]) => value !== undefined && value !== null && String(value).trim())
      .map(([label, value]) => `${label}: ${value}`),
    ...(details.length ? [""] : []),
    ...(action?.href ? [`${action.label}: ${action.href}`, ""] : []),
    note,
  ]
    .join("\n")
    .trim();
}

/** Subject, HTML and text in the layout every MESCO email shares. Also used by formMessages.js. */
export function renderEmail(subject, parts) {
  return { subject: oneLine(subject), html: layout(parts), text: textVersion(parts) };
}

/**
 * @param {object} input
 * @param {string} input.kind  one of the kinds listed at the top of the file
 */
export function renderAlumniEmail(input = {}) {
  const orgName = oneLine(input.orgName) || "MESCO Trust";
  const name = oneLine(input.name);
  const greeting = name ? `Dear ${name},` : "Hello,";

  switch (input.kind) {
    case "code":
      return renderEmail(`${input.code} is your ${orgName} alumni sign-in code`, {
        orgName,
        title: "Your alumni sign-in code",
        paragraphs: [
          `Use this code to sign in to the ${orgName} alumni network. It works once and expires in ${input.validMinutes || 10} minutes.`,
        ],
        code: String(input.code || ""),
        note: "If you didn't ask for this, you can ignore this email. Nobody can sign in as you without this code.",
      });

    case "admin_member":
      return renderEmail(`New alumni member waiting for approval: ${name || "someone"}`, {
        orgName,
        title: "A new alumni member is waiting for approval",
        paragraphs: ["Someone has asked to join the alumni network. Check their details and approve or decline them."],
        details: input.details || [],
        action: input.adminUrl ? { href: input.adminUrl, label: "Review in the admin panel" } : null,
        note: "You get this email because you are the alumni contact on the website.",
      });

    case "admin_post":
      return renderEmail(`Alumni post waiting for approval: ${oneLine(input.title)}`, {
        orgName,
        title: "An alumni post is waiting for approval",
        paragraphs: [`${name || "A member"} has written a post for the alumni board.`],
        details: input.details || [],
        action: input.adminUrl ? { href: input.adminUrl, label: "Review in the admin panel" } : null,
        note: "You get this email because you are the alumni contact on the website.",
      });

    case "member_approved":
      return renderEmail(`Welcome to the ${orgName} alumni network`, {
        orgName,
        title: "You're in",
        subtitle: "Your alumni profile has been approved.",
        paragraphs: [
          greeting,
          "Your profile is now part of the alumni network. You can find other alumni, read and share posts, and post jobs and meetups.",
        ],
        action: input.portalUrl ? { href: input.portalUrl, label: "Visit the alumni network" } : null,
        note: "You can change your details or hide your profile at any time from your alumni account.",
      });

    case "member_rejected":
      return renderEmail(`About your ${orgName} alumni profile`, {
        orgName,
        title: "We couldn't approve your profile yet",
        paragraphs: [
          greeting,
          "Thank you for joining. We weren't able to approve your alumni profile as it is.",
          ...(input.reason ? [] : ["You can update your details and send them again."]),
        ],
        quote: input.reason ? `Reason: ${input.reason}` : "",
        action: input.accountUrl ? { href: input.accountUrl, label: "Update my profile" } : null,
        note: "If you think this is a mistake, reply to this email.",
      });

    case "post_published":
      return renderEmail(`Your alumni post is live: ${oneLine(input.title)}`, {
        orgName,
        title: "Your post is live",
        paragraphs: [greeting, `"${oneLine(input.title)}" is now on the alumni board.`],
        action: input.postUrl ? { href: input.postUrl, label: "View your post" } : null,
        note: "Thank you for sharing with the alumni network.",
      });

    case "post_rejected":
      return renderEmail(`About your alumni post: ${oneLine(input.title)}`, {
        orgName,
        title: "We couldn't publish your post",
        paragraphs: [greeting, `We weren't able to publish "${oneLine(input.title)}" on the alumni board.`],
        quote: input.reason ? `Reason: ${input.reason}` : "",
        action: input.accountUrl ? { href: input.accountUrl, label: "Go to my alumni account" } : null,
        note: "If you think this is a mistake, reply to this email.",
      });

    default:
      throw new Error(`renderAlumniEmail: unknown kind "${input.kind}"`);
  }
}

import crypto from "crypto";
import { signToken, verifySignedToken } from "./signedToken.js";

/**
 * Short-lived proof that this browser just paid for an order, so the donor can
 * download the receipt straight after payment without signing in.
 *
 * Set by the payment callback as an httpOnly cookie scoped to the download
 * route only (never in the URL, which Google Analytics would record). Own key
 * context, so donor-lookup or donor-history tokens can't be replayed here.
 * Builtin imports only, so the contract tests can require it.
 */

export const RECEIPT_COOKIE = "mesco_receipt";
export const RECEIPT_COOKIE_PATH = "/api/public/donation-receipt";
export const RECEIPT_TTL_MS = 30 * 60 * 1000;
const KEY_CONTEXT = "mesco:donation-receipt:v1";

export function getReceiptKey(env = process.env) {
  const secret = String(env?.NEXTAUTH_SECRET || "").trim();
  if (!secret) return "";
  return crypto.createHmac("sha256", secret).update(KEY_CONTEXT).digest("hex");
}

export function issueReceiptToken(orderId, key, now = Date.now()) {
  return signToken({ purpose: "donation-receipt", orderId: String(orderId), exp: now + RECEIPT_TTL_MS }, key);
}

/** The order ID the token was issued for, or "" when invalid or expired. */
export function readReceiptToken(token, key, now = Date.now()) {
  const payload = verifySignedToken(token, key);
  if (!payload || payload.purpose !== "donation-receipt") return "";
  if (!Number.isFinite(payload.exp) || payload.exp < now) return "";
  return typeof payload.orderId === "string" ? payload.orderId : "";
}

/** Set-Cookie header value for the redirect after a successful payment. */
export function buildReceiptCookie(token, { secure = false } = {}) {
  return [
    `${RECEIPT_COOKIE}=${token}`,
    `Path=${RECEIPT_COOKIE_PATH}`,
    `Max-Age=${Math.floor(RECEIPT_TTL_MS / 1000)}`,
    "HttpOnly",
    "SameSite=Lax",
    secure ? "Secure" : "",
  ]
    .filter(Boolean)
    .join("; ");
}

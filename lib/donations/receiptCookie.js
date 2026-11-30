import { getSiteUrl } from "@/lib/paymentGateway";
import { buildReceiptCookie, getReceiptKey, issueReceiptToken } from "./receiptToken";

/**
 * Set-Cookie value letting this browser download the receipt for `orderId`
 * for the next 30 minutes, or "" when it can't be issued (no secret).
 */
export function receiptCookieFor(orderId) {
  const key = getReceiptKey();
  if (!key || !orderId) return "";
  const secure = String(getSiteUrl() || "").startsWith("https://");
  return buildReceiptCookie(issueReceiptToken(orderId, key), { secure });
}

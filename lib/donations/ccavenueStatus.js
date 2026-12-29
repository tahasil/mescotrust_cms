/**
 * Asks CCAvenue what happened to an order, for donations still pending
 * because the browser never came back to /api/payment/callback (closed tab,
 * wrong redirect address, network drop).
 *
 * Uses CCAvenue's Order Status API (`orderStatusTracker`, version 1.2): the
 * order number goes out encrypted with the working key, the answer comes back
 * encrypted the same way. Decrypting it is what proves it came from CCAvenue.
 *
 * The pieces that build, read and judge the answer are pure so they can be
 * tested offline; only `fetchOrderStatus` talks to the network. CommonJS so
 * scripts can `require` it.
 */

const { encrypt, decrypt } = require("../ccavenue");

const LIVE_STATUS_URL = "https://api.ccavenue.com/apis/servlet/DoWebTrans";
const TEST_STATUS_URL = "https://apitest.ccavenue.com/apis/servlet/DoWebTrans";

function text(value) {
  return String(value ?? "").trim();
}

/** True when the donation went (or was meant to go) through CCAvenue. */
function isCcavenueDonation(donation) {
  // Donations saved before the gateway was recorded default to CCAvenue in the model.
  return text(donation?.payment?.gateway || "CCAvenue").toLowerCase() === "ccavenue";
}

/**
 * The status API address. CCAVENUE_STATUS_API_URL wins when set; otherwise the
 * test API goes with the test payment page and the live API with the live one.
 * Only https addresses on ccavenue.com are accepted, since the request carries
 * the access code.
 */
function statusApiUrl(env = process.env) {
  const explicit = text(env.CCAVENUE_STATUS_API_URL);
  if (explicit) {
    let parsed;
    try {
      parsed = new URL(explicit);
    } catch {
      throw new Error("CCAVENUE_STATUS_API_URL isn't a valid address");
    }
    const host = parsed.hostname.toLowerCase();
    if (parsed.protocol !== "https:" || !(host === "ccavenue.com" || host.endsWith(".ccavenue.com"))) {
      throw new Error("CCAVENUE_STATUS_API_URL must be an https address on ccavenue.com");
    }
    return parsed.toString();
  }
  try {
    const gatewayHost = new URL(text(env.CCAVENUE_GATEWAY_URL)).hostname.toLowerCase();
    if (gatewayHost.startsWith("test.") || gatewayHost.startsWith("apitest.")) return TEST_STATUS_URL;
  } catch {
    // No or unreadable gateway URL: assume live, which is what MESCO uses.
  }
  return LIVE_STATUS_URL;
}

/** Form body for the status request. */
function buildStatusRequest(orderId, { accessCode, workingKey }) {
  return new URLSearchParams({
    enc_request: encrypt(JSON.stringify({ order_no: text(orderId) }), workingKey),
    access_code: text(accessCode),
    command: "orderStatusTracker",
    request_type: "JSON",
    response_type: "JSON",
    version: "1.2",
  });
}

/**
 * Reads CCAvenue's reply ("status=0&enc_response=<hex>").
 *
 * @returns {{ ok: false, error: string }
 *   | { ok: true, found: false, error: string }
 *   | { ok: true, found: true, result: object }}
 */
function parseStatusResponse(body, workingKey) {
  const params = new URLSearchParams(text(body));
  const status = text(params.get("status"));
  const encResponse = text(params.get("enc_response")).replace(/\s+/g, "");
  if (status !== "0") {
    // On a refused request enc_response holds a plain error, e.g. "Access_code: Invalid Parameter".
    const reason = text(params.get("enc_response")) || text(params.get("enc_error_code"));
    const hint = /access_code/i.test(reason)
      ? " CCAvenue didn't accept the access code from this server: register this server's IP under API settings in the CCAvenue dashboard and put the access code and working key CCAvenue issues for it in CCAVENUE_API_ACCESS_CODE and CCAVENUE_API_WORKING_KEY."
      : "";
    return {
      ok: false,
      error: `${reason ? `CCAvenue refused the request: ${reason}` : "CCAvenue refused the request"}.${hint}`,
    };
  }
  let parsed;
  try {
    parsed = JSON.parse(decrypt(encResponse, workingKey));
  } catch {
    return { ok: false, error: "CCAvenue's answer couldn't be read with this working key" };
  }
  const result = parsed && typeof parsed.Order_Status_Result === "object" ? parsed.Order_Status_Result : parsed;
  if (!result || typeof result !== "object") {
    return { ok: false, error: "CCAvenue's answer was empty" };
  }
  if (text(result.status) === "1" || text(result.error_code)) {
    return {
      ok: true,
      found: false,
      error: text(result.error_desc) || "CCAvenue has no record of this order",
    };
  }
  return { ok: true, found: true, result };
}

/**
 * CCAvenue's order status in our terms. `null` means "don't change the
 * donation": still in progress, refunded, or a status we don't know.
 */
function mapTrackerStatus(orderStatus) {
  const normalized = text(orderStatus).toLowerCase().replace(/[\s_]+/g, "-");
  if (["successful", "success", "shipped"].includes(normalized)) return "success";
  if (["aborted", "cancelled", "canceled", "auto-cancelled"].includes(normalized)) return "cancelled";
  if (["unsuccessful", "failure", "failed", "timeout", "invalid", "fraud", "auto-reversed"].includes(normalized)) {
    return "failed";
  }
  return null;
}

const OPTION_TYPE_LABELS = {
  OPTCRDC: "Credit card",
  OPTDBCRD: "Debit card",
  OPTNBK: "Net banking",
  OPTUPI: "UPI",
  OPTWLT: "Wallet",
  OPTEMI: "EMI",
  OPTCASHC: "Cash card",
  OPTMOBP: "Mobile payment",
  OPTIVRS: "IVRS",
};

function paymentModeFromOptionType(optionType) {
  const code = text(optionType).toUpperCase();
  return OPTION_TYPE_LABELS[code] || text(optionType);
}

/**
 * Decides what the donation should become from CCAvenue's answer.
 *
 * A success only counts when the order number, amount and currency match the
 * donation and CCAvenue gave its reference number, the same checks the
 * browser callback makes. A mismatch leaves the donation as it is.
 *
 * @returns {{ nextStatus: string | null, gatewayStatus: string, message: string, errors: string[] }}
 */
function decideStatusOutcome(donation, result) {
  const gatewayStatus = text(result?.order_status);
  const mapped = mapTrackerStatus(gatewayStatus);
  const errors = [];

  if (text(result?.order_no) && text(result.order_no) !== text(donation?.orderId)) {
    errors.push("Order ID does not match");
  }
  if (mapped === "success") {
    const rawAmount = text(result.order_amt) || text(result.order_gross_amt);
    const amount = rawAmount ? Number(rawAmount) : NaN;
    if (!Number.isFinite(amount)) errors.push("Payment amount is missing");
    else if (Math.abs(amount - Number(donation?.amount)) >= 0.01) errors.push("Amount does not match");
    const currency = text(result.order_currncy || result.order_currency).toUpperCase();
    if (currency && currency !== text(donation?.currency || "INR").toUpperCase()) {
      errors.push("Currency does not match");
    }
    if (!text(result.reference_no)) errors.push("CCAvenue reference number is missing");
  }

  if (errors.length) {
    return {
      nextStatus: null,
      gatewayStatus,
      errors,
      message: `CCAvenue says "${gatewayStatus || "unknown"}", but its answer doesn't match this donation (${errors.join("; ")}). Nothing was changed.`,
    };
  }
  if (mapped) {
    return { nextStatus: mapped, gatewayStatus, errors, message: `CCAvenue says "${gatewayStatus}".` };
  }
  const lower = gatewayStatus.toLowerCase();
  const message = ["initiated", "awaited"].includes(lower)
    ? `CCAvenue says "${gatewayStatus}": the payment isn't finished yet. Check again later.`
    : /refund|chargeback/.test(lower)
      ? `CCAvenue says "${gatewayStatus}". The donation was left as it is; check the CCAvenue dashboard.`
      : `CCAvenue says "${gatewayStatus || "unknown"}". The donation was left as it is.`;
  return { nextStatus: null, gatewayStatus, errors, message };
}

/**
 * When CCAvenue says the order reached its status, read as India time
 * ("2026-12-22 19:30:01.123"). Receipt numbers follow the completion year, so
 * a payment finished on 31 December stays in that year when checked later.
 */
function completedAtFromStatus(result, fallback = new Date()) {
  const match = text(result?.order_status_date_time).match(
    /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/,
  );
  if (!match) return fallback;
  const [, y, mo, d, h, mi, sec = "00"] = match;
  const parsed = new Date(`${y}-${mo}-${d}T${h}:${mi}:${sec}+05:30`);
  if (Number.isNaN(parsed.getTime()) || parsed.getTime() > fallback.getTime() + 5 * 60_000) return fallback;
  return parsed;
}

/** Payment details to save from the status answer. */
function paymentFromStatus(donation, result, { by = "admin", at = new Date(), nextStatus } = {}) {
  const rawAmount = text(result?.order_amt) || text(result?.order_gross_amt);
  const amount = rawAmount ? Number(rawAmount) : NaN;
  return {
    gateway: "CCAvenue",
    gatewayOrderId: text(donation?.orderId),
    transactionId: text(result?.reference_no),
    bankRefNo: text(result?.order_bank_ref_no),
    paymentMode: paymentModeFromOptionType(result?.order_option_type),
    cardName: text(result?.order_card_name),
    amount: Number.isFinite(amount) ? amount : null,
    currency: text(result?.order_currncy || result?.order_currency),
    statusCode: "",
    statusMsg: text(result?.order_status),
    failureMessage: nextStatus === "success" ? "" : text(result?.order_bank_response),
    responseCode: "",
    verificationMessage: `Checked with CCAvenue's order status API by ${by} on ${at.toISOString()}: ${text(result?.order_status)}`,
    responseHash: "",
    callbackReceivedAt: at,
  };
}

/**
 * Keys for API calls. CCAvenue issues an access code and working key for API
 * use when a server IP is registered under API settings, separate from the
 * pair the payment page uses; CCAVENUE_API_ACCESS_CODE / CCAVENUE_API_WORKING_KEY
 * hold them. Without them the payment pair is tried. Both values of a pair are
 * taken together, never one from each.
 */
function apiCredentials(env = process.env) {
  const apiAccessCode = text(env.CCAVENUE_API_ACCESS_CODE);
  const apiWorkingKey = text(env.CCAVENUE_API_WORKING_KEY);
  if (apiAccessCode || apiWorkingKey) return { accessCode: apiAccessCode, workingKey: apiWorkingKey, source: "api" };
  return { accessCode: text(env.CCAVENUE_ACCESS_CODE), workingKey: text(env.CCAVENUE_WORKING_KEY), source: "payment" };
}

/**
 * Calls the status API. Throws on network errors and timeouts; the caller
 * turns those into a message for the admin.
 */
async function fetchOrderStatus(orderId, { env = process.env, fetchImpl = fetch, timeoutMs = 15000 } = {}) {
  const { accessCode, workingKey } = apiCredentials(env);
  if (!accessCode || !workingKey) {
    return { ok: false, error: "CCAvenue access code or working key isn't set on the server" };
  }
  const url = statusApiUrl(env);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: buildStatusRequest(orderId, { accessCode, workingKey }).toString(),
      signal: controller.signal,
      cache: "no-store",
    });
    const body = await res.text();
    if (!res.ok) return { ok: false, error: `CCAvenue answered with HTTP ${res.status}` };
    return parseStatusResponse(body, workingKey);
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  LIVE_STATUS_URL,
  TEST_STATUS_URL,
  isCcavenueDonation,
  statusApiUrl,
  buildStatusRequest,
  parseStatusResponse,
  mapTrackerStatus,
  paymentModeFromOptionType,
  decideStatusOutcome,
  completedAtFromStatus,
  paymentFromStatus,
  apiCredentials,
  fetchOrderStatus,
};

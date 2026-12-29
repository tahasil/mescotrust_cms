/**
 * Offline tests for "Check with CCAvenue" on pending donations: the Order
 * Status API request, reading CCAvenue's answers, when a donation may change,
 * and the admin route and button. No network, no database.
 */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const { encrypt, decrypt } = require("../lib/ccavenue");
const status = require("../lib/donations/ccavenueStatus");

const ROOT = path.join(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");
const KEY = "0123456789abcdef0123456789abcdef";
const donation = { orderId: "DON_1_ABC", amount: 30000, currency: "INR", status: "pending", payment: { gateway: "CCAvenue" } };

function answer(result, key = KEY) {
  return `status=0&enc_response=${encrypt(JSON.stringify(result), key)}`;
}

test("only CCAvenue donations can be checked; older ones without a gateway count as CCAvenue", () => {
  assert.equal(status.isCcavenueDonation(donation), true);
  assert.equal(status.isCcavenueDonation({ payment: {} }), true);
  assert.equal(status.isCcavenueDonation({}), true);
  assert.equal(status.isCcavenueDonation({ payment: { gateway: "Razorpay" } }), false);
});

test("status API address follows the payment page, and an override must be on ccavenue.com over https", () => {
  assert.equal(status.statusApiUrl({ CCAVENUE_GATEWAY_URL: "https://secure.ccavenue.com/transaction/transaction.do" }), status.LIVE_STATUS_URL);
  assert.equal(status.statusApiUrl({ CCAVENUE_GATEWAY_URL: "https://test.ccavenue.com/transaction/transaction.do" }), status.TEST_STATUS_URL);
  assert.equal(status.statusApiUrl({}), status.LIVE_STATUS_URL);
  assert.equal(
    status.statusApiUrl({ CCAVENUE_STATUS_API_URL: "https://api.ccavenue.com/apis/servlet/DoWebTrans" }),
    "https://api.ccavenue.com/apis/servlet/DoWebTrans",
  );
  assert.throws(() => status.statusApiUrl({ CCAVENUE_STATUS_API_URL: "https://evil.example.com/x" }), /ccavenue\.com/);
  assert.throws(() => status.statusApiUrl({ CCAVENUE_STATUS_API_URL: "http://api.ccavenue.com/x" }), /https/);
  assert.throws(() => status.statusApiUrl({ CCAVENUE_STATUS_API_URL: "https://ccavenue.com.evil.io/x" }), /ccavenue\.com/);
});

test("the request is orderStatusTracker 1.2 with the order number encrypted by the working key", () => {
  const body = status.buildStatusRequest("DON_1_ABC", { accessCode: "AVCODE", workingKey: KEY });
  assert.equal(body.get("command"), "orderStatusTracker");
  assert.equal(body.get("version"), "1.2");
  assert.equal(body.get("request_type"), "JSON");
  assert.equal(body.get("response_type"), "JSON");
  assert.equal(body.get("access_code"), "AVCODE");
  assert.deepEqual(JSON.parse(decrypt(body.get("enc_request"), KEY)), { order_no: "DON_1_ABC" });
  assert.equal(body.toString().includes(KEY), false, "the working key never goes out");
});

test("reading answers: found, wrapped in Order_Status_Result, not found, refused, wrong key", () => {
  const found = status.parseStatusResponse(answer({ status: 0, order_no: "DON_1_ABC", order_status: "Successful" }), KEY);
  assert.equal(found.ok && found.found, true);
  assert.equal(found.result.order_status, "Successful");

  const wrapped = status.parseStatusResponse(answer({ Order_Status_Result: { status: 0, order_status: "Aborted" } }), KEY);
  assert.equal(wrapped.result.order_status, "Aborted");

  const missing = status.parseStatusResponse(answer({ status: 1, error_code: "51419", error_desc: "No records found" }), KEY);
  assert.deepEqual(missing, { ok: true, found: false, error: "No records found" });

  const refused = status.parseStatusResponse("status=1&enc_response=Access_code: Invalid Parameter", KEY);
  assert.equal(refused.ok, false);
  assert.match(refused.error, /Invalid Parameter/);
  assert.match(refused.error, /register this server's IP under API settings/, "an access code refusal says what to check");

  const wrongKey = status.parseStatusResponse(answer({ order_status: "Successful" }, "ffffffffffffffffffffffffffffffff"), KEY);
  assert.equal(wrongKey.ok, false, "an answer that doesn't decrypt with our key is never trusted");
});

test("CCAvenue statuses map to success, cancelled, failed, or no change", () => {
  for (const s of ["Successful", "Shipped"]) assert.equal(status.mapTrackerStatus(s), "success");
  for (const s of ["Aborted", "Cancelled", "Auto-Cancelled"]) assert.equal(status.mapTrackerStatus(s), "cancelled");
  for (const s of ["Unsuccessful", "Timeout", "Invalid", "Fraud", "Auto-Reversed"]) assert.equal(status.mapTrackerStatus(s), "failed");
  for (const s of ["Initiated", "Awaited", "Refunded", "Systemrefund", "Chargeback", "", "Something new"]) {
    assert.equal(status.mapTrackerStatus(s), null, s);
  }
});

test("a success counts only when order, amount, currency and reference all match", () => {
  const good = { order_no: "DON_1_ABC", order_status: "Successful", order_amt: "30000.00", order_currncy: "INR", reference_no: "1100" };
  assert.equal(status.decideStatusOutcome(donation, good).nextStatus, "success");

  const cases = [
    [{ ...good, order_amt: "300.00" }, /Amount does not match/],
    [{ ...good, order_amt: "" }, /amount is missing/],
    [{ ...good, order_currncy: "USD" }, /Currency does not match/],
    [{ ...good, reference_no: "" }, /reference number is missing/],
    [{ ...good, order_no: "DON_2_XYZ" }, /Order ID does not match/],
  ];
  for (const [result, reason] of cases) {
    const outcome = status.decideStatusOutcome(donation, result);
    assert.equal(outcome.nextStatus, null);
    assert.match(outcome.message, reason);
    assert.match(outcome.message, /Nothing was changed/);
  }
});

test("failed and cancelled payments change the donation; in-progress and refunded ones don't", () => {
  assert.equal(status.decideStatusOutcome(donation, { order_no: "DON_1_ABC", order_status: "Unsuccessful" }).nextStatus, "failed");
  assert.equal(status.decideStatusOutcome(donation, { order_no: "DON_1_ABC", order_status: "Aborted" }).nextStatus, "cancelled");
  const awaited = status.decideStatusOutcome(donation, { order_no: "DON_1_ABC", order_status: "Awaited" });
  assert.equal(awaited.nextStatus, null);
  assert.match(awaited.message, /isn't finished yet/);
  const refunded = status.decideStatusOutcome(donation, { order_no: "DON_1_ABC", order_status: "Refunded" });
  assert.equal(refunded.nextStatus, null);
  assert.match(refunded.message, /CCAvenue dashboard/);
});

test("saved payment details and completion time come from CCAvenue's answer", () => {
  const at = new Date("2026-12-22T15:00:00Z");
  const result = {
    order_status: "Successful", order_amt: "30000.00", order_currncy: "INR", reference_no: "1100",
    order_bank_ref_no: "BR9", order_option_type: "OPTUPI", order_card_name: "UPI",
    order_status_date_time: "2026-12-22 19:30:01.123",
  };
  const payment = status.paymentFromStatus(donation, result, { by: "staff@example.org", at, nextStatus: "success" });
  assert.equal(payment.gateway, "CCAvenue");
  assert.equal(payment.transactionId, "1100");
  assert.equal(payment.paymentMode, "UPI");
  assert.equal(payment.amount, 30000);
  assert.match(payment.verificationMessage, /order status API by staff@example\.org/);
  assert.equal(status.completedAtFromStatus(result, at).toISOString(), "2026-12-22T14:00:01.000Z");
  assert.equal(status.completedAtFromStatus({}, at), at, "no time from CCAvenue: now");
  assert.equal(status.completedAtFromStatus({ order_status_date_time: "2027-05-01 10:00:00" }, at), at, "a future time is ignored");
});

test("fetchOrderStatus posts to the status API and reads the reply; missing keys stop it before any call", async () => {
  let seen = null;
  const fakeFetch = async (url, options) => {
    seen = { url, body: new URLSearchParams(options.body), method: options.method };
    return { ok: true, status: 200, text: async () => answer({ status: 0, order_no: "DON_1_ABC", order_status: "Successful" }) };
  };
  const env = {
    CCAVENUE_ACCESS_CODE: "AVCODE",
    CCAVENUE_WORKING_KEY: KEY,
    CCAVENUE_GATEWAY_URL: "https://secure.ccavenue.com/transaction/transaction.do",
  };
  const reply = await status.fetchOrderStatus("DON_1_ABC", { env, fetchImpl: fakeFetch });
  assert.equal(reply.found, true);
  assert.equal(seen.url, status.LIVE_STATUS_URL);
  assert.equal(seen.method, "POST");
  assert.equal(seen.body.get("command"), "orderStatusTracker");

  let called = false;
  const none = await status.fetchOrderStatus("DON_1_ABC", { env: {}, fetchImpl: async () => { called = true; } });
  assert.equal(none.ok, false);
  assert.equal(called, false);

  const http = await status.fetchOrderStatus("DON_1_ABC", {
    env,
    fetchImpl: async () => ({ ok: false, status: 503, text: async () => "" }),
  });
  assert.match(http.error, /HTTP 503/);
});

test("API keys: the separate API pair wins as a pair, otherwise the payment pair", () => {
  const payment = { CCAVENUE_ACCESS_CODE: "PAYCODE", CCAVENUE_WORKING_KEY: "paykey" };
  assert.deepEqual(status.apiCredentials(payment), { accessCode: "PAYCODE", workingKey: "paykey", source: "payment" });
  assert.deepEqual(
    status.apiCredentials({ ...payment, CCAVENUE_API_ACCESS_CODE: "APICODE", CCAVENUE_API_WORKING_KEY: "apikey" }),
    { accessCode: "APICODE", workingKey: "apikey", source: "api" },
  );
  // Half an API pair is never mixed with the payment pair.
  assert.deepEqual(status.apiCredentials({ ...payment, CCAVENUE_API_ACCESS_CODE: "APICODE" }), {
    accessCode: "APICODE", workingKey: "", source: "api",
  });
});

test("admin route: PUT check only, CCAvenue and not-yet-successful only, saved like a callback", () => {
  const route = read("app/api/admin/donations/[id]/gateway-status/route.js");
  assert.match(route, /export async function PUT/);
  assert.doesNotMatch(route, /export async function (POST|GET|DELETE)/, "PUT maps to submissions.edit");
  assert.match(route, /body\?\.action !== "check"/);
  assert.match(route, /isCcavenueDonation\(donation\)/);
  assert.match(route, /donation\.status === "success"/);
  assert.match(route, /saveCallbackOutcome\(donation\)/, "a callback's success is never overwritten");
  assert.match(route, /if \(saved && outcome\.nextStatus === "success"\)\s*{\s*await issueReceiptForDonation/);
  assert.match(route, /createRateLimiter/);
  // The path has none of the words that would map it to another permission.
  assert.doesNotMatch("/api/admin/donations/x/gateway-status", /publish|settings|export|bulk|jobs|sync|reorder|seed|ensure/);
});

test("admin page: the button shows only for CCAvenue donations that aren't successful, to people who can edit", () => {
  const page = read("app/admin/(authenticated)/donations/page.js");
  assert.match(page, /viewItem\.status !== "success" && isCcavenueDonation\(viewItem\) && canResendReceipt/);
  assert.match(page, /Check with CCAvenue/);
  assert.match(page, /\/gateway-status`/);
  assert.doesNotMatch(page, /require\(|lib\/donations\/ccavenueStatus/, "the crypto helper stays out of the browser bundle");
});

/**
 * Contract tests for the Donate Now fixes from the 28 Dec 2026 test report
 * ("Payment check with issues"): no past donation or record ID before the
 * emailed code, the lookup limit, the notifications popup on mobile, mobile /
 * pincode / city rules on the page and the payment route, the live amount
 * limit, nothing selected when the page opens, the desktop Donate button,
 * screen reader error links and the scheme icons. Offline, no database.
 *
 * Run with: npm run test:donate-form-checks
 */

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const { isValidCity, isValidIndianMobile, isValidPincode } = require("../lib/formValidation.js");
const { normalizeProfileInput } = require("../lib/donations/donorProfile.js");
const {
  PAYMENT_TTL_MS,
  PROOF_TTL_MS,
  VERIFY_TTL_MS,
  createLookupRef,
  createVerificationProof,
  readLookupRef,
  readVerificationProof,
} = require("../lib/donations/donorLookupRef.js");
const { clientIpFromHeaders } = require("../lib/clientIp.js");
const { createRateLimiter } = require("../lib/rateLimit.js");
const { getSchemeIcon, OtherAmountIcon } = require("../components/site/DonateNow/schemeIcons.js");
const { getDefaultDonateNowPurposes } = require("../lib/donateNowConfig.js");

const root = path.join(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const between = (text, start, end) => {
  const from = text.indexOf(start);
  const to = text.indexOf(end, from + start.length);
  assert.ok(from >= 0 && to > from, `couldn't find ${start} .. ${end}`);
  return text.slice(from, to);
};

const lookupRoute = read("app/api/payment/donor-lookup/route.js");
const initiateRoute = read("app/api/payment/initiate/route.js");
const donateNow = read("components/site/DonateNow/DonateNow.js");
const pushWidget = read("components/site/PushNotification/PushNotificationWidget.js");

test("0. a stranger who types a donor's mobile sees no part of a PAN, address, city or pincode", () => {
  const masks = between(lookupRoute, "const ON_FILE", "function logLookupDebug");
  const maskByField = new Function(
    "toTrimmedString",
    "toDigits",
    `${masks}; return maskByField;`,
  )((value) => String(value ?? "").trim(), (value) => String(value ?? "").replace(/\D/g, ""));
  for (const [field, value] of [["pan", "ABCDE1234F"], ["address", "12 Hill Road"], ["city", "Mumbai"], ["state", "Goa"], ["pincode", "400050"]]) {
    assert.equal(maskByField(field, value), "******", field);
    assert.equal(maskByField(field, ""), "", `${field} not on file`);
  }
  assert.equal(maskByField("name", "Asha Khan"), "A**** K****");
  assert.equal(maskByField("mobile", "9876543210"), "********10");
  assert.equal(maskByField("email", "asha@gmail.com"), "as****@****");
});

test("1. lookup sends no past donation, status or record ID before the code", () => {
  const getHandler = between(lookupRoute, "export async function GET", "export async function POST");
  for (const field of ["lastDonation", "matchedSubmissionId", "matchedStatus"]) {
    assert.ok(!getHandler.includes(`${field}:`), `GET must not send ${field}`);
  }
  assert.ok(getHandler.includes("verificationToken: createLookupRef(donation?._id)"), "reference is encrypted");
  const postHandler = lookupRoute.slice(lookupRoute.indexOf("export async function POST"));
  const afterCode = postHandler.slice(postHandler.indexOf("consumeEmailCode("));
  assert.ok(afterCode.includes("lastDonation: {"), "the last donation comes after the code");
  assert.ok(!postHandler.includes("matchedSubmissionId:"), "no submission ID after the code either");
  assert.ok(postHandler.includes("verificationProof: createVerificationProof({"), "the proof is encrypted too");
  assert.ok(
    postHandler.includes("readLookupRef(token, { maxAgeMs: challengeId ? VERIFY_TTL_MS : PAYMENT_TTL_MS })"),
    "a code can be asked for as long as payment would accept the lookup",
  );
});

test("1. the proof after the code hides the record ID, lasts 30 minutes and isn't a lookup reference", () => {
  const sid = "6b2a813251bd52200bee328e";
  const secret = "test-secret";
  const now = Date.UTC(2026, 11, 29, 10);
  const proof = createVerificationProof({ sid, email: "asha@example.com", mobile: "9876543210" }, { secret, now });
  assert.ok(!Buffer.from(proof, "base64url").toString("latin1").includes(sid), "ID not readable");
  assert.ok(!Buffer.from(proof, "base64url").toString("latin1").includes("asha@"), "email not readable");
  assert.deepStrictEqual(readVerificationProof(proof, { secret, now }), { sid, email: "asha@example.com", mobile: "9876543210" });
  assert.ok(readVerificationProof(proof, { secret, now: now + PROOF_TTL_MS - 1000 }), "good for 30 minutes");
  assert.strictEqual(readVerificationProof(proof, { secret, now: now + PROOF_TTL_MS + 1 }), null, "then runs out");
  assert.strictEqual(readLookupRef(proof, { secret, now }), "", "a proof isn't a lookup reference");
  assert.strictEqual(readVerificationProof(createLookupRef(sid, { secret, now }), { secret, now }), null, "nor the other way");
});

test("2'. an expired proof is refused with a message, and the page asks to verify again keeping the edits", () => {
  assert.ok(initiateRoute.includes("const donorProof = sentProof ? readVerificationProof(sentProof) : null;"));
  assert.ok(initiateRoute.includes('code: "VERIFICATION_EXPIRED"'));
  assert.ok(initiateRoute.includes('code: "LOOKUP_EXPIRED"'));
  assert.ok(!initiateRoute.includes("verifyDonorProof"), "the old signed-proof check is gone");
  assert.ok(donateNow.includes('if (data?.code === "VERIFICATION_EXPIRED") {'));
  assert.ok(donateNow.includes("reverify: true,"));
  assert.ok(donateNow.includes("if (!reverifying) setFieldValues((previous) => {"), "edits aren't overwritten");
  assert.ok(donateNow.includes("Verify Again to Keep Your Changes"));
});

test("1. the lookup reference hides the record ID and can't be forged or reused late", () => {
  const sid = "6b2a813251bd52200bee328e";
  const secret = "test-secret";
  const now = Date.UTC(2026, 11, 28, 10);
  const token = createLookupRef(sid, { secret, now });
  assert.ok(!token.includes(sid), "ID not in the token");
  assert.ok(!Buffer.from(token, "base64url").toString("latin1").includes(sid), "ID not readable when decoded");
  assert.strictEqual(readLookupRef(token, { secret, now }), sid);
  assert.strictEqual(readLookupRef(token, { secret: "other", now }), "", "another key can't read it");
  const tampered = `${token.slice(0, -2)}${token.slice(-2) === "AA" ? "AB" : "AA"}`;
  assert.strictEqual(readLookupRef(tampered, { secret, now }), "", "an altered token fails");
  assert.strictEqual(readLookupRef(token, { secret, now: now + VERIFY_TTL_MS + 1 }), "", "code step expires");
  assert.strictEqual(
    readLookupRef(token, { secret, now: now + VERIFY_TTL_MS + 1, maxAgeMs: PAYMENT_TTL_MS }),
    sid,
    "payment allows longer",
  );
  assert.strictEqual(readLookupRef(token, { secret, now: now + PAYMENT_TTL_MS + 1, maxAgeMs: PAYMENT_TTL_MS }), "");
  assert.strictEqual(readLookupRef("", { secret, now }), "");
  assert.strictEqual(readLookupRef("not-a-token", { secret, now }), "");
});

test("1. payment links the donor through the reference, and the page sends it", () => {
  assert.ok(initiateRoute.includes("matchedSubmissionId: readLookupRef(toSafeString(body.lookup.lookupToken, 2000)"));
  assert.ok(!initiateRoute.includes("toSafeString(body.lookup.matchedSubmissionId)"), "a browser-sent ID isn't trusted");
  assert.ok(donateNow.includes('lookupToken: lookupState.verificationToken || ""'));
  assert.ok(!donateNow.includes("matchedSubmissionId"), "the page never handles a submission ID");
  assert.ok(
    donateNow.includes("lookupState.verified && lookupState.lastDonation?.amount"),
    "Last donation shows only after the code",
  );
});

test("1. lookups are limited per address", () => {
  assert.ok(lookupRoute.includes("const LOOKUP_LIMIT = Object.freeze({ windowMs: 10 * 60_000, max: 15 });"));
  assert.ok(lookupRoute.includes("createRateLimiter(LOOKUP_LIMIT)"));
  const check = createRateLimiter({ windowMs: 10 * 60_000, max: 15 });
  for (let i = 1; i <= 15; i += 1) assert.ok(check("203.0.113.9"), `lookup ${i} allowed`);
  assert.strictEqual(check("203.0.113.9"), false, "the 16th is refused");
  assert.ok(check("203.0.113.10"), "another address has its own count");
});

test("1. the address comes from the proxy, so a made-up X-Forwarded-For doesn't reset the limit", () => {
  const headers = (values) => new Headers(values);
  // nginx: X-Real-IP $remote_addr; X-Forwarded-For $proxy_add_x_forwarded_for.
  assert.strictEqual(clientIpFromHeaders(headers({ "x-real-ip": "198.51.100.7", "x-forwarded-for": "1.2.3.4, 198.51.100.7" })), "198.51.100.7");
  assert.strictEqual(clientIpFromHeaders(headers({ "x-forwarded-for": "1.2.3.4, 198.51.100.7" })), "198.51.100.7", "last entry, not the visitor's");
  assert.strictEqual(clientIpFromHeaders(headers({})), "unknown");
  assert.strictEqual(clientIpFromHeaders({ "x-real-ip": "198.51.100.8" }), "198.51.100.8", "plain objects too");
  const visitorTries = ["10.0.0.1", "10.0.0.2", "10.0.0.3"].map((fake) =>
    clientIpFromHeaders(headers({ "x-real-ip": "198.51.100.7", "x-forwarded-for": `${fake}, 198.51.100.7` })),
  );
  assert.deepStrictEqual(new Set(visitorTries), new Set(["198.51.100.7"]));
  assert.ok(read("lib/rateLimit.js").includes("clientIpFromHeaders"));
  assert.ok(read("middleware.js").includes("return clientIpFromHeaders(req.headers);"), "admin login limit");
  assert.ok(read("app/api/subscribe/route.js").includes("clientIpFromHeaders(req.headers)"), "subscribe limit");
  assert.ok(read("lib/rbac/audit.js").includes("clientIpFromHeaders(req.headers)"), "audit log");
});

test("2 and 7. notifications popup waits for the cookie choice and clears the donation bar", () => {
  assert.ok(pushWidget.includes('const COOKIE_CONSENT_KEY = "mesco_cookie_consent";'));
  assert.ok(pushWidget.includes('const COOKIE_CONSENT_EVENT = "mesco:cookie-consent-changed";'));
  const autoOpen = between(pushWidget, "function shouldAutoOpenCard()", "\n}\n");
  assert.ok(autoOpen.includes("cookieChoiceMade()"), "no auto open before the cookie choice");
  assert.ok(pushWidget.includes("window.addEventListener(COOKIE_CONSENT_EVENT, onCookieChoice)"), "opens after it");
  const cookie = read("components/site/CookieConsent/CookieConsent.js");
  assert.ok(cookie.includes('const STORAGE_KEY = "mesco_cookie_consent";'), "same key as the banner");
  assert.ok(cookie.includes('const CONSENT_EVENT = "mesco:cookie-consent-changed";'), "same event as the banner");
  const mobileRules = between(donateNow, "body.has-mobile-cart-active {", "/* 3c. Notices");
  assert.match(mobileRules, /\.mesco-push-root \{\s*bottom: calc\(76px \+ env\(safe-area-inset-bottom, 0px\)\) !important;\s*z-index: 88 !important;/, "above the bar (86), still under the header (100)");
});

test("3, 4 and 9. mobile, pincode and city rules", () => {
  for (const ok of ["9876543210", "6000000000", "7012345678", "8123456789"]) assert.ok(isValidIndianMobile(ok), ok);
  for (const bad of ["0000000000", "1234567890", "5876543210", "987654321", "98765432100", ""]) {
    assert.ok(!isValidIndianMobile(bad), bad);
  }
  for (const ok of ["400001", "110011", "560034"]) assert.ok(isValidPincode(ok), ok);
  for (const bad of ["00000", "000000", "040037", "12345", "1234567"]) assert.ok(!isValidPincode(bad), bad);
  for (const ok of ["Mumbai", "New Delhi", "St. Thomas Mount", "Navi-Mumbai", "मुंबई", "D'Souza Nagar"]) {
    assert.ok(isValidCity(ok), ok);
  }
  for (const bad of ["123", "Mumbai 400001", "Pune2", "-", "!"]) assert.ok(!isValidCity(bad), bad);
});

test("3, 4 and 9. the page checks them by field, whatever the saved validation", () => {
  const rules = between(donateNow, "function getFieldValidationError(", "const validation = String(");
  assert.ok(rules.includes('if (fieldKey === "mobile")') && rules.includes("isValidIndianMobile(normalized)"));
  assert.ok(rules.includes('if (fieldKey === "pincode")') && rules.includes("isValidPincode(normalized)"));
  assert.ok(rules.includes('if (fieldKey === "city")') && rules.includes("isValidCity(normalized)"));
  assert.ok(rules.includes('if (fieldKey === "state" || fieldKey === "country")') && rules.includes("isValidRegion(normalized)"));
});

test("3, 4 and 9. the payment route and My details check them too", () => {
  assert.ok(initiateRoute.includes("if (!isValidIndianMobile(normMobile))"), "new donor mobile");
  assert.ok(initiateRoute.includes("(normMobile.length === 10 && !isValidIndianMobile(normMobile))"), "verified donor");
  assert.equal((initiateRoute.match(/= donorPlaceError\(donor\);/g) || []).length, 2, "city, state and country on both typed paths");
  const places = between(initiateRoute, "function donorPlaceError(", "export async function POST");
  assert.ok(places.includes("isValidCity(city)") && places.includes('["state", "country"]') && places.includes("isValidRegion(value)"));
  assert.ok(initiateRoute.includes("if (normPincode && !isValidPincode(normPincode))"), "new donor pincode");
  assert.ok(initiateRoute.includes("if (typedPincode && !isValidPincode(typedPincode))"), "verified pincode, same as the page");
  assert.ok(!initiateRoute.includes("isIndianAddress"));

  const base = { name: "Asha Khan", country: "India" };
  assert.ok(normalizeProfileInput({ ...base, mobile: "0000000000" }).errors.mobile);
  assert.ok(!normalizeProfileInput({ ...base, mobile: "9876543210" }).errors.mobile);
  assert.ok(!normalizeProfileInput({ ...base, mobile: "+971 50 123 4567" }).errors.mobile, "overseas still allowed");
  assert.ok(normalizeProfileInput({ ...base, mobile: "9876543210", city: "123" }).errors.city);
  assert.ok(!normalizeProfileInput({ ...base, mobile: "9876543210", city: "Mumbai" }).errors.city);
  assert.ok(normalizeProfileInput({ ...base, mobile: "9876543210", pincode: "00000" }).errors.pincode);
  assert.ok(normalizeProfileInput({ ...base, mobile: "9876543210", state: "123" }).errors.state);
  assert.ok(!normalizeProfileInput({ ...base, mobile: "9876543210", state: "Jammu & Kashmir" }).errors.state);
  assert.ok(normalizeProfileInput({ name: "Asha Khan", mobile: "9876543210", country: "123" }).errors.country);
});

test("5. the amount limit shows while typing, in one wording, once", () => {
  assert.ok(donateNow.includes("const amountLimitMessage =\n    Number(payableAmount) > MAX_ONLINE_DONATION_AMOUNT"));
  assert.ok(donateNow.includes("{!errors.purpose && !errors.amount && amountLimitMessage ? ("), "under the cards until a submit error shows");
  assert.equal((donateNow.match(/limited to/g) || []).length, 1, "one wording");
  assert.ok(donateNow.includes("if (isAmountFromSchemes) nextErrors.purpose = amountLimitMessage;"));
  assert.ok(donateNow.includes("else nextErrors.amount = amountLimitMessage;"));
  assert.equal((donateNow.match(/<SummaryLimitNote>\{amountLimitMessage\}<\/SummaryLimitNote>/g) || []).length, 2, "desktop and mobile summaries");
});

test("6. the page opens with nothing selected", () => {
  assert.ok(donateNow.includes("const [selectedSchemes, setSelectedSchemes] = useState({});"));
  assert.ok(!donateNow.includes("startingCartRef"));
  const editForm = read("components/site/DonateNow/EditForm.js");
  assert.ok(!editForm.includes("Default Selected Purpose"), "not offered in the editor");
  for (const [file, text] of [["DonateNow", donateNow], ["EditForm", editForm], ["donateNowConfig", read("lib/donateNowConfig.js")]]) {
    assert.ok(!/defaultPurposeId/i.test(text), `${file} no longer reads or saves a default scheme`);
  }
});

test("8. desktop Donate is clickable and says what's missing", () => {
  const button = between(donateNow, "<DonateButton", "</DonateButton>");
  assert.ok(button.includes("disabled={submitting}"));
  assert.ok(!button.includes("!isDonorTypeSelected"), "not grey before a donor type is chosen");
  assert.ok(donateNow.includes('nextErrors.donorType = "Please select donor type";'));
});

test("10. errors are tied to their fields for screen readers", () => {
  assert.ok(donateNow.includes('"aria-invalid": error ? "true" : undefined,'));
  assert.ok(donateNow.includes('"aria-describedby": error ? `${fieldDomId(key)}-error` : undefined,'));
  const baseFields = between(donateNow, "const renderBaseField = (baseField", "const handleMobilePrimaryAction");
  assert.equal((baseFields.match(/\{\.\.\.fieldA11y\(key, error\)\}/g) || []).length, 4, "every base field kind");
  assert.ok(!baseFields.includes("<FieldError>"), "every base field error has its id");
  for (const key of ["donorType", "verifyEmail", "verifyMobile", "verifyCode"]) {
    assert.ok(donateNow.includes(`fieldA11y("${key}"`), key);
    assert.ok(donateNow.includes(`<FieldError id={fieldErrorId("${key}")}>`), `${key} error id`);
  }
  assert.ok(donateNow.includes("<FieldError id={fieldErrorId(errorKey)}>"), "extra fields");
});

test("11. every built-in scheme has its own icon", () => {
  const purposes = getDefaultDonateNowPurposes();
  const icons = purposes.map((purpose) => getSchemeIcon(purpose));
  assert.ok(icons.every(Boolean));
  assert.strictEqual(new Set(icons).size, purposes.length, "no two built-in schemes share an icon");
  assert.ok(getSchemeIcon({ id: "new", name: "Cataract camp" }), "others get one by name");
  assert.ok(OtherAmountIcon);
  assert.ok(!donateNow.includes("<CardDot"), "no placeholder circle");
});

test("12. choosing a donor type keeps the messages about the selection and the amount", () => {
  const change = between(donateNow, "const handleDonorTypeChange", "const handleFieldValue");
  const update = new Function(`return ${between(change, "setErrors(", ");\n").slice("setErrors(".length)}`)();
  const left = { purpose: "Please select at least one donation scheme", amount: "", donorType: "Please select donor type", email: "Wrong" };
  assert.deepEqual(update(left), { purpose: left.purpose });
  assert.deepEqual(update({ amount: "Too much", city: "Wrong" }), { amount: "Too much" });
});

test("13. a link to Donate on the Donate page keeps the donation, and quantity buttons fit a thumb", () => {
  const stay = between(donateNow, "const stay = (event) => {", "document.addEventListener(\"click\", stay, true);");
  const run = (href, event = {}, target = "") => {
    let stopped = false;
    const link = { ...Object.fromEntries(["origin", "pathname", "hash", "search"].map((k) => [k, new URL(href)[k]])), target };
    const handler = new Function("window", "donateRootRef", `${stay}; return stay;`)({ location: new URL("https://mesco.test/donate-now") }, { current: { scrollIntoView() {} } });
    handler({ button: 0, target: { closest: () => link }, preventDefault: () => { stopped = true; }, ...event });
    return stopped;
  };
  assert.ok(run("https://mesco.test/donate-now"));
  assert.ok(!run("https://mesco.test/refund-cancellation-policy"), "other pages open as usual");
  assert.ok(!run("https://mesco.test/donate-now", { metaKey: true }), "a new tab too");
  assert.ok(!run("https://mesco.test/donate-now#top"), "and links within the page");
  assert.match(donateNow, /@media \(max-width: 991px\) \{\s*padding-top: 6px;[^@]*?\.qty-btn \{\s*width: 30px;\s*height: 30px;/);
  for (const key of ["name", "email", "mobile", "address", "pincode"]) assert.match(between(donateNow, "const AUTOFILL = {", "};"), new RegExp(`\\b${key}: "`), key);
});

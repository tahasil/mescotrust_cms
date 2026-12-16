/**
 * Contract tests for donor profile management (BRD 10a). Fully offline.
 * Run with: npm run test:donor-profile
 */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { test } = require("node:test");

const {
  mobileStillValid,
  normalizeProfileInput,
  overlayProfile,
  profileView,
  sameMobile,
  PROFILE_FIELDS,
} = require("../lib/donations/donorProfile.js");

const root = path.join(__dirname, "..");
const source = (file) => fs.readFileSync(path.join(root, file), "utf8");

test("1. Profile input is cleaned and checked like the Donate form", () => {
  const { values, errors } = normalizeProfileInput({
    name: "  Ayesha   Siddiqui ",
    mobile: "+91 98765 43210",
    pincode: "400 050",
    address: "12\nHill Road",
    email: "attacker@example.com",
    pan: "ABCDE1234F",
  });
  assert.deepStrictEqual(errors, {});
  assert.strictEqual(values.name, "Ayesha Siddiqui");
  assert.strictEqual(values.mobile, "9876543210");
  assert.strictEqual(values.pincode, "400050");
  assert.strictEqual(values.address, "12 Hill Road");
  assert.strictEqual(values.country, "India");
  assert.ok(!("email" in values), "email can't be changed here");
  assert.ok(!("pan" in values), "PAN isn't part of the profile");
  assert.deepStrictEqual(PROFILE_FIELDS, ["name", "mobile", "address", "city", "state", "country", "pincode"]);

  const bad = normalizeProfileInput({ name: "A", mobile: "12345", pincode: "000123" }).errors;
  assert.ok(bad.name && bad.mobile && bad.pincode);
});

test("2. The newer of the saved details and the latest donation wins, never email or PAN", () => {
  const donor = { name: "Old", email: "a@b.com", mobile: "9000000000", pan: "ABCDE1234F", city: "Pune" };
  const profile = {
    name: "New",
    mobile: "9876543210",
    city: "",
    email: "x@y.com",
    pan: "ZZZZZ9999Z",
    updatedAt: "2026-06-01T00:00:00.000Z",
  };
  // Saved after the donation: the profile wins, including a field the donor cleared.
  const merged = overlayProfile(donor, profile, "2026-01-01T00:00:00.000Z");
  assert.strictEqual(merged.name, "New");
  assert.strictEqual(merged.mobile, "9876543210");
  assert.strictEqual(merged.city, "", "a cleared field stays cleared");
  assert.strictEqual(merged.email, "a@b.com");
  assert.strictEqual(merged.pan, "ABCDE1234F");
  // A later donation with new details wins over an older profile.
  const later = overlayProfile(donor, profile, "2026-09-01T00:00:00.000Z");
  assert.deepStrictEqual(later, donor);
  assert.deepStrictEqual(overlayProfile(donor, null), donor);
  assert.strictEqual(profileView(null, donor).city, "Pune");
  assert.strictEqual(profileView(profile, donor, "2026-09-01T00:00:00.000Z").city, "Pune", "My details shows the newer details");
  assert.strictEqual(profileView(profile, donor, "2026-01-01T00:00:00.000Z").name, "New");
});

test("2b. Overseas numbers save, and Indian numbers are stored as 10 digits", () => {
  const uae = normalizeProfileInput({ name: "Sara", mobile: "+971 50 123 4567", country: "UAE", pincode: "SW1A 1AA" });
  assert.deepStrictEqual(uae.errors, {});
  assert.strictEqual(uae.values.mobile, "971501234567");
  assert.strictEqual(uae.values.pincode, "SW1A 1AA", "non-Indian postcodes are kept as typed");
  assert.strictEqual(normalizeProfileInput({ name: "Ali", mobile: "0091 98765 43210" }).values.mobile, "9876543210");
  assert.strictEqual(normalizeProfileInput({ name: "Ali", mobile: "098765 43210" }).values.mobile, "9876543210");
  assert.ok(normalizeProfileInput({ name: "Ali", mobile: "1234567890123456" }).errors.mobile, "more than 15 digits is refused");
});

test("2c. Once a donor saves a new mobile, the old one stops identifying them", () => {
  const profile = { mobile: "9876543210", updatedAt: "2026-06-01T00:00:00.000Z" };
  assert.strictEqual(mobileStillValid("9000000000", "9000000000", profile, "2026-01-01T00:00:00.000Z"), false);
  assert.strictEqual(mobileStillValid("+91 98765 43210", "9000000000", profile, "2026-01-01T00:00:00.000Z"), true);
  // A donation made after the profile was saved brings its number back.
  assert.strictEqual(mobileStillValid("9000000000", "9000000000", profile, "2026-09-01T00:00:00.000Z"), true);
  assert.strictEqual(mobileStillValid("9000000000", "9000000000", null, "2026-01-01T00:00:00.000Z"), true);
});

test("3. Mobile numbers match in any format, but only whole numbers", () => {
  assert.ok(sameMobile("+91 98765 43210", "9876543210"));
  assert.ok(sameMobile("09876543210", "919876543210"));
  assert.ok(!sameMobile("43210", "9876543210"));
  assert.ok(!sameMobile("", ""));
});

test("4. The profile is only reachable with the email-code session, for that email", () => {
  const route = source("app/api/public/donor-history/profile/route.js");
  assert.match(route, /if \(!session\) return signedOutResponse\(req\)/g);
  assert.match(route, /DonorProfile\.findOneAndUpdate\(\s*\{ email: session\.email \}/);
  assert.match(route, /Subscriber\.updateOne/);
  assert.ok(!/body\.email/.test(route), "the email always comes from the session");
});

test("5. Saved details are used for the next donation, verified or not", () => {
  const lookup = source("app/api/payment/donor-lookup/route.js");
  assert.match(lookup, /overlayProfile\(donation\?\.donor \|\| \{\}, savedProfile, donation\?\.completedAt \|\| donation\?\.createdAt\)/);
  assert.match(lookup, /DonorProfile\.findOne\(\{ mobile: \{ \$in: mobileVariants \} \}\)\.sort\(\{ updatedAt: -1 \}\)/);
  assert.match(lookup, /if \(!emailMatch \|\| !mobileMatch\)/, "email is still required");
  // Email and mobile alone never return the details: the code is checked first.
  const post = lookup.slice(lookup.indexOf("export async function POST"));
  const mismatch = post.indexOf("if (!emailMatch || !mobileMatch)");
  const codeCheck = post.indexOf("if (!codeEmail)");
  assert.ok(mismatch > 0 && codeCheck > mismatch && post.indexOf("verified: true") > codeCheck);
  assert.match(lookup, /mobileStillValid\(q, donation\?\.donor\?\.mobile, owner/, "a replaced number no longer finds the donor");
  const initiate = source("app/api/payment/initiate/route.js");
  assert.match(initiate, /const linkedProfile = overlayProfile\(linkedDonation\?\.donor \|\| \{\}, savedProfile, donatedAt\)/);
  assert.match(initiate, /mobileStillValid\(lookupMeta\.query, linkedDonation\?\.donor\?\.mobile, savedProfile, donatedAt\)/);
});

test("6. An unverified returning donor's stored details and the PAN never go back to the browser", () => {
  const initiate = source("app/api/payment/initiate/route.js");
  assert.match(initiate, /donorDetailsTyped = false;/);
  assert.match(initiate, /prefill: donorDetailsTyped\s*\?/);
  assert.match(initiate, /notes: \{ orderId \},/);
  assert.ok(!/notes: razorpayOrder\.notes/.test(initiate), "the order notes hold the PAN");
});

test("7. The details form never unsubscribes a donor whose choice it couldn't load", () => {
  const form = source("components/donations/DonorDetailsForm.js");
  assert.match(form, /\.\.\.\(newsletterKnown \? \{ newsletter \} : \{\}\)/);
  assert.match(form, /maxLength: PROFILE_LIMITS\.name/);
});

// ---- Emailed codes (lib/donations/emailCodes.js), with the model stubbed ----

const DonorHistoryOtp = require("../models/DonorHistoryOtp");
const { CODE_PURPOSES, consumeEmailCode, issueEmailCode } = require("../lib/donations/emailCodes.js");
const { OTP_MAX_ATTEMPTS, getHistoryKey } = require("../lib/donations/donorHistoryAuth.js");

// Just enough of MongoDB for the queries emailCodes.js makes.
function stubOtpModel(t) {
  const rows = [];
  const matches = (row, filter) =>
    Object.entries(filter).every(([field, want]) => {
      const value = row[field] ?? null;
      if (want && typeof want === "object" && !(want instanceof Date)) {
        if ("$gt" in want) return value > want.$gt;
        if ("$lt" in want) return value < want.$lt;
        if ("$ne" in want) return value !== want.$ne;
      }
      return value === want;
    });
  const apply = (row, update) => {
    Object.assign(row, update.$set);
    Object.entries(update.$inc || {}).forEach(([field, by]) => (row[field] += by));
  };
  t.mock.method(DonorHistoryOtp, "create", async (doc) => {
    rows.unshift({ attempts: 0, createdAt: new Date(), ...doc });
  });
  t.mock.method(DonorHistoryOtp, "find", (filter) => {
    const query = { sort: () => query, select: () => query, lean: async () => rows.filter((row) => matches(row, filter)) };
    return query;
  });
  t.mock.method(DonorHistoryOtp, "findOneAndUpdate", (filter, update) => ({
    lean: async () => {
      const row = rows.find((item) => matches(item, filter));
      if (row) apply(row, update);
      return row ? { ...row } : null;
    },
  }));
  const updateAll = (limit) => async (filter, update) => {
    const hit = rows.filter((row) => matches(row, filter)).slice(0, limit);
    hit.forEach((row) => apply(row, update));
    return { modifiedCount: hit.length };
  };
  t.mock.method(DonorHistoryOtp, "updateOne", updateAll(1));
  t.mock.method(DonorHistoryOtp, "updateMany", updateAll(Infinity));
  return rows;
}

const codeKey = getHistoryKey({ NEXTAUTH_SECRET: "unit-test-secret" });

async function sendCode(purpose, email = "donor@example.test") {
  let sent = null;
  const result = await issueEmailCode({
    email,
    purpose,
    key: codeKey,
    send: async (message) => {
      sent = message;
      return { delivered: true };
    },
  });
  return { ...result, sent };
}

test("8. A code works once, only for the donor and the page it was sent for", async (t) => {
  const rows = stubOtpModel(t);
  const { status, body, sent } = await sendCode(CODE_PURPOSES.donateForm);
  assert.strictEqual(status, 200);
  assert.match(sent.code, /^\d{6}$/);
  assert.ok(!JSON.stringify([rows, body]).includes(sent.code), "the code is only in the email");
  const check = (extra) =>
    consumeEmailCode({
      challengeId: body.challengeId,
      code: sent.code,
      purpose: CODE_PURPOSES.donateForm,
      key: codeKey,
      email: "donor@example.test",
      ...extra,
    });
  assert.strictEqual(await check({ purpose: CODE_PURPOSES.history }), "", "not for My Donations");
  assert.strictEqual(await check({ email: "someone.else@example.test" }), "", "not for another donor");
  assert.strictEqual(await check({ key: "" }), "");
  assert.strictEqual(await check(), "donor@example.test");
  assert.strictEqual(await check(), "", "used up");
});

test("9. Codes lock after too many wrong tries and expire", async (t) => {
  const rows = stubOtpModel(t);
  const { body, sent } = await sendCode(CODE_PURPOSES.donateForm);
  const args = { challengeId: body.challengeId, purpose: CODE_PURPOSES.donateForm, key: codeKey };
  const wrong = sent.code === "000000" ? "111111" : "000000";
  for (let i = 0; i < OTP_MAX_ATTEMPTS; i += 1) {
    assert.strictEqual(await consumeEmailCode({ ...args, code: wrong }), "");
  }
  assert.strictEqual(await consumeEmailCode({ ...args, code: sent.code }), "", "locked");
  rows[0].attempts = 0;
  rows[0].expiresAt = new Date(Date.now() - 1);
  assert.strictEqual(await consumeEmailCode({ ...args, code: sent.code }), "", "expired");
});

test("10. Asking again within a minute sends nothing new, and a failed email leaves no usable code", async (t) => {
  const rows = stubOtpModel(t);
  const first = await sendCode(CODE_PURPOSES.donateForm);
  const again = await sendCode(CODE_PURPOSES.donateForm);
  assert.strictEqual(again.sent, null);
  assert.strictEqual(again.body.challengeId, first.body.challengeId);
  assert.ok((await sendCode(CODE_PURPOSES.history)).sent, "My Donations has its own wait");

  const failed = await issueEmailCode({
    email: "other@example.test",
    purpose: CODE_PURPOSES.donateForm,
    key: codeKey,
    send: async () => ({ delivered: false, error: "test" }),
  });
  assert.strictEqual(failed.status, 502);
  assert.ok(rows.find((row) => row.email === "other@example.test").invalidatedAt);
});

test("11. The email says what the code is for", () => {
  const template = source("lib/emailTemplates/donorHistoryOtp.js");
  for (const purpose of Object.values(CODE_PURPOSES)) {
    assert.ok(template.includes(`"${purpose}": {`), `${purpose} has its own wording`);
  }
});

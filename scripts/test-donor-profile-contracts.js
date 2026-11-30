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

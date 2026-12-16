/**
 * Contract tests for the Donate Now page changes of 14 Dec 2026:
 * the Zakat / Non-Zakat / Other buttons above the scheme cards, the admin
 * "Non-Zakat only" switch as the one source of truth (page and payment route),
 * the amount locked to the scheme prices, Other Donation at payment, and the
 * desktop donation summary, quantity and amount limits, and the payment
 * route's checks (lib/donations/donationRequest.js). Offline, no database
 * needed. The page itself is covered by e2e/donate-multi-scheme.spec.js.
 *
 * Run with: npm run test:donate-type
 */

const assert = require("assert");
const fs = require("fs");
const path = require("path");

const {
  canChangeQuantity,
  computePurposeAmount,
  DEFAULT_DONATION_TYPE_SELECTOR,
  DONATE_NOW_PURPOSE_AMOUNT_MODES,
  getDefaultDonateNowPurposes,
  getPurposeRuleState,
  getStartingQuantity,
  isSchemeAllowedForCategory,
  isNonZakatOnlyByDefault,
  isSchemeNonZakatOnly,
  isSchemeShownForType,
  MAX_ONLINE_DONATION_AMOUNT,
  MAX_SCHEME_QUANTITY,
  normalizeDonateNowConfig,
  normalizeDonationCategory,
  normalizeDonationTypeSelector,
  pickTypeForSchemes,
} = require("../lib/donateNowConfig");
const {
  resolveDonationCategory,
  verifyDonationRequest,
} = require("../lib/donations/donationRequest");

const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  [PASS] ${name}`);
  } catch (error) {
    failed += 1;
    console.error(`  [FAIL] ${name}`);
    console.error(error);
  }
}

const HCES = "high-cost-education-scholarship";
const purposeById = (purposes, id) => purposes.find((p) => p.id === id);

console.log("=== Donate Now Donation Type and Amount Contract Tests ===");

test("HCES is Non-Zakat only by default, other schemes are not", () => {
  const purposes = getDefaultDonateNowPurposes();
  assert.strictEqual(isSchemeNonZakatOnly(purposeById(purposes, HCES)), true);
  assert.strictEqual(isSchemeNonZakatOnly(purposeById(purposes, "educational-aid")), false);
});

test("the admin switch wins: HCES switched off takes Zakat, another scheme switched on does not", () => {
  const { purposes } = normalizeDonateNowConfig({
    donateNowPurposes: [
      { id: HCES, name: "High Cost Education Scholarship", isNonZakatOnly: false },
      { id: "medical-aid", name: "Medical AID", isNonZakatOnly: true },
    ],
  });
  const hces = purposeById(purposes, HCES);
  const medical = purposeById(purposes, "medical-aid");
  assert.strictEqual(hces.isNonZakatOnly, false);
  assert.deepStrictEqual(hces.allowedDonationTypes, ["Zakat", "Non-Zakat", "Interest Money", "Other"]);
  assert.strictEqual(isSchemeAllowedForCategory(hces, "Zakat"), true);
  assert.strictEqual(medical.isNonZakatOnly, true);
  assert.deepStrictEqual(medical.allowedDonationTypes, ["Non-Zakat"]);
  assert.strictEqual(isSchemeAllowedForCategory(medical, "Zakat"), false);
});

test("payment rule: a Non-Zakat-only scheme takes Non-Zakat or Other; others take every type", () => {
  const purposes = getDefaultDonateNowPurposes();
  const hces = purposeById(purposes, HCES);
  const aid = purposeById(purposes, "educational-aid");
  for (const type of ["Zakat", "Non-Zakat", "Interest Money", "Other"]) {
    const takesHces = type === "Non-Zakat" || type === "Other";
    assert.strictEqual(isSchemeAllowedForCategory(hces, type), takesHces, type);
    assert.strictEqual(isSchemeAllowedForCategory(aid, type), true, type);
  }
  assert.strictEqual(isSchemeAllowedForCategory(hces, ""), true, "no type chosen rules nothing out");
});

test("type buttons: Zakat hides Non-Zakat-only schemes, Non-Zakat shows only those, Other shows all", () => {
  const { purposes } = normalizeDonateNowConfig({});
  const shown = (type) => purposes.filter((p) => isSchemeShownForType(p, type)).map((p) => p.id);
  const all = purposes.map((p) => p.id);
  assert.deepStrictEqual(shown("Zakat"), all.filter((id) => id !== HCES));
  assert.deepStrictEqual(shown("Non-Zakat"), all.filter((id) => id === HCES || id === "other-donation"));
  assert.deepStrictEqual(shown("Other"), all);
  assert.deepStrictEqual(shown("Interest Money"), shown("Zakat"));
});

test("returning donor: the type restored shows every previous scheme and never becomes Zakat by itself", () => {
  const { purposes } = normalizeDonateNowConfig({});
  const hces = purposeById(purposes, HCES);
  const aid = purposeById(purposes, "educational-aid");
  const all = ["Zakat", "Non-Zakat", "Other"];
  const pick = (schemes, previousType, options = all) =>
    pickTypeForSchemes(schemes, { previousType, currentType: "Zakat", options });
  assert.strictEqual(pick([aid], "Zakat"), "Zakat");
  assert.strictEqual(pick([hces], "Non-Zakat"), "Non-Zakat");
  assert.strictEqual(pick([aid], "Non-Zakat"), "Other", "an ordinary scheme isn't under Non-Zakat");
  assert.strictEqual(pick([aid, hces], "Non-Zakat"), "Other");
  assert.strictEqual(pick([aid], "Interest Money"), "Other", "no Interest Money button");
  assert.strictEqual(pick([aid], "Non-Zakat", ["Zakat", "Non-Zakat"]), "Non-Zakat", "not moved to Zakat");
});

test("donation type values are whitelisted", () => {
  assert.strictEqual(normalizeDonationCategory("zakat"), "Zakat");
  assert.strictEqual(normalizeDonationCategory(" Non-Zakat "), "Non-Zakat");
  assert.strictEqual(normalizeDonationCategory("Sadaqah<script>"), "");
});

test("type buttons default to Zakat / Non-Zakat / Other with Zakat selected (as in the mockup)", () => {
  const selector = normalizeDonationTypeSelector(undefined);
  assert.deepStrictEqual(selector, {
    enabled: true,
    options: ["Zakat", "Non-Zakat", "Other"],
    defaultValue: "Zakat",
  });
  assert.deepStrictEqual(DEFAULT_DONATION_TYPE_SELECTOR.options, ["Zakat", "Non-Zakat", "Other"]);
  assert.deepStrictEqual(normalizeDonateNowConfig({}).donationTypeSelector, selector);
});

test("type button settings are cleaned: fixed order, unknown values dropped, default must be a button", () => {
  const selector = normalizeDonationTypeSelector({
    enabled: false,
    options: ["Other", "bogus", "Non-Zakat"],
    defaultValue: "Zakat",
  });
  assert.strictEqual(selector.enabled, false);
  assert.deepStrictEqual(selector.options, ["Non-Zakat", "Other"]);
  assert.strictEqual(selector.defaultValue, "Non-Zakat");
  assert.deepStrictEqual(normalizeDonationTypeSelector({ options: [] }).options, ["Zakat", "Non-Zakat", "Other"]);
});

test("Payroll Giving has a fixed price (the payment route always charged 500 x qty)", () => {
  const payroll = purposeById(getDefaultDonateNowPurposes(), "payroll-giving");
  assert.strictEqual(payroll.amountMode, "fixed");
  assert.strictEqual(payroll.fixedAmount, 500);
  const rules = getPurposeRuleState(payroll, {});
  assert.ok(rules.disabled.has("amount"));
});

test("Other Donation keeps an editable amount even when the admin disabled the Amount field", () => {
  const { purposes, fieldConfig } = normalizeDonateNowConfig({
    donateNowFields: [{ key: "amount", label: "Amount", disabled: true, required: true, active: true }],
  });
  const other = purposeById(purposes, "other-donation");
  const scheme = purposeById(purposes, "educational-aid");
  assert.strictEqual(getPurposeRuleState(other, fieldConfig).disabled.has("amount"), false);
  assert.strictEqual(getPurposeRuleState(scheme, fieldConfig).disabled.has("amount"), true);
});

test("amount: fixed price x quantity, a typed amount only for Other Donation, old saves read as fixed", () => {
  const purposes = getDefaultDonateNowPurposes();
  const aid = purposeById(purposes, "educational-aid");
  assert.strictEqual(computePurposeAmount({ purpose: aid, quantityValue: 3, currentAmount: "1" }), "30000");
  const { purposes: withOther } = normalizeDonateNowConfig({});
  const other = purposeById(withOther, "other-donation");
  assert.strictEqual(computePurposeAmount({ purpose: other, quantityValue: 1, currentAmount: "750" }), "750");
  assert.deepStrictEqual(DONATE_NOW_PURPOSE_AMOUNT_MODES.map((m) => m.value), ["fixed", "custom"]);
  const { purposes: legacy } = normalizeDonateNowConfig({
    donateNowPurposes: [{ id: "payroll-giving", name: "Payroll Giving", amount: 500, amountMode: "fixed_or_custom" }],
  });
  assert.strictEqual(purposeById(legacy, "payroll-giving").amountMode, "fixed");
});

test("the HCES default rule lives in one helper", () => {
  assert.strictEqual(isNonZakatOnlyByDefault({ id: HCES }), true);
  assert.strictEqual(isNonZakatOnlyByDefault({ id: "x", name: "High Cost Education Scholarship" }), true);
  assert.strictEqual(isNonZakatOnlyByDefault({ id: "educational-aid", name: "Educational Aid" }), false);
  // A scheme with no saved switch uses the helper; a saved switch overrides it.
  assert.strictEqual(isSchemeNonZakatOnly({ id: HCES }), true);
  assert.strictEqual(isSchemeNonZakatOnly({ id: HCES, isNonZakatOnly: false }), false);
  const sources = ["lib/donateNowConfig.js", "components/site/DonateNow/EditForm.js", "components/site/DonateNow/DonateNow.js"];
  const ruleShapes = ['=== "high-cost-education-scholarship"', 'includes("high cost education scholarship")'];
  for (const shape of ruleShapes) {
    const copies = sources.reduce((count, file) => count + (read(file).split(shape).length - 1), 0);
    assert.strictEqual(copies, 1, `${shape} is written only inside isNonZakatOnlyByDefault`);
  }
  assert.ok(read("components/site/DonateNow/EditForm.js").includes("isNonZakatOnlyByDefault({ id, name })"));
});

test("quantity: starts at the admin's Default Student Count, fixed at 1 when the donor can't change it", () => {
  const { purposes } = normalizeDonateNowConfig({
    donateNowPurposes: [
      { id: "educational-aid", name: "Educational Aid", amount: 10000, showStudentsCount: true, defaultStudentsCount: 3 },
      { id: "medical-aid", name: "Medical AID", amount: 15000, showStudentsCount: false, defaultStudentsCount: 4 },
      { id: "sewing-machine", name: "Sewing Machine", amount: 9000, showStudentsCount: true, defaultStudentsCount: 500 },
    ],
  });
  const aid = purposeById(purposes, "educational-aid");
  const medical = purposeById(purposes, "medical-aid");
  const sewing = purposeById(purposes, "sewing-machine");
  assert.strictEqual(canChangeQuantity(aid), true);
  assert.strictEqual(getStartingQuantity(aid), 3);
  assert.strictEqual(canChangeQuantity(medical), false);
  assert.strictEqual(getStartingQuantity(medical), 1);
  assert.strictEqual(getStartingQuantity(sewing), MAX_SCHEME_QUANTITY, "capped");
  const other = purposeById(normalizeDonateNowConfig({}).purposes, "other-donation");
  assert.strictEqual(canChangeQuantity(other), false);
});

test("quantity: Amount is price x the cart's quantity, with no hidden minimum", () => {
  const { purposes } = normalizeDonateNowConfig({
    donateNowPurposes: [{ id: "sewing-machine", name: "Sewing Machine", amount: 9000, showStudentsCount: true, defaultStudentsCount: 2 }],
  });
  const sewing = purposeById(purposes, "sewing-machine");
  // The cart can go down to 1 even though the admin's starting quantity is 2.
  assert.strictEqual(computePurposeAmount({ purpose: sewing, quantityValue: 1 }), String(sewing.fixedAmount));
  assert.strictEqual(
    computePurposeAmount({ purpose: sewing, quantityValue: MAX_SCHEME_QUANTITY + 5 }),
    String(sewing.fixedAmount * MAX_SCHEME_QUANTITY),
  );
});

test("quantity: Enable Select Student off hides the quantity field", () => {
  const { purposes, fieldConfig } = normalizeDonateNowConfig({
    donateNowPurposes: [
      { id: "educational-aid", name: "Educational Aid", amount: 10000, showStudentsCount: true },
      { id: "medical-aid", name: "Medical AID", amount: 15000, showStudentsCount: false },
    ],
  });
  const on = getPurposeRuleState(purposeById(purposes, "educational-aid"), fieldConfig);
  const off = getPurposeRuleState(purposeById(purposes, "medical-aid"), fieldConfig);
  assert.strictEqual(off.hidden.has("studentsCount"), true);
  assert.strictEqual(off.required.has("studentsCount"), false);
  assert.strictEqual(on.hidden.has("studentsCount"), false);
});

// ---- Payment route checks (lib/donations/donationRequest.js) ----

const scheme = (schemeId, quantity = 1, extra = {}) => ({ schemeId, quantity, ...extra });

test("payment: donation type comes from donationCategory or the old zakat flags; unknown types are refused", () => {
  assert.deepStrictEqual(resolveDonationCategory({ donationCategory: "Zakat" }), { category: "Zakat" });
  assert.deepStrictEqual(resolveDonationCategory({ donationCategory: "other" }), { category: "Other" });
  assert.deepStrictEqual(resolveDonationCategory({ zakat: "Yes" }), { category: "Zakat" });
  assert.deepStrictEqual(resolveDonationCategory({ interestMoney: "Yes" }), { category: "Interest Money" });
  assert.deepStrictEqual(resolveDonationCategory({}), { category: "Non-Zakat" });
  assert.ok(resolveDonationCategory({ donationCategory: "Sadaqah" }).error);
});

test("payment: Zakat with a Non-Zakat-only scheme is refused, Non-Zakat is charged the built-in price", () => {
  const refused = verifyDonationRequest({ schemes: [scheme(HCES)] }, { category: "Zakat" });
  assert.match(refused.error, /accepts Non-Zakat donations only/);
  assert.ok(verifyDonationRequest({ schemes: [scheme(HCES)] }, { category: "Interest Money" }).error);
  const otherType = verifyDonationRequest({ schemes: [scheme(HCES), scheme("educational-aid")] }, { category: "Other" });
  assert.strictEqual(otherType.error, undefined, "Other takes both kinds of scheme");
  // The Non-Zakat button doesn't show ordinary schemes, but pages with the
  // buttons off and older clients still send them.
  assert.ok(!verifyDonationRequest({ schemes: [scheme("educational-aid")] }, { category: "Non-Zakat" }).error);
  const ok = verifyDonationRequest({ schemes: [scheme(HCES, 2)], amount: 1 }, { category: "Non-Zakat" });
  const hces = purposeById(getDefaultDonateNowPurposes(), HCES);
  assert.strictEqual(ok.amount, hces.fixedAmount * 2, "the amount sent by the page is ignored");
  assert.strictEqual(ok.studentsCount, "2");
});

test("payment: the page's Non-Zakat switch decides (passed in by the route)", () => {
  const pageRule = (s) => s.id === "medical-aid"; // HCES switched off, Medical AID on
  assert.ok(!verifyDonationRequest({ schemes: [scheme(HCES)] }, { category: "Zakat", isNonZakatOnly: pageRule }).error);
  assert.match(
    verifyDonationRequest({ schemes: [scheme("medical-aid")] }, { category: "Zakat", isNonZakatOnly: pageRule }).error,
    /Medical/,
  );
  const route = read("app/api/payment/initiate/route.js");
  assert.ok(route.includes("loadNonZakatRulesForPage(body?.pagePath)"));
  assert.ok(route.includes("isNonZakatOnlyOnPage(nonZakatRules, scheme)"));
  assert.ok(route.includes("verifyDonationRequest(body,"), "the route uses these checks");
});

test("payment: Payroll Giving is 500 x quantity whatever amount is sent", () => {
  const result = verifyDonationRequest(
    { schemes: [scheme("payroll-giving", 2, { amount: 1000, subtotal: 2000 })], amount: 2000 },
    { category: "Zakat" },
  );
  assert.strictEqual(result.amount, 1000);
});

test("payment: several schemes are summed from built-in prices", () => {
  const purposes = getDefaultDonateNowPurposes();
  const result = verifyDonationRequest(
    { schemes: [scheme("educational-aid", 2), scheme("sewing-machine", 1)], amount: 5 },
    { category: "Zakat" },
  );
  const expected = purposeById(purposes, "educational-aid").fixedAmount * 2 + purposeById(purposes, "sewing-machine").fixedAmount;
  assert.strictEqual(result.amount, expected);
  assert.strictEqual(result.schemes.length, 2);
  assert.strictEqual(result.studentsCount, "");
});

test("payment: Other Donation is charged the typed amount and can't be mixed with schemes", () => {
  const ok = verifyDonationRequest({ schemes: [scheme("other-donation")], amount: "1234.567" }, { category: "Other" });
  assert.strictEqual(ok.amount, 1234.57);
  assert.strictEqual(ok.purpose, "Other Donation");
  assert.match(
    verifyDonationRequest({ schemes: [scheme("other-donation"), scheme("educational-aid")], amount: 500 }, { category: "Zakat" }).error,
    /can't be combined/,
  );
  assert.ok(verifyDonationRequest({ schemes: [scheme("other-donation")], amount: 0 }, { category: "Zakat" }).error);
});

test("payment: unknown schemes, quantities outside 1-100 and totals over the limit are refused", () => {
  assert.match(verifyDonationRequest({ schemes: [scheme("made-up")] }, { category: "Zakat" }).error, /Invalid donation scheme/);
  assert.match(verifyDonationRequest({ schemes: [scheme("educational-aid", 0)] }, { category: "Zakat" }).error, /quantity/);
  assert.match(verifyDonationRequest({ schemes: [scheme("educational-aid", "two")] }, { category: "Zakat" }).error, /quantity/);
  assert.ok(!verifyDonationRequest({ schemes: [{ schemeId: "educational-aid" }] }, { category: "Zakat" }).error, "no quantity means 1");
  assert.match(
    verifyDonationRequest({ schemes: [scheme("educational-aid", MAX_SCHEME_QUANTITY + 1)] }, { category: "Zakat" }).error,
    /quantity/,
  );
  assert.ok(!verifyDonationRequest({ schemes: [scheme("educational-aid", MAX_SCHEME_QUANTITY)] }, { category: "Zakat" }).error);
  assert.match(
    verifyDonationRequest({ schemes: [scheme("other-donation")], amount: MAX_ONLINE_DONATION_AMOUNT + 1 }, { category: "Zakat" }).error,
    /limited/,
  );
});

test("payment: older clients without schemes still get the Non-Zakat check", () => {
  assert.ok(verifyDonationRequest({ purpose: "High Cost Education Scholarship", amount: 30000 }, { category: "Zakat" }).error);
  const ok = verifyDonationRequest({ purpose: "Educational Aid", amount: 10000 }, { category: "Zakat" });
  assert.strictEqual(ok.amount, 10000);
  assert.ok(verifyDonationRequest({ amount: 100 }, { category: "Zakat" }).error, "purpose is required");
});

test("page: looked-up donors' schemes are checked against the type when the answer arrives", () => {
  // Hard to reach from a browser test: the donor would have to switch type
  // while the lookup request is in flight.
  const donateNow = read("components/site/DonateNow/DonateNow.js");
  assert.ok(donateNow.includes("donationCategoryRef.current = donationCategory;"));
  assert.strictEqual(donateNow.split("donationCategoryRef.current,").length - 1, 1, "unverified lookup");
  assert.ok(donateNow.includes("const currentType = donationCategoryRef.current;"), "verified restore");
});

test("editor: the Non-Zakat switch saves false when turned off, and quantity is capped", () => {
  const editForm = read("components/site/DonateNow/EditForm.js");
  assert.ok(editForm.includes('typeof purpose.isNonZakatOnly === "boolean"'));
  assert.ok(editForm.includes("donateNowDonationTypeSelector: normalizeDonationTypeSelector({"));
  assert.ok(editForm.includes("max={MAX_SCHEME_QUANTITY}"));
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);

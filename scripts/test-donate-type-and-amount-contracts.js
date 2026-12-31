/**
 * Contract tests for the Donate Now page changes of 14 and 18 Dec 2026:
 * the Zakat / Non-Zakat buttons above the scheme cards, the admin "Zakat
 * Scheme" switch as the one source of truth (page and payment route), one
 * payment covering Zakat and Non-Zakat schemes with a type on each line,
 * Other Amount, the category breakdown,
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
} = require("../lib/donateNowConfig");
const { cartKey, parseCartKey, restorePreviousSchemes, sameCart } = require("../lib/donations/donationCart");
const {
  categoryBreakdown,
  categoryTotalsText,
  donationCategoryLabel,
  joinCategories,
  lineCategory,
} = require("../lib/donations/categoryBreakdown");
const { receiptItems } = require("../lib/donations/receiptPdf");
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

test("the Zakat Scheme switch wins: HCES switched on takes Zakat, another scheme switched off does not", () => {
  const { purposes } = normalizeDonateNowConfig({
    donateNowPurposes: [
      { id: HCES, name: "High Cost Education Scholarship", isZakatScheme: true },
      { id: "medical-aid", name: "Medical AID", isZakatScheme: false },
    ],
  });
  const hces = purposeById(purposes, HCES);
  const medical = purposeById(purposes, "medical-aid");
  assert.strictEqual(hces.isZakatScheme, true);
  assert.strictEqual(hces.isNonZakatOnly, false);
  assert.deepStrictEqual(hces.allowedDonationTypes, ["Zakat", "Non-Zakat", "Interest Money", "Other"]);
  assert.strictEqual(isSchemeAllowedForCategory(hces, "Zakat"), true);
  assert.strictEqual(medical.isZakatScheme, false);
  assert.deepStrictEqual(medical.allowedDonationTypes, ["Non-Zakat"]);
  assert.strictEqual(isSchemeAllowedForCategory(medical, "Zakat"), false);
});

test("pages saved with the older Non-Zakat only switch read as the opposite Zakat Scheme", () => {
  const { purposes } = normalizeDonateNowConfig({
    donateNowPurposes: [
      { id: HCES, name: "High Cost Education Scholarship", isNonZakatOnly: false },
      { id: "medical-aid", name: "Medical AID", isNonZakatOnly: true },
      { id: "ration-support", name: "Ration Kit" },
    ],
  });
  assert.strictEqual(purposeById(purposes, HCES).isZakatScheme, true);
  assert.strictEqual(purposeById(purposes, "medical-aid").isZakatScheme, false);
  assert.strictEqual(purposeById(purposes, "ration-support").isZakatScheme, true);
  // A saved Zakat Scheme value beats a stale Non-Zakat only value.
  assert.strictEqual(isSchemeNonZakatOnly({ isZakatScheme: true, isNonZakatOnly: true }), false);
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

test("type buttons: Zakat shows only Zakat schemes, Non-Zakat and Other show every scheme", () => {
  const { purposes } = normalizeDonateNowConfig({});
  const shown = (type) => purposes.filter((p) => isSchemeShownForType(p, type)).map((p) => p.id);
  const all = purposes.map((p) => p.id);
  assert.deepStrictEqual(shown("Zakat"), all.filter((id) => id !== HCES));
  assert.deepStrictEqual(shown("Non-Zakat"), all);
  assert.deepStrictEqual(shown("Other"), all);
  assert.deepStrictEqual(shown("Interest Money"), shown("Zakat"));
  assert.ok(shown("Zakat").includes("other-donation"), "Other Amount is under every type");
});

test("returning donor: each previous line keeps its type where shown, else Non-Zakat, never Zakat", () => {
  const { purposes } = normalizeDonateNowConfig({});
  const both = { typeSelectorOn: true, options: ["Zakat", "Non-Zakat"] };
  const restore = (lastDonation, rules = both) => restorePreviousSchemes(lastDonation, purposes, rules);

  const mixed = restore({
    donationCategory: "Zakat + Non-Zakat",
    schemes: [
      { schemeId: "educational-aid", quantity: 2, category: "Zakat" },
      { schemeId: HCES, quantity: 1, category: "Non-Zakat" },
    ],
  });
  assert.deepStrictEqual(mixed.cart, { "Zakat|educational-aid": 2, [`Non-Zakat|${HCES}`]: 1 });

  // An older donation: one type for everything. HCES given as Zakat before the
  // switch can't stay Zakat, so it goes under Non-Zakat.
  const old = restore({ donationCategory: "Zakat", schemes: [{ schemeId: "educational-aid" }, { schemeId: HCES }] });
  assert.deepStrictEqual(old.cart, { "Zakat|educational-aid": 1, [`Non-Zakat|${HCES}`]: 1 });

  // Interest Money isn't a button here: under Non-Zakat, not Zakat.
  const interest = restore({ interestMoney: "Yes", schemes: [{ schemeId: "educational-aid" }] });
  assert.deepStrictEqual(interest.cart, { "Non-Zakat|educational-aid": 1 });

  // Only a Zakat button: HCES can't be placed and is reported.
  const zakatOnly = restore({ donationCategory: "Non-Zakat", schemes: [{ schemeId: HCES }] }, {
    typeSelectorOn: true,
    options: ["Zakat"],
  });
  assert.deepStrictEqual(zakatOnly.cart, {});
  assert.deepStrictEqual(zakatOnly.leftOut, ["High Cost Education Scholarship"]);

  // Buttons off: no type on the line.
  const off = restore({ donationCategory: "Zakat", schemes: [{ schemeId: "educational-aid", quantity: 3 }] }, {});
  assert.deepStrictEqual(off.cart, { "|educational-aid": 3 });
  assert.deepStrictEqual(parseCartKey(cartKey("Zakat", "ration-support")), { category: "Zakat", schemeId: "ration-support" });
});

test("donation type values are whitelisted", () => {
  assert.strictEqual(normalizeDonationCategory("zakat"), "Zakat");
  assert.strictEqual(normalizeDonationCategory(" Non-Zakat "), "Non-Zakat");
  assert.strictEqual(normalizeDonationCategory("Sadaqah<script>"), "");
});

test("type buttons default to Zakat / Non-Zakat with Zakat selected", () => {
  const selector = normalizeDonationTypeSelector(undefined);
  assert.deepStrictEqual(selector, {
    enabled: true,
    options: ["Zakat", "Non-Zakat"],
    defaultValue: "Zakat",
  });
  assert.deepStrictEqual(DEFAULT_DONATION_TYPE_SELECTOR.options, ["Zakat", "Non-Zakat"]);
  assert.deepStrictEqual(normalizeDonateNowConfig({}).donationTypeSelector, selector);
  // Pages that saved Other keep it.
  assert.deepStrictEqual(
    normalizeDonationTypeSelector({ options: ["Zakat", "Non-Zakat", "Other"] }).options,
    ["Zakat", "Non-Zakat", "Other"],
  );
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
  assert.deepStrictEqual(normalizeDonationTypeSelector({ options: [] }).options, ["Zakat", "Non-Zakat"]);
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
  assert.match(refused.error, /isn't a Zakat scheme/);
  assert.ok(verifyDonationRequest({ schemes: [scheme(HCES)] }, { category: "Interest Money" }).error);
  const otherType = verifyDonationRequest({ schemes: [scheme(HCES), scheme("educational-aid")] }, { category: "Other" });
  assert.strictEqual(otherType.error, undefined, "Other takes both kinds of scheme");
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
  assert.ok(route.includes("const resolvedCategory = checked.donationCategory;"), "the line types decide");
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

test("payment: Other Amount is charged the amount typed for it, alongside schemes, once per type", () => {
  const ok = verifyDonationRequest({ schemes: [scheme("other-donation")], amount: "1234.567" }, { category: "Other" });
  assert.strictEqual(ok.amount, 1234.57, "older clients send the amount only on the donation");
  assert.strictEqual(ok.purpose, "Other Donation");
  const aid = purposeById(getDefaultDonateNowPurposes(), "educational-aid").fixedAmount;
  const mixed = verifyDonationRequest(
    { schemes: [scheme("other-donation", 1, { amount: 500 }), scheme("educational-aid")], amount: 1 },
    { category: "Zakat" },
  );
  assert.strictEqual(mixed.amount, 500 + aid);
  assert.match(
    verifyDonationRequest({ schemes: [scheme("other-donation"), scheme("educational-aid")], amount: 99999 }, { category: "Zakat" }).error,
    /enter the amount/,
    "the donation total is never taken as the Other Amount",
  );
  assert.match(
    verifyDonationRequest(
      { schemes: [scheme("other-donation", 1, { amount: 5 }), scheme("other-donation", 1, { amount: 6 })] },
      { category: "Zakat" },
    ).error,
    /twice/,
  );
  assert.ok(verifyDonationRequest({ schemes: [scheme("other-donation")], amount: 0 }, { category: "Zakat" }).error);
});

test("payment: one payment covers Zakat and Non-Zakat lines, each checked and recorded with its type", () => {
  const purposes = getDefaultDonateNowPurposes();
  const price = (id) => purposeById(purposes, id).fixedAmount;
  const result = verifyDonationRequest(
    {
      donationCategory: "Zakat",
      schemes: [
        scheme("educational-aid", 2, { category: "Zakat" }),
        scheme(HCES, 1, { category: "Non-Zakat" }),
        scheme("educational-aid", 1, { category: "Non-Zakat" }),
        scheme("other-donation", 1, { category: "Non-Zakat", amount: 700 }),
      ],
    },
    { category: "Zakat" },
  );
  assert.strictEqual(result.error, undefined);
  assert.strictEqual(result.amount, price("educational-aid") * 3 + price(HCES) + 700);
  assert.deepStrictEqual(result.schemes.map((line) => line.category), ["Zakat", "Non-Zakat", "Non-Zakat", "Non-Zakat"]);
  assert.strictEqual(result.donationCategory, "Zakat + Non-Zakat");
  assert.strictEqual(result.zakat, "Yes");
  assert.strictEqual(result.interestMoney, "No");
  assert.match(result.purpose, /\[Zakat\]/);

  // The switch is checked per line, and a line's own type beats the donation's.
  assert.match(
    verifyDonationRequest({ schemes: [scheme(HCES, 1, { category: "Zakat" })] }, { category: "Non-Zakat" }).error,
    /isn't a Zakat scheme/,
  );
  assert.match(
    verifyDonationRequest({ schemes: [scheme("ration-support", 1, { category: "Sadaqah" })] }, { category: "Zakat" }).error,
    /valid donation type/,
  );
  assert.match(
    verifyDonationRequest(
      { schemes: [scheme("ration-support", 1, { category: "Zakat" }), scheme("ration-support", 2, { category: "Zakat" })] },
      { category: "Zakat" },
    ).error,
    /twice/,
  );
  const single = verifyDonationRequest({ schemes: [scheme("ration-support")] }, { category: "Zakat" });
  assert.strictEqual(single.donationCategory, "Zakat", "a line without a type takes the donation's");
  assert.strictEqual(single.schemes[0].category, "Zakat");
});

test("breakdown: schemes grouped by type with totals, for admin, exports, receipts and history", () => {
  const donation = {
    donationCategory: "Zakat + Non-Zakat",
    amount: 62000,
    schemes: [
      { schemeName: "High Cost Education Scholarship", category: "Non-Zakat", amount: 60000, quantity: 1, subtotal: 60000 },
      { schemeName: "Educational Aid", category: "Zakat", amount: 2000, quantity: 1, subtotal: 2000 },
    ],
  };
  const groups = categoryBreakdown(donation);
  assert.deepStrictEqual(groups.map((g) => [g.category, g.total]), [["Zakat", 2000], ["Non-Zakat", 60000]]);
  assert.strictEqual(categoryTotalsText(donation), "Zakat Rs. 2,000; Non-Zakat Rs. 60,000");
  assert.deepStrictEqual(receiptItems(donation).map((item) => item.label), [
    "High Cost Education Scholarship (Non-Zakat)",
    "Educational Aid (Zakat)",
  ]);
  const old = { donationCategory: "Zakat", schemes: [{ schemeName: "Educational Aid", amount: 2000, subtotal: 2000 }] };
  assert.strictEqual(lineCategory(old.schemes[0], old), "Zakat");
  assert.strictEqual(categoryTotalsText(old), "Zakat Rs. 2,000", "exports show it for every donation");
  assert.strictEqual(receiptItems(old)[0].label, "Educational Aid");
  assert.strictEqual(donationCategoryLabel({ zakat: "Yes" }), "Zakat");
  assert.strictEqual(joinCategories(["Non-Zakat", "Zakat", "Zakat"]), "Zakat + Non-Zakat");
  assert.ok(read("lib/donations/exportFiles.js").includes('"Category Breakdown"'));
  assert.ok(read("app/admin/(authenticated)/donations/page.js").includes("categoryBreakdown(viewItem)"));
  assert.ok(read("lib/donations/donorHistoryAuth.js").includes("String(item.category"));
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

test("returning donor: previous schemes replace only a selection the donor hasn't changed", () => {
  assert.strictEqual(sameCart({ "Zakat|a": 1 }, { "Zakat|a": 1 }), true);
  assert.strictEqual(sameCart({ "Zakat|a": 1 }, { "Zakat|a": 2 }), false);
  assert.strictEqual(sameCart({}, { "Zakat|a": 1 }), false, "an emptied selection is a change");
  assert.strictEqual(sameCart({ "Zakat|a": 1, "Zakat|b": 0 }, { "Zakat|a": 1 }), true);
  const donateNow = read("components/site/DonateNow/DonateNow.js");
  assert.ok(donateNow.includes("if (sameCart(current, {})) {"), "previous schemes fill only an empty selection");
  assert.ok(donateNow.includes("Repeat last donation"));
  assert.ok(donateNow.includes("const [selectedSchemes, setSelectedSchemes] = useState({});"), "the page opens with nothing selected");
});

test("page: switching type keeps the donation; lines are keyed by type", () => {
  const donateNow = read("components/site/DonateNow/DonateNow.js");
  assert.ok(donateNow.includes("const key = cartKey(cartCategory, schemeId);"));
  assert.ok(donateNow.includes("category: entry.category || fieldCategory,"), "each line sends its type");
  assert.ok(!donateNow.includes("Removed from your"), "no removal when switching type");
  // Previous schemes come only with the verified answer, never the lookup.
  const lookupStart = donateNow.indexOf("const performLookup = async");
  const lookupEnd = donateNow.indexOf("const verificationRequest = async");
  assert.ok(!donateNow.slice(lookupStart, lookupEnd).includes("applyRestoredSchemes("), "no refill before the code");
  assert.ok(donateNow.includes("applyRestoredSchemes(data.lastDonation);"), "refill after the code");
});

test("editor: the Zakat Scheme switch saves its value, and quantity is capped", () => {
  const editForm = read("components/site/DonateNow/EditForm.js");
  assert.ok(editForm.includes('name: [name, "isZakatScheme"], label: "Zakat Scheme"'));
  assert.ok(editForm.includes('typeof purpose.isZakatScheme === "boolean"'));
  assert.ok(editForm.includes("donateNowDonationTypeSelector: normalizeDonationTypeSelector({"));
  assert.ok(editForm.includes("max={MAX_SCHEME_QUANTITY}"));
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);

const { test, expect } = require("@playwright/test");
const mongoose = require("mongoose");
require("dotenv").config({ path: ".env" });

const DonateNowSubmission = require("../models/DonateNowSubmission");
const DonorHistoryOtp = require("../models/DonorHistoryOtp");
const { CODE_PURPOSES } = require("../lib/donations/emailCodes");
const { generateChallengeId, getHistoryKey, hashOtp } = require("../lib/donations/donorHistoryAuth");

function fieldByLabel(page, label) {
  return page
    .locator("label", { hasText: label })
    .locator("..")
    .locator("input, textarea")
    .first();
}

async function openDonationForm(page, query = "") {
  await page.addInitScript(() => {
    window.localStorage.setItem("mesco_cookie_consent", "accepted");
    window.localStorage.setItem("mesco_push_dismissed_at", String(Date.now()));
  });
  await page.goto(`/donate-now${query}`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1500);

  const donorType = page.locator(
    '.ant-select:has(.ant-select-selection-placeholder:text-is("Select donor type")), .ant-select:has(.ant-select-selection-item)',
  ).first();
  await donorType.scrollIntoViewIfNeeded();
  await expect(donorType).toBeVisible({ timeout: 20_000 });
}

async function selectAntOption(page, placeholder, optionText) {
  const trigger = page
    .locator(
      `.ant-select:has(.ant-select-selection-placeholder:text-is("${placeholder}")), .ant-select:has(.ant-select-selection-item)`,
    )
    .first();
  await trigger.scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  await trigger.locator(".ant-select-selector").click();
  await page.waitForTimeout(500);
  const option = page
    .locator(`.ant-select-dropdown .ant-select-item-option[title="${optionText}"]`)
    .first();
  await option.waitFor({ state: "visible", timeout: 10000 });
  await option.click();
  await page.waitForTimeout(500);
}


function schemeCard(page, title) {
  return page
    .locator("[data-scheme-card]")
    .filter({ has: page.locator("h4", { hasText: new RegExp(`^${title}$`) }) })
    .first();
}

// A type button reads "Zakat", or "Zakat2" with a count of what's added under it.
function typeButton(page, label) {
  return page.locator('[role="group"][aria-label="Type of donation"] button', {
    hasText: new RegExp(`^${label}\\d*$`),
  });
}

async function pickPurpose(page, optionText) {
  const select = page.locator("label:has-text('Purpose of Donation')").locator("..").locator(".ant-select");
  await select.scrollIntoViewIfNeeded();
  await select.locator(".ant-select-selector").click();
  await page.waitForTimeout(500); // the list slides open
  const option = page.locator(`.ant-select-dropdown .ant-select-item-option[title="${optionText}"]`).first();
  const holder = page.locator(".ant-select-dropdown:visible .rc-virtual-list-holder").first();
  for (let i = 0; i < 20 && !(await option.isVisible()); i += 1) {
    await holder.evaluate((el) => el.scrollBy(0, 200));
    await page.waitForTimeout(100);
  }
  await option.click();
}

// Seeds an emailed code for this donor and fakes only the "email me a code"
// answer, so no email goes out; the code itself is checked by the real route.
async function prepareCode(page, email) {
  const challengeId = generateChallengeId();
  await DonorHistoryOtp.create({
    challengeId,
    email,
    purpose: CODE_PURPOSES.donateForm,
    codeHash: hashOtp(challengeId, "123456", getHistoryKey()),
    expiresAt: new Date(Date.now() + 5 * 60_000),
    purgeAt: new Date(Date.now() + 5 * 60_000),
  });
  await page.route("**/api/payment/donor-lookup", async (route) => {
    const body = route.request().postDataJSON() || {};
    if (body.challengeId) return route.continue();
    return route.fulfill({ json: { ok: true, verified: false, codeSent: true, challengeId, message: "We've emailed a 6-digit code.", resendAfterSeconds: 60 } });
  });
  return challengeId;
}

async function verifyWithCode(page, email, mobile) {
  await page.getByLabel("Verification Email").fill(email);
  await page.getByLabel("Verification Mobile").fill(mobile);
  await page.getByRole("button", { name: "Email Me a Code" }).click();
  await page.getByLabel("Verification Code").fill("123456");
  await page.getByRole("button", { name: "Verify & Show My Details" }).click();
  await expect(page.getByLabel("Verification Code")).toHaveCount(0, { timeout: 15000 });
}

// Looks the donor up and returns what the lookup sent the browser.
async function lookUp(page, value) {
  const lookupInput = fieldByLabel(page, "Email / Mobile No.");
  await lookupInput.waitFor({ state: "visible", timeout: 10000 });
  const answer = page.waitForResponse(
    (res) => res.url().includes("/api/payment/donor-lookup?") && res.request().method() === "GET",
  );
  await lookupInput.fill(value);
  await lookupInput.press("Enter");
  const body = await (await answer).json();
  await expect(page.locator("text=Returning donor recognized")).toBeVisible({ timeout: 15000 });
  return body;
}

// The Donate button under the form (the mobile bar has its own).
function donateButton(page) {
  return page.locator("#donate-now-details-section button", { hasText: /^Donate Now$/ });
}

async function clearCart(page) {
  const summary = page.locator('section[aria-label="Your donation"]');
  while ((await summary.locator(".item-remove-btn").count()) > 0) {
    await summary.locator(".item-remove-btn").first().click();
  }
}

test.describe("DonateNow Multiple Scheme Selection and Quantity Management", () => {
  test.beforeAll(async () => {
    await mongoose.connect(process.env.MONGODB_URI);
  });

  test.afterAll(async () => {
    await mongoose.disconnect();
  });

  test("New Donor: Multiple Scheme Selection, Dynamic Quantity, Sync with Student Count & Amount", async ({
    page,
  }) => {
    // 1. Open Donate Now page and scroll to form
    await openDonationForm(page);

    // 2. Verify the scheme cards are rendered: 14 schemes, less High Cost
    // Education Scholarship, which is hidden while Zakat is selected
    const schemeHeadings = page.locator('[role="button"] h4');
    await expect(schemeHeadings.first()).toBeVisible({ timeout: 15000 });
    const count = await schemeHeadings.count();
    expect(count).toBeGreaterThanOrEqual(13);

    // 3. Select New Donor
    await selectAntOption(page, "Select donor type", "New Donor");

    // Let's locate the Education Adoption Scheme card
    const easCard = page
      .locator("[data-scheme-card]")
      .filter({ has: page.locator("h4", { hasText: "Education Adoption Scheme" }) })
      .first();
    await expect(easCard).toBeVisible();

    // Verify it is selected by default (or click to select it)
    const isEasSelected = (await easCard.locator(".qty-controls").count()) > 0;
    if (!isEasSelected) {
      await easCard.click();
    }

    // 4. Verify quantity selector inside the card has default quantity 1
    const easQtyValue = easCard.locator(".qty-value");
    await expect(easQtyValue).toHaveText("1");

    // Verify initial Amount for Education Adoption Scheme (₹30,000)
    const amountInput = fieldByLabel(page, "Amount");
    await expect(amountInput).toHaveValue("30000");

    // 5. Test Plus (+) button: Increase quantity to 2
    const easPlusBtn = easCard.locator(".qty-plus");
    await easPlusBtn.click();
    await expect(easQtyValue).toHaveText("2");
    await expect(amountInput).toHaveValue("60000");

    // Verify Select No. of Student synchronized with quantity 2
    const studentSelect = page
      .locator("label:has-text('Select No. of Student'), label:has-text('Select Student')")
      .locator("..")
      .locator(".ant-select-selection-item");
    if ((await studentSelect.count()) > 0) {
      await expect(studentSelect.first()).toHaveText("2");
    }

    // 6. Test Minus (-) button: Decrease quantity back to 1
    const easMinusBtn = easCard.locator(".qty-minus");
    await easMinusBtn.click();
    await expect(easQtyValue).toHaveText("1");
    await expect(amountInput).toHaveValue("30000");

    // 7. Test Minus (-) boundary: Quantity must never go below 1
    expect(await easMinusBtn.isDisabled()).toBe(true);

    // 8. Select multiple schemes: Click "Sewing Machine Sponsorship" card
    const sewingCard = page
      .locator("[data-scheme-card]")
      .filter({ has: page.locator("h4", { hasText: "Sewing Machine Sponsorship" }) })
      .first();
    await expect(sewingCard).toBeVisible();
    await sewingCard.click();

    // Both cards must be selected with their quantity controls
    await expect(easCard.locator(".qty-controls")).toBeVisible();
    await expect(sewingCard.locator(".qty-controls")).toBeVisible();
    await expect(sewingCard.locator(".qty-value")).toHaveText("1");

    // Total Amount: Education Adoption (30000 x 1) + Sewing Machine (9000 x 1) = 39000
    await expect(amountInput).toHaveValue("39000");

    // 9. When MULTIPLE schemes are selected the Amount box stays locked, the
    // Purpose and quantity fields are hidden, and the "Your donation" summary
    // above the Donate button lists both schemes.
    await expect(amountInput).toBeDisabled();
    const purposeLabel = page.locator("label:has-text('Purpose of Donation')");
    await expect(purposeLabel).toHaveCount(0);
    const summary = page.locator('section[aria-label="Your donation"]');
    await expect(summary).toBeVisible();
    await expect(summary.locator(".item-title")).toHaveText([
      "Education Adoption Scheme",
      "Sewing Machine Sponsorship",
    ]);
    await expect(summary.locator(".summary-total")).toContainText("39,000");

    // 10. Increase quantity on the second card independently
    const sewingPlusBtn = sewingCard.locator(".qty-plus");
    await sewingPlusBtn.click();
    await expect(sewingCard.locator(".qty-value")).toHaveText("2");
    // New total: (30000 x 1) + (9000 x 2) = 48000
    await expect(amountInput).toHaveValue("48000");

    // 11. Deselect the first scheme (Education Adoption Scheme)
    await easCard.click();
    await expect(easCard.locator(".qty-controls")).toHaveCount(0);

    // Now only ONE scheme is selected ("Sewing Machine Sponsorship" with qty 2)
    // and the Purpose field is back.
    await expect(purposeLabel).toHaveCount(1);
    await expect(amountInput).toHaveValue("18000");
    await expect(amountInput).toBeDisabled();

    // 12. Deselect the remaining scheme
    await sewingCard.click();
    await expect(sewingCard.locator(".qty-controls")).toHaveCount(0);
    // Amount is cleared
    await expect(amountInput).toHaveValue("");
  });

  test("Existing Donor: Restore previously selected schemes and quantities upon verification", async ({
    page,
  }) => {
    // 1. Seed a historical donation record for an existing donor
    const stamp = Date.now();
    const testEmail = `donor.multi.${stamp}@example.com`;
    const testMobile = `98${String(stamp).slice(-8)}`;

    const seededDoc = await DonateNowSubmission.create({
      orderId: `DON_E2E_MULTI_${stamp}`,
      amount: 153000,
      currency: "INR",
      purpose: "Education Adoption Scheme (Qty: 2), Sewing Machine Sponsorship (Qty: 1), Ration Support (Qty: 3)",
      schemes: [
        {
          schemeId: "education-adoption-scheme",
          schemeName: "Education Adoption Scheme",
          amount: 30000,
          quantity: 2,
          subtotal: 60000,
        },
        {
          schemeId: "sewing-machine",
          schemeName: "Sewing Machine Sponsorship",
          amount: 9000,
          quantity: 1,
          subtotal: 9000,
        },
        {
          schemeId: "ration-support",
          schemeName: "Ration Support",
          amount: 28000,
          quantity: 3,
          subtotal: 84000,
        },
      ],
      donor: {
        name: "Historical Multi Donor",
        email: testEmail,
        mobile: testMobile,
        pan: "ABCDE1234F",
        address: "123 Marine Drive",
        city: "Mumbai",
        state: "Maharashtra",
        country: "India",
        pincode: "400001",
      },
      source: "DonateNow",
      donorType: "new",
      status: "success",
    });

    const challengeId = await prepareCode(page, testEmail);
    try {
      // 2. Open Donate Now page and select Existing Donor
      await openDonationForm(page);
      await selectAntOption(page, "Select donor type", "Existing Donor");
      await page.waitForTimeout(500);

      // 3. Lookup donor via email: nothing about past donations yet, in the
      // answer or on the page.
      const answer = await lookUp(page, testEmail);
      expect(answer.lastDonation).toBeUndefined();
      expect(answer.matchedSubmissionId).toBeUndefined();
      expect(answer.matchedStatus).toBeUndefined();
      expect(JSON.stringify(answer)).not.toContain(String(seededDoc._id));
      await expect(page.getByText("Last donation:")).toHaveCount(0);
      await expect(schemeCard(page, "Education Adoption Scheme").locator("[aria-pressed]")).toHaveAttribute("aria-pressed", "false");
      await expect(fieldByLabel(page, "Amount")).toHaveValue("");

      // 4. After the code, the previous schemes and quantities come back.
      await verifyWithCode(page, testEmail, testMobile);
      await expect(page.getByText("Last donation:")).toBeVisible();
      const easCard = page
        .locator("[data-scheme-card]")
        .filter({ has: page.locator("h4", { hasText: "Education Adoption Scheme" }) })
        .first();
      const sewingCard = page
        .locator("[data-scheme-card]")
        .filter({ has: page.locator("h4", { hasText: "Sewing Machine Sponsorship" }) })
        .first();
      const rationCard = page
        .locator("[data-scheme-card]")
        .filter({ has: page.locator("h4", { hasText: "Ration Support" }) })
        .first();

      // All 3 cards must be selected with their respective quantities:
      // Education Adoption: 2
      // Sewing Machine: 1
      // Ration Support: 3
      await expect(easCard.locator(".qty-value")).toHaveText("2", { timeout: 10000 });
      // A donation saved without a type comes back under Non-Zakat, never Zakat.
      await expect(typeButton(page, "Non-Zakat")).toHaveAttribute("aria-pressed", "true");
      await expect(sewingCard.locator(".qty-value")).toHaveText("1");
      await expect(rationCard.locator(".qty-value")).toHaveText("3");

      // Verify unselected cards do not have quantity controls
      const educationalAidCard = page
        .locator("[data-scheme-card]")
        .filter({ has: page.locator("h4", { hasText: "Educational Aid" }) })
        .first();
      await expect(educationalAidCard.locator(".qty-controls")).toHaveCount(0);

      // Verify total calculated amount: (30000 x 2) + (9000 x 1) + (28000 x 3) = 153,000
      const amountInput = fieldByLabel(page, "Amount");
      await expect(amountInput).toHaveValue("153000");

      // 5. Existing donor modifies quantities
      // Increase Sewing Machine Sponsorship quantity from 1 to 2
      const sewingPlusBtn = sewingCard.locator(".qty-plus");
      await sewingPlusBtn.click();
      await expect(sewingCard.locator(".qty-value")).toHaveText("2");
      // Amount updates to 153000 + 9000 = 162000
      await expect(amountInput).toHaveValue("162000");

      // 6. Deselect Ration Support
      await rationCard.click();
      await expect(rationCard.locator(".qty-controls")).toHaveCount(0);
      // Amount updates to 162000 - 84000 = 78000
      await expect(amountInput).toHaveValue("78000");
    } finally {
      // Clean up seeded document
      await DonateNowSubmission.deleteOne({ _id: seededDoc._id });
      await DonorHistoryOtp.deleteOne({ challengeId });
    }
  });

  test("Existing Donor: a selection the donor made is kept after the code, and the last donation is offered", async ({
    page,
  }) => {
    const stamp = Date.now();
    const testMobile = `97${String(stamp).slice(-8)}`;
    const seeded = await DonateNowSubmission.create({
      orderId: `DON_E2E_KEEP_${stamp}`,
      amount: 30000,
      currency: "INR",
      purpose: "Education Adoption Scheme",
      schemes: [
        { schemeId: "education-adoption-scheme", schemeName: "Education Adoption Scheme", amount: 30000, quantity: 1, subtotal: 30000 },
      ],
      donor: { name: "Keep Selection Donor", email: `donor.keep.${stamp}@example.com`, mobile: testMobile, country: "India" },
      source: "DonateNow",
      donorType: "new",
      status: "success",
    });
    const testEmail = `donor.keep.${stamp}@example.com`;
    const challengeId = await prepareCode(page, testEmail);

    try {
      await openDonationForm(page);
      // The donor picks a scheme before saying they've given before.
      await schemeCard(page, "Medical AID").click();
      await selectAntOption(page, "Select donor type", "Existing Donor");
      await lookUp(page, testMobile);
      await expect(page.getByText("Last time you gave to")).toHaveCount(0);
      await verifyWithCode(page, testEmail, testMobile);

      const eas = schemeCard(page, "Education Adoption Scheme");
      await expect(eas.locator("[aria-pressed]")).toHaveAttribute("aria-pressed", "false");
      await expect(schemeCard(page, "Medical AID").locator("[aria-pressed]")).toHaveAttribute("aria-pressed", "true");

      const repeat = page.getByRole("button", { name: "Repeat last donation" });
      await expect(page.getByText("Last time you gave to")).toContainText("Education Adoption Scheme");
      await repeat.click();
      await expect(eas.locator("[aria-pressed]")).toHaveAttribute("aria-pressed", "true");
      await expect(fieldByLabel(page, "Amount")).toHaveValue("30000");
      await expect(repeat).toHaveCount(0);
    } finally {
      await DonateNowSubmission.deleteOne({ _id: seeded._id });
      await DonorHistoryOtp.deleteOne({ challengeId });
    }
  });

  test("Existing Donor: full details show only after the emailed code is checked", async ({ page }) => {
    const stamp = Date.now();
    const email = `donor.code.${stamp}@example.com`;
    const mobile = `97${String(stamp).slice(-8)}`;
    const challengeId = generateChallengeId();
    const seeded = await DonateNowSubmission.create({
      orderId: `DON_E2E_CODE_${stamp}`,
      amount: 9000,
      currency: "INR",
      purpose: "Sewing Machine Sponsorship",
      donationCategory: "Zakat",
      schemes: [{ schemeId: "sewing-machine", schemeName: "Sewing Machine Sponsorship", amount: 9000, quantity: 1, subtotal: 9000 }],
      donor: { name: "Code Test Donor", email, mobile, pan: "ABCDE1234F", address: "123 Marine Drive", city: "Mumbai", state: "Maharashtra", country: "India", pincode: "400001" },
      source: "DonateNow",
      donorType: "new",
      status: "success",
    });
    // The code is seeded and only the "email me a code" answer is faked, so no
    // email goes out; the code itself is checked by the real route.
    await DonorHistoryOtp.create({
      challengeId,
      email,
      purpose: CODE_PURPOSES.donateForm,
      codeHash: hashOtp(challengeId, "123456", getHistoryKey()),
      expiresAt: new Date(Date.now() + 5 * 60_000),
      purgeAt: new Date(Date.now() + 5 * 60_000),
    });
    await page.route("**/api/payment/donor-lookup", async (route) => {
      const body = route.request().postDataJSON() || {};
      if (body.challengeId) return route.continue();
      return route.fulfill({ json: { ok: true, verified: false, codeSent: true, challengeId, message: "We've emailed a 6-digit code.", resendAfterSeconds: 60 } });
    });

    try {
      await openDonationForm(page);
      await selectAntOption(page, "Select donor type", "Existing Donor");
      const lookupInput = fieldByLabel(page, "Email / Mobile No.");
      await lookupInput.fill(email);
      await lookupInput.press("Enter");
      const name = fieldByLabel(page, "Full Name");
      await expect(name).toHaveValue(/\*/);
      await expect(page.getByText("Last donation:")).toHaveCount(0);
      await expect(schemeCard(page, "Sewing Machine Sponsorship").locator("[aria-pressed]")).toHaveAttribute("aria-pressed", "false");

      await expect(page.getByLabel("Verification Code")).toHaveCount(0);
      await page.getByLabel("Verification Email").fill(email);
      await page.getByLabel("Verification Mobile").fill(mobile);
      await page.getByRole("button", { name: "Email Me a Code" }).click();

      const code = page.getByLabel("Verification Code");
      await expect(code).toBeFocused();
      await expect(name).toHaveValue(/\*/);
      await expect(page.getByRole("button", { name: /Resend code in/ })).toBeDisabled();

      await code.fill("654321");
      await page.getByRole("button", { name: "Verify & Show My Details" }).click();
      await expect(page.getByText("That code is incorrect or has expired")).toBeVisible();
      await expect(name).toHaveValue(/\*/);

      // A scheme picked while waiting for the code is kept.
      await schemeCard(page, "Medical AID").click();
      await code.fill("123456");
      await code.press("Enter");
      await expect(name).toHaveValue("Code Test Donor");
      await expect(fieldByLabel(page, "PAN")).toHaveValue("ABCDE1234F");
      await expect(page.getByLabel("Verification Code")).toHaveCount(0);
      await expect(page.locator('section[aria-label="Your donation"] .item-title')).toHaveText(["Medical AID"]);
      await expect(page.getByText("Last time you gave to")).toContainText("Sewing Machine Sponsorship");
    } finally {
      await DonateNowSubmission.deleteOne({ _id: seeded._id });
      await DonorHistoryOtp.deleteOne({ challengeId });
    }
  });

  test("Donation type buttons: Zakat shows Zakat schemes, Non-Zakat shows all, and one donation holds both", async ({
    page,
  }) => {
    await openDonationForm(page);
    await selectAntOption(page, "Select donor type", "New Donor");
    const hces = schemeCard(page, "High Cost Education Scholarship");
    const sewing = schemeCard(page, "Sewing Machine Sponsorship");

    // Zakat is selected when the page opens and HCES (Zakat Scheme off by
    // default) isn't offered.
    await expect(typeButton(page, "Zakat")).toHaveAttribute("aria-pressed", "true");
    await expect(hces).toHaveCount(0);
    await expect(page.locator("label:has-text('Donation Category')")).toHaveCount(0);
    await expect(typeButton(page, "Other")).toHaveCount(0);

    const cards = page.locator('[role="button"] h4');
    const zakatCards = await cards.count();
    const summary = page.locator('section[aria-label="Your donation"]');
    await clearCart(page);

    await sewing.click();
    await expect(typeButton(page, "Zakat")).toHaveText("Zakat1");

    // Non-Zakat shows every scheme; switching keeps the Zakat line.
    await typeButton(page, "Non-Zakat").click();
    await expect(cards).toHaveCount(zakatCards + 1);
    await expect(sewing.locator("[aria-pressed]")).toHaveAttribute("aria-pressed", "false");
    await hces.click();
    await sewing.click();
    await expect(typeButton(page, "Non-Zakat")).toHaveText("Non-Zakat2");

    // The summary lists each type with its own total, then the whole.
    const groups = summary.locator('[aria-label$=" schemes"]');
    await expect(groups).toHaveCount(2);
    await expect(groups.nth(0).locator(".group-name")).toHaveText("Zakat");
    await expect(groups.nth(0).locator(".item-title")).toHaveText(["Sewing Machine Sponsorship"]);
    await expect(groups.nth(0).locator(".group-total")).toContainText("9,000");
    await expect(groups.nth(1).locator(".group-name")).toHaveText("Non-Zakat");
    await expect(groups.nth(1).locator(".item-title")).toHaveText([
      "High Cost Education Scholarship",
      "Sewing Machine Sponsorship",
    ]);
    await expect(summary).toContainText("Zakat + Non-Zakat");
    await expect(fieldByLabel(page, "Amount")).toHaveValue(String(9000 + 60000 + 9000));

    // Back on Zakat: the card shows its Zakat line, HCES stays in the donation.
    await typeButton(page, "Zakat").click();
    await expect(sewing.locator("[aria-pressed]")).toHaveAttribute("aria-pressed", "true");
    await expect(hces).toHaveCount(0);
    await expect(summary.locator(".item-title")).toHaveCount(3);
  });

  test("Other Amount: a card under every type with its own typed amount, alongside schemes", async ({
    page,
  }) => {
    await openDonationForm(page);
    await selectAntOption(page, "Select donor type", "New Donor");
    await clearCart(page);
    const amountInput = fieldByLabel(page, "Amount");
    const summary = page.locator('section[aria-label="Your donation"]');
    const other = schemeCard(page, "Other Amount");

    // Nothing selected: Amount waits for a scheme.
    await expect(amountInput).toHaveValue("");
    await expect(amountInput).toBeDisabled();

    // Alone, it can be typed on the card or in the Amount field.
    await other.click();
    await other.locator("input").fill("750");
    await expect(amountInput).toBeEnabled();
    await expect(amountInput).toHaveValue("750");
    await amountInput.fill("800");
    await expect(other.locator("input")).toHaveValue("800");
    await expect(summary.locator(".item-qty-controls")).toHaveCount(0);

    // With a scheme, both stay and the Amount is the total.
    await schemeCard(page, "Medical AID").click();
    await expect(summary.locator(".item-title")).toHaveText(["Other Amount", "Medical AID"]);
    await expect(amountInput).toHaveValue("15800");
    await expect(amountInput).toBeDisabled();

    // A second Other Amount under Non-Zakat has its own amount.
    await typeButton(page, "Non-Zakat").click();
    await expect(other.locator("[aria-pressed]")).toHaveAttribute("aria-pressed", "false");
    await other.click();
    await expect(page.getByRole("button", { name: /Donate Now/ }).first()).toBeVisible();
    await page.getByRole("button", { name: /Donate Now/ }).first().click();
    await expect(page.locator("[data-donate-error]").first()).toContainText(
      "Please enter the amount for Other Amount (Non-Zakat).",
    );
    await other.locator("input").fill("200");
    await expect(amountInput).toHaveValue("16000");
  });

  test("Purpose list: another scheme keeps the donation's type and quantity", async ({ page }) => {
    await openDonationForm(page);
    await selectAntOption(page, "Select donor type", "New Donor");
    await clearCart(page);
    const summary = page.locator('section[aria-label="Your donation"]');
    await schemeCard(page, "Sewing Machine Sponsorship").click();
    await summary.getByRole("button", { name: /increase/i }).first().click();
    await typeButton(page, "Non-Zakat").click();

    // The line is Zakat, though the cards now show Non-Zakat.
    await pickPurpose(page, "Educate An Orphan");
    await expect(typeButton(page, "Zakat")).toHaveText("Zakat1");
    await expect(typeButton(page, "Non-Zakat")).toHaveText("Non-Zakat");
    await expect(summary).toContainText("Educate An Orphan");
    await expect(summary.locator(".qty-value").first()).toHaveText("2");
  });

  test("Failed Donate: the cursor goes to the first mistake, and messages leave with their cause", async ({ page }) => {
    await openDonationForm(page);
    await clearCart(page);
    await selectAntOption(page, "Select donor type", "New Donor");
    const donate = page.getByRole("button", { name: /^donate now/i }).last();
    await schemeCard(page, "Sewing Machine Sponsorship").click();
    await schemeCard(page, "Other Amount").click();
    await donate.click();
    const typed = page.locator("[data-other-amount] input");
    await expect(typed).toBeFocused();
    await expect(typed).toHaveAttribute("aria-invalid", "true");
    await expect(page.locator("[data-other-amount]")).toContainText("Please enter the amount for Other Amount");
    await schemeCard(page, "Other Amount").locator("[aria-pressed]").click();
    await expect(page.getByText("Please enter the amount for Other Amount")).toHaveCount(0);

    await expect(page.locator('[aria-invalid="true"]').first()).toBeVisible();
    await selectAntOption(page, "New Donor", "Existing Donor");
    await expect(page.locator('[aria-invalid="true"]')).toHaveCount(0);
  });

  test("Quantity: the + button stops at the per-scheme limit", async ({ page }) => {
    await openDonationForm(page);
    await clearCart(page);
    const card = schemeCard(page, "Sewing Machine Sponsorship");
    await card.click();
    const plus = card.locator(".qty-plus");
    for (let i = 1; i < 100; i += 1) await plus.click();
    await expect(card.locator(".qty-value")).toHaveText("100");
    await expect(plus).toBeDisabled();
  });

  test("Keyboard: Enter chooses a scheme, and Enter or Space on + changes only the quantity", async ({ page }) => {
    await openDonationForm(page);
    await clearCart(page);
    const card = schemeCard(page, "Sewing Machine Sponsorship");
    const choice = card.locator("[aria-pressed]");
    await choice.focus();
    await page.keyboard.press("Enter");
    await expect(choice).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Tab");
    await expect(card.locator(".qty-plus")).toBeFocused();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Space");
    await expect(card.locator(".qty-value")).toHaveText("3");
    await expect(choice).toHaveAttribute("aria-pressed", "true");
  });

  test("Mobile: notices show above the sticky donation bar", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    // Coming back from a failed payment shows a notice; picking a scheme puts
    // the sticky donation bar on screen.
    await openDonationForm(page, "?donation=failed&order=TEST123&status=failed");
    await schemeCard(page, "Medical AID").click();

    const notice = page.locator(".ant-notification-notice").first();
    await expect(notice).toBeVisible();
    const bar = page.locator('aside[aria-label="Your donation"]');
    await expect(bar).toBeVisible();
    const noticeBox = await notice.boundingBox();
    const barBox = await bar.boundingBox();
    expect(noticeBox.y + noticeBox.height).toBeLessThanOrEqual(barBox.y + 1);
  });
  test("Opening: nothing selected, each scheme has an icon, and desktop Donate says what's missing", async ({ page }) => {
    await openDonationForm(page);
    await expect(page.locator('[role="button"][aria-pressed="true"]')).toHaveCount(0);
    await expect(page.locator('section[aria-label="Your donation"]')).toHaveCount(0);
    await expect(fieldByLabel(page, "Amount")).toHaveCount(0);

    // A real icon on every card, not the old placeholder circle.
    const cards = page.locator("[data-scheme-card]");
    const cardCount = await cards.count();
    expect(cardCount).toBeGreaterThanOrEqual(13);
    await expect(cards.locator("span[aria-hidden='true'] .anticon, img")).toHaveCount(cardCount);

    // The Donate button isn't greyed out: clicking it explains.
    await schemeCard(page, "Medical AID").click();
    const donate = donateButton(page);
    await expect(donate).toBeEnabled();
    await donate.click();
    await expect(page.getByText("Please select donor type")).toBeVisible();
    // The dropdown is marked too, and points at its error.
    const donorType = page.getByLabel("Donor Type");
    await expect(donorType).toHaveAttribute("aria-invalid", "true");
    const describedBy = await donorType.getAttribute("aria-describedby");
    await expect(page.locator(`[id="${describedBy}"]`)).toHaveText("Please select donor type");
  });

  test("Existing Donor: if verification runs out before paying, verifying again keeps the edits", async ({ page }) => {
    const stamp = Date.now();
    const email = `donor.reverify.${stamp}@example.com`;
    const mobile = `96${String(stamp).slice(-8)}`;
    const seeded = await DonateNowSubmission.create({
      orderId: `DON_E2E_REVERIFY_${stamp}`,
      amount: 9000,
      currency: "INR",
      purpose: "Sewing Machine Sponsorship",
      donationCategory: "Zakat",
      schemes: [{ schemeId: "sewing-machine", schemeName: "Sewing Machine Sponsorship", amount: 9000, quantity: 1, subtotal: 9000 }],
      donor: { name: "Reverify Donor", email, mobile, address: "12 Marine Drive", city: "Mumbai", state: "Maharashtra", country: "India", pincode: "400001" },
      source: "DonateNow",
      donorType: "new",
      status: "success",
    });
    const firstCode = await prepareCode(page, email);
    let secondCode = "";
    let expiredOnce = false;
    await page.route("**/api/payment/initiate", (route) => {
      if (expiredOnce) return route.abort();
      expiredOnce = true;
      return route.fulfill({
        status: 401,
        json: { error: "Your verification has expired. Please verify again with an emailed code, or donate with the details we have on file.", code: "VERIFICATION_EXPIRED" },
      });
    });

    try {
      await openDonationForm(page);
      await selectAntOption(page, "Select donor type", "Existing Donor");
      await lookUp(page, email);
      await verifyWithCode(page, email, mobile);
      const name = fieldByLabel(page, "Full Name");
      await expect(name).toHaveValue("Reverify Donor");
      await name.fill("Reverify Donor Edited");

      await donateButton(page).click();
      await expect(page.getByText("Verify Again to Keep Your Changes")).toBeVisible();
      await expect(name).toHaveValue("Reverify Donor Edited");

      secondCode = await prepareCode(page, email);
      await verifyWithCode(page, email, mobile);
      await expect(name).toHaveValue("Reverify Donor Edited");
      await expect(page.locator('section[aria-label="Your donation"] .item-title')).toHaveText(["Sewing Machine Sponsorship"]);
    } finally {
      await DonateNowSubmission.deleteOne({ _id: seeded._id });
      await DonorHistoryOtp.deleteMany({ challengeId: { $in: [firstCode, secondCode].filter(Boolean) } });
    }
  });

  test("Form checks: wrong mobile, pincode and city are refused and tied to their fields", async ({ page }) => {
    let paymentRequests = 0;
    await page.route("**/api/payment/initiate", (route) => {
      paymentRequests += 1;
      return route.abort();
    });
    await openDonationForm(page);
    await schemeCard(page, "Medical AID").click();
    await selectAntOption(page, "Select donor type", "New Donor");
    await fieldByLabel(page, "Full Name").fill("Asha Khan");
    await fieldByLabel(page, "Email ID").fill("asha@example.com");
    const mobile = fieldByLabel(page, "Mobile No.");
    const pincode = fieldByLabel(page, "Pincode");
    const city = fieldByLabel(page, "City");
    await mobile.fill("0000000000");
    await pincode.fill("00000");
    await city.fill("123");
    const address = fieldByLabel(page, "Address");
    if (await address.count()) await address.fill("12 Marine Drive");
    await donateButton(page).click();

    const expectations = [
      [mobile, "Please enter a valid 10-digit mobile number starting with 6, 7, 8 or 9"],
      [pincode, "Please enter a valid 6-digit pincode (it can't start with 0)"],
      [city, "Please enter a city name without numbers"],
    ];
    for (const [field, message] of expectations) {
      await expect(field).toHaveAttribute("aria-invalid", "true");
      const describedBy = await field.getAttribute("aria-describedby");
      await expect(page.locator(`[id="${describedBy}"]`)).toHaveText(message);
    }
    // The label points at its field.
    await expect(page.getByLabel("Mobile No.")).toHaveValue("0000000000");
    expect(paymentRequests).toBe(0);

    // Fixed values clear the marks.
    await mobile.fill("9876543210");
    await pincode.fill("400001");
    await city.fill("Mumbai");
    await donateButton(page).click();
    await expect(mobile).not.toHaveAttribute("aria-invalid", "true");
    await expect(city).not.toHaveAttribute("aria-invalid", "true");

    // Phones fill the mobile in with +91; it has to end up as the same number.
    await mobile.fill("");
    await mobile.pressSequentially("+91 98765 43210", { delay: 20 });
    await expect(mobile).toHaveValue("9876543210");
    // A longer number is refused, not cut to 10 digits that look real.
    await mobile.fill("");
    await mobile.pressSequentially("+971 50 123 4567", { delay: 20 });
    await expect(mobile).toHaveValue("971501234567");
    await donateButton(page).click();
    await expect(mobile).toHaveAttribute("aria-invalid", "true");
  });

  test("Amount limit: shown while typing, before Donate is clicked", async ({ page }) => {
    await openDonationForm(page);
    const other = schemeCard(page, "Other Amount");
    await other.click();
    await other.locator("input").fill("999999999999");
    await expect(page.locator("[data-donate-error]").filter({ hasText: "Online donations are limited to" })).toBeVisible();
    await expect(page.locator('section[aria-label="Your donation"]')).toContainText("Online donations are limited to");
    await other.locator("input").fill("5000");
    await expect(page.getByText("Online donations are limited to")).toHaveCount(0);
  });

  test("Mobile: cookie banner comes first, then the notifications popup clears the donation bar", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    // Headless Chromium answers "denied"; a first-time visitor hasn't decided.
    await page.addInitScript(() => {
      if (window.Notification) Object.defineProperty(Notification, "permission", { get: () => "default" });
    });
    await page.goto("/donate-now", { waitUntil: "domcontentloaded" });
    const pushSupported = await page.evaluate(
      () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window,
    );
    test.skip(!pushSupported, "this browser can't show the notifications popup");

    const banner = page.locator(".mesco-cookie-banner");
    const card = page.locator(".mesco-push-card");
    await expect(banner).toBeVisible({ timeout: 15000 });
    await page.waitForTimeout(2500);
    await expect(card).toHaveCount(0);

    await banner.getByRole("button", { name: "Accept All" }).click();
    await expect(card).toBeVisible({ timeout: 10000 });

    // With the donation bar up and the page scrolled (scroll-to-top button
    // showing), every button on the popup can still be tapped.
    await schemeCard(page, "Medical AID").click();
    await expect(page.locator('aside[aria-label="Your donation"]')).toBeVisible();
    await page.mouse.wheel(0, 1500);
    await page.waitForTimeout(800);
    for (const target of [
      card.getByRole("button", { name: /Not Now/ }),
      card.getByRole("button", { name: /Enable Alerts/ }),
      card.locator(".mesco-push-close-btn"),
    ]) {
      const box = await target.boundingBox();
      expect(box, "button on screen").toBeTruthy();
      const onTop = await target.evaluate((el, point) => {
        const hit = document.elementFromPoint(point.x, point.y);
        return Boolean(hit && (hit === el || el.contains(hit)));
      }, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
      expect(onTop).toBe(true);
    }
    await card.getByRole("button", { name: /Not Now/ }).click();
    await expect(card).toHaveCount(0);
  });
});

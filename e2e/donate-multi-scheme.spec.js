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

async function openDonationForm(page) {
  await page.addInitScript(() => {
    window.localStorage.setItem("mesco_cookie_consent", "accepted");
    window.localStorage.setItem("mesco_push_dismissed_at", String(Date.now()));
  });
  await page.goto("/donate-now", { waitUntil: "domcontentloaded" });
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
    .locator('[role="button"]')
    .filter({ has: page.locator("h4", { hasText: new RegExp(`^${title}$`) }) })
    .first();
}

function typeButton(page, label) {
  return page.locator('[role="group"][aria-label="Type of donation"] button', { hasText: new RegExp(`^${label}$`) });
}

// Other Donation has no card; it is picked from the Purpose list.
async function pickPurpose(page, optionText) {
  const select = page.locator("label:has-text('Purpose of Donation')").locator("..").locator(".ant-select");
  await select.scrollIntoViewIfNeeded();
  await select.locator(".ant-select-selector").click();
  const option = page.locator(`.ant-select-dropdown .ant-select-item-option[title="${optionText}"]`).first();
  const holder = page.locator(".ant-select-dropdown:visible .rc-virtual-list-holder").first();
  for (let i = 0; i < 20 && !(await option.isVisible()); i += 1) {
    await holder.evaluate((el) => el.scrollBy(0, 200));
    await page.waitForTimeout(100);
  }
  await option.click();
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
      .locator('[role="button"]')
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
      .locator('[role="button"]')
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

    try {
      // 2. Open Donate Now page and select Existing Donor
      await openDonationForm(page);
      await selectAntOption(page, "Select donor type", "Existing Donor");
      await page.waitForTimeout(500);

      // 3. Lookup donor via email
      const lookupInput = fieldByLabel(page, "Email / Mobile No.");
      await lookupInput.waitFor({ state: "visible", timeout: 10000 });
      await lookupInput.fill(testEmail);
      await lookupInput.press("Enter");
      await page.waitForTimeout(1000);

      // Wait for Returning donor recognized panel
      const recognizedAlert = page.locator("text=Returning donor recognized");
      await expect(recognizedAlert).toBeVisible({ timeout: 15000 });

      // 4. Verify schemes and quantities automatically restored!
      const easCard = page
        .locator('[role="button"]')
        .filter({ has: page.locator("h4", { hasText: "Education Adoption Scheme" }) })
        .first();
      const sewingCard = page
        .locator('[role="button"]')
        .filter({ has: page.locator("h4", { hasText: "Sewing Machine Sponsorship" }) })
        .first();
      const rationCard = page
        .locator('[role="button"]')
        .filter({ has: page.locator("h4", { hasText: "Ration Support" }) })
        .first();

      // All 3 cards must be selected with their respective quantities:
      // Education Adoption: 2
      // Sewing Machine: 1
      // Ration Support: 3
      await expect(easCard.locator(".qty-value")).toHaveText("2", { timeout: 10000 });
      await expect(sewingCard.locator(".qty-value")).toHaveText("1");
      await expect(rationCard.locator(".qty-value")).toHaveText("3");

      // Verify unselected cards do not have quantity controls
      const educationalAidCard = page
        .locator('[role="button"]')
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

      // A cart changed while waiting for the code is left alone.
      await schemeCard(page, "Medical AID").click();
      await code.fill("123456");
      await code.press("Enter");
      await expect(name).toHaveValue("Code Test Donor");
      await expect(fieldByLabel(page, "PAN")).toHaveValue("ABCDE1234F");
      await expect(page.getByLabel("Verification Code")).toHaveCount(0);
      await expect(page.locator('section[aria-label="Your donation"] .item-title')).toHaveText(["Sewing Machine Sponsorship", "Medical AID"]);
    } finally {
      await DonateNowSubmission.deleteOne({ _id: seeded._id });
      await DonorHistoryOtp.deleteOne({ challengeId });
    }
  });

  test("Donation type buttons: Zakat hides Non-Zakat-only schemes, Non-Zakat shows only those, Other shows all", async ({
    page,
  }) => {
    await openDonationForm(page);
    await selectAntOption(page, "Select donor type", "New Donor");
    const hces = schemeCard(page, "High Cost Education Scholarship");

    // Zakat is selected when the page opens (as in the client's mockup) and
    // the Non-Zakat-only scheme isn't offered.
    await expect(typeButton(page, "Zakat")).toHaveAttribute("aria-pressed", "true");
    await expect(hces).toHaveCount(0);
    await expect(page.locator("label:has-text('Donation Category')")).toHaveCount(0);

    const cards = page.locator('[role="button"] h4');
    const zakatCards = await cards.count();
    const summary = page.locator('section[aria-label="Your donation"]');
    const notice = page.locator(".ant-notification-notice");
    await clearCart(page);

    // Other shows both kinds, and choosing HCES there leaves the type on Other.
    await typeButton(page, "Other").click();
    await expect(cards).toHaveCount(zakatCards + 1);
    await hces.click();
    await schemeCard(page, "Sewing Machine Sponsorship").click();
    await expect(summary.locator(".item-title")).toHaveCount(2);
    await expect(typeButton(page, "Other")).toHaveAttribute("aria-pressed", "true");

    // Non-Zakat shows only HCES and drops the ordinary scheme, saying so.
    await typeButton(page, "Non-Zakat").click();
    await expect(cards).toHaveText(["High Cost Education Scholarship"]);
    await expect(notice).toContainText("Removed from your Non-Zakat donation");
    await expect(notice).toContainText("Sewing Machine Sponsorship isn't offered under Non-Zakat");
    await expect(summary.locator(".item-title")).toHaveText(["High Cost Education Scholarship"]);

    // Zakat drops the Non-Zakat-only scheme.
    await typeButton(page, "Other").click();
    await schemeCard(page, "Sewing Machine Sponsorship").click();
    await typeButton(page, "Zakat").click();
    await expect(notice).toContainText("Removed from your Zakat donation");
    await expect(summary.locator(".item-title")).toHaveText(["Sewing Machine Sponsorship"]);
    await expect(hces).toHaveCount(0);
    await expect(fieldByLabel(page, "Amount")).toHaveValue("9000");
  });

  test("Amount: locked to scheme prices; only Other Donation is typed, and a scheme card replaces it", async ({
    page,
  }) => {
    await openDonationForm(page);
    await selectAntOption(page, "Select donor type", "New Donor");
    await clearCart(page);
    const amountInput = fieldByLabel(page, "Amount");

    // Nothing selected: Amount waits for a scheme.
    await expect(amountInput).toHaveValue("");
    await expect(amountInput).toBeDisabled();

    await pickPurpose(page, "Other Donation");
    await expect(amountInput).toBeEnabled();
    await amountInput.fill("750");
    const summary = page.locator('section[aria-label="Your donation"]');
    await expect(summary).toContainText("Amount you enter");
    await expect(summary.locator(".summary-total")).toContainText("750");
    // Other Donation has no quantity.
    await expect(summary.locator(".item-qty-controls")).toHaveCount(0);

    await schemeCard(page, "Medical AID").click();
    await expect(summary.locator(".item-title")).toHaveText(["Medical AID"]);
    await expect(amountInput).toHaveValue("15000");
    await expect(amountInput).toBeDisabled();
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

  test("Mobile: notices show above the sticky donation bar", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openDonationForm(page);
    // The desktop summary is hidden at this width, so add to the default cart.
    await typeButton(page, "Other").click();
    await schemeCard(page, "High Cost Education Scholarship").click();
    await typeButton(page, "Zakat").click();

    const notice = page.locator(".ant-notification-notice").first();
    await expect(notice).toBeVisible();
    const bar = page.locator('aside[aria-label="Your donation"]');
    await expect(bar).toBeVisible();
    const noticeBox = await notice.boundingBox();
    const barBox = await bar.boundingBox();
    expect(noticeBox.y + noticeBox.height).toBeLessThanOrEqual(barBox.y + 1);
  });
});

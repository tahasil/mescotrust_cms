/**
 * Contract tests for donation receipts (BRD Donate: receipt download,
 * e-receipt, receipt tracking, MESCO logo). Fully offline: no database, server
 * or email.
 *
 * Run with: npm run test:receipts
 */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { test } = require("node:test");

const { formatReceiptNumber, receiptNumberPattern, receiptYearOf } = require("../lib/donations/receiptNumbers.js");
const { amountInWords, buildReceiptPdf, receiptFileName, receiptItems } = require("../lib/donations/receiptPdf.js");
const {
  RECEIPT_COOKIE_PATH,
  buildReceiptCookie,
  getReceiptKey,
  issueReceiptToken,
  readReceiptToken,
} = require("../lib/donations/receiptToken.js");
const { getHistoryKey } = require("../lib/donations/donorHistoryAuth.js");
const { signToken } = require("../lib/donations/signedToken.js");
const { toPdfText, wrapLines } = require("../lib/pdf/simplePdf.js");
const { humanizePaymentMode } = require("../lib/donations/paymentMode.js");

const root = path.join(__dirname, "..");
const source = (file) => fs.readFileSync(path.join(root, file), "utf8");

const donation = {
  orderId: "DON_1764400000000_ABC123",
  receiptNumber: "202600042",
  receiptIssuedAt: "2026-11-29T05:00:00.000Z",
  completedAt: "2026-11-29T04:58:00.000Z",
  amount: 30000,
  currency: "INR",
  purpose: "Education",
  schemes: [{ schemeName: "Education Adoption Scheme", amount: 30000, quantity: 1, subtotal: 30000 }],
  donationCategory: "Zakat",
  zakat: "Yes",
  donor: {
    name: "Ayesha Siddiqui",
    email: "ayesha@example.com",
    mobile: "9876543210",
    pan: "abcde1234f",
    address: "12 Hill Road",
    city: "Mumbai",
    state: "Maharashtra",
    country: "India",
    pincode: "400050",
  },
  payment: { paymentMode: "net_banking", transactionId: "TXN987", bankRefNo: "BR55" },
  status: "success",
};

test("1. Receipt numbers are the calendar year (India time) and a 5-digit count", () => {
  assert.strictEqual(receiptYearOf("2026-01-01T00:00:00+05:30"), "2026");
  assert.strictEqual(receiptYearOf("2026-12-31T23:59:00+05:30"), "2026");
  // 31 Dec 18:31 UTC is already 1 Jan in India; 18:29 UTC is still 31 Dec.
  assert.strictEqual(receiptYearOf("2026-12-31T18:31:00Z"), "2027");
  assert.strictEqual(receiptYearOf("2026-12-31T18:29:00Z"), "2026");
  // April is no longer a boundary.
  assert.strictEqual(receiptYearOf("2027-03-31T18:31:00Z"), "2027");
  assert.throws(() => receiptYearOf("nope"));
  assert.strictEqual(formatReceiptNumber("2026", 1), "202600001");
  assert.strictEqual(formatReceiptNumber("2026", 42), "202600042");
  assert.strictEqual(formatReceiptNumber("2026", 100000), "2026100000", "never cut short");
  const pattern = new RegExp(receiptNumberPattern("2026"));
  assert.ok(pattern.test("202600042") && pattern.test("2026100000"));
  assert.ok(!pattern.test("202700001") && !pattern.test("MESCO/2026-27/000042"));
  // No "MESCO" prefix anywhere in the numbering.
  assert.doesNotMatch(source("lib/donations/receiptNumbers.js"), /MESCO|RECEIPT_PREFIX/);
  assert.match(source("lib/donations/receipts.js"), /const year = receiptYearOf\(/);
  assert.match(source("scripts/backfill-receipt-numbers.js"), /\$regex: receiptNumberPattern\(year\)/);
});

test("2. Amounts are written in Indian words", () => {
  assert.strictEqual(amountInWords(30000), "Thirty Thousand");
  assert.strictEqual(amountInWords(125000), "One Lakh Twenty Five Thousand");
  assert.strictEqual(amountInWords(10050), "Ten Thousand Fifty");
  assert.strictEqual(amountInWords(25000000), "Two Crore Fifty Lakh");
  assert.strictEqual(amountInWords(999), "Nine Hundred Ninety Nine");
  assert.strictEqual(amountInWords(0), "Zero");
});

test("3. The PDF is a valid one-page document with the receipt details", () => {
  const pdf = buildReceiptPdf(donation, { name: "MESCO Trust", address: "Mahim, Mumbai", footerText: "80G wording here" });
  const text = pdf.toString("latin1");
  assert.ok(text.startsWith("%PDF-1.4"));
  assert.ok(text.trimEnd().endsWith("%%EOF"));
  const startxref = Number(/startxref\n(\d+)\n%%EOF/.exec(text)[1]);
  assert.strictEqual(text.slice(startxref, startxref + 4), "xref", "xref offset must point at the table");
  for (const expected of ["202600042", "Ayesha Siddiqui", "PAN: ABCDE1234F", "Rs. 30,000.00", "Thirty Thousand", "TXN987", "80G wording here", "Net banking"]) {
    assert.ok(text.includes(expected), `PDF should contain ${expected}`);
  }
  assert.strictEqual((text.match(/\/Type \/Page /g) || []).length, 1);
  assert.strictEqual(receiptFileName(donation), "MESCO-receipt-202600042.pdf");
});

test("4. Older donations print without a number, and text the fonts can't draw is replaced", () => {
  const pdf = buildReceiptPdf({ ...donation, receiptNumber: undefined }, {}).toString("latin1");
  assert.ok(pdf.includes("Not issued"));
  assert.strictEqual(receiptFileName({ orderId: "DON_1_X" }), "MESCO-receipt-DON-1-X.pdf");
  assert.strictEqual(toPdfText("Café ₹500 – ok"), "Café Rs. 500 - ok");
  assert.strictEqual(toPdfText("अ"), "?");
  assert.deepStrictEqual(receiptItems({ amount: 500, purpose: "" }), [{ label: "General donation", amount: 500 }]);
});

test("5. The post-payment pass is bound to one order, expires, and can't be replayed from other tokens", () => {
  const env = { NEXTAUTH_SECRET: "test-secret" };
  const key = getReceiptKey(env);
  const now = Date.now();
  const token = issueReceiptToken("DON_1", key, now);
  assert.strictEqual(readReceiptToken(token, key, now + 60_000), "DON_1");
  assert.strictEqual(readReceiptToken(token, key, now + 31 * 60_000), "", "expires after 30 minutes");
  assert.strictEqual(readReceiptToken(token, getReceiptKey({ NEXTAUTH_SECRET: "other" }), now), "");
  // A donor-history session (own key) or a raw-secret lookup token never works here.
  const historyToken = signToken({ purpose: "donor-history", orderId: "DON_1", exp: now + 60_000 }, getHistoryKey(env));
  assert.strictEqual(readReceiptToken(historyToken, key, now), "");
  const wrongPurpose = signToken({ purpose: "other", orderId: "DON_1", exp: now + 60_000 }, key);
  assert.strictEqual(readReceiptToken(wrongPurpose, key, now), "");
  assert.strictEqual(getReceiptKey({}), "", "no secret, no key");
  const cookie = buildReceiptCookie(token, { secure: true });
  assert.match(cookie, new RegExp(`Path=${RECEIPT_COOKIE_PATH.replace(/\//g, "\\/")}`));
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Lax/);
  assert.match(cookie, /Secure/);
});

test("6. Payment callbacks number and send the receipt once, and only verified successes get the download pass", () => {
  for (const file of ["app/api/payment/callback/route.js", "app/api/payment/razorpay/callback/route.js"]) {
    const route = source(file);
    assert.match(route, /await issueReceiptForDonation\(donation\._id\)/);
    assert.ok(!route.includes("sendDonationReceiptSafely("), `${file} must not send receipts directly`);
    assert.match(route, /setCookie: finalStatus === "success" && verified \? receiptCookieFor\(donation\.orderId\) : ""/);
  }
  const receipts = source("lib/donations/receipts.js");
  assert.match(receipts, /"receiptEmail\.claimedAt": null \}, \{ "receiptEmail\.claimedAt": \{ \$lt: staleBefore \} \}/);
  assert.match(receipts, /receiptNumber: \{ \$exists: false \}/);
  assert.match(receipts, /receiptNumberClaimedAt: \{ \$lt: staleBefore \}/, "only the claimant takes a number");
  assert.match(receipts, /result\?\.delivered === true/, "sent means delivered");
});

test("7. Receipt number has no default and a sparse unique index", () => {
  const model = source("models/DonateNowSubmission.js");
  assert.match(model, /receiptNumber: \{ type: String, trim: true \},/);
  assert.match(model, /index\(\{ receiptNumber: 1 \}, \{ unique: true, sparse: true \}\)/);
  assert.match(model, /!mongoose\.models\.DonateNowSubmission\.schema\?\.paths\?\.receiptNumber/);
});

test("8. Every download is scoped: donor session, post-payment pass, or admin permission", () => {
  const donorPdf = source("app/api/public/donor-history/receipt/pdf/route.js");
  assert.match(donorPdf, /\.\.\.getHistoryFilter\(session\.email\), orderId/);
  assert.match(donorPdf, /if \(!session\) return signedOutResponse\(req\)/);

  const payment = source("app/api/public/donation-receipt/route.js");
  assert.match(payment, /allowed !== orderId/);
  assert.match(payment, /status: "success", isDeleted: \{ \$ne: true \}/);

  const admin = source("app/api/admin/donations/[id]/receipt/route.js");
  assert.match(admin, /requireAuth\(req\)/);
  assert.match(admin, /export async function PUT/);
  assert.ok(!/export async function POST/.test(admin), "POST would need submissions.create");
  assert.match(admin, /adminCopy: false/);

  const resend = source("app/api/public/donor-history/receipt/route.js");
  assert.match(resend, /sendReceiptEmail\(await ensureReceiptNumber\(donation\), \{ by: "donor", adminCopy: false \}\)/);
});

test("9. The receipt email shows the number, and receipts go in the exports", () => {
  assert.match(source("lib/emailTemplates/donationReceipt.js"), /label: "Receipt Number"/);
  assert.match(source("lib/email.js"), /receiptNumber: donation\.receiptNumber \|\| ""/);
  assert.match(source("lib/donations/exportFiles.js"), /"Receipt Number",\n  "Receipt Email",/);
  assert.match(source("app/api/admin/donations/export/route.js"), /key: "receiptNumber"/);
});

test("10. A late failed callback can't overwrite a success, and the numbering loser leaves the email to the claimant", () => {
  for (const file of ["app/api/payment/callback/route.js", "app/api/payment/razorpay/callback/route.js"]) {
    const route = source(file);
    assert.ok(!route.includes("await donation.save()"), `${file} saves through saveCallbackOutcome`);
    assert.match(route, /if \(!\(await saveCallbackOutcome\(donation\)\)\) alreadySuccessful = true;/);
    assert.match(route, /const finalStatus = alreadySuccessful \? "success" : nextStatus;/);
  }
  assert.match(source("lib/donations/callbackSave.js"), /donation\.\$where = \{ status: \{ \$ne: "success" \} \}/);
  const receipts = source("lib/donations/receipts.js");
  assert.match(receipts, /if \(!current\?\.receiptNumber && claimFresh\) return \{ skipped: true \};/);
  // A donation numbered part-way gets its number on the next download or resend; older ones wait for the backfill.
  assert.match(receipts, /if \(!claim\?\.receiptNumberClaimedAt\) return donation;/);
  assert.match(receipts, /ensureReceiptNumber\(donation\)\]\)/);
});

test("11. Sent stays sent after a failed resend, and the real provider error is recorded", () => {
  const receipts = source("lib/donations/receipts.js");
  assert.match(receipts, /\{ _id, "receiptEmail\.status": \{ \$ne: "sent" \} \},\n\s+\{ \$set: \{ "receiptEmail\.status": "failed" \} \}/);
  assert.match(receipts, /set\["receiptEmail\.lastFailedAt"\] = now;/);
  assert.match(receipts, /result\?\.noProvider/);
  const email = source("lib/email.js");
  assert.match(email, /error: donorResult\?\.error \|\| ""/);
  assert.match(email, /noProvider: !donorResult\?\.error && donorResult\?\.skipped === true/);
  // Older donations say "Not tracked", and the backfill dates receipts by the donation.
  assert.match(source("models/DonateNowSubmission.js"), /enum: \["not_sent", "sent", "failed", "untracked"\]/);
  const backfill = source("scripts/backfill-receipt-numbers.js");
  assert.match(backfill, /receiptIssuedAt: doc\.completedAt \|\| doc\.createdAt \|\| new Date\(\)/);
  assert.match(backfill, /"receiptEmail\.status": "untracked"/);
});

test("12. The PDF keeps the footer's line breaks and moves long donations onto further pages", () => {
  assert.deepStrictEqual(wrapLines("Reg. No. 123\nPAN AAATM0000A\n\n80G: valid", 400, 8.5), [
    "Reg. No. 123",
    "PAN AAATM0000A",
    "",
    "80G: valid",
  ]);
  const one = buildReceiptPdf(donation, { name: "MESCO Trust", footerText: "Line one\nLine two" }).toString("latin1");
  assert.match(one, /\/Count 1/);
  assert.match(one, /\(Line one\)/);
  assert.match(one, /\(Line two\)/);
  const many = {
    ...donation,
    schemes: Array.from({ length: 30 }, (_, i) => ({ schemeName: `Scheme ${i + 1}`, amount: 1000, quantity: 1, subtotal: 1000 })),
  };
  const two = buildReceiptPdf(many, { name: "MESCO Trust", footerText: "Footer" }).toString("latin1");
  const pageCount = Number(two.match(/\/Count (\d+)/)[1]);
  assert.ok(pageCount >= 2, "30 schemes need more than one page");
  assert.strictEqual((two.match(/\(continued\\\)/g) || []).length, pageCount - 1, "later pages say which receipt they continue");
  // The registration / 80G text and the thank-you close the receipt once, after the total.
  assert.strictEqual((two.match(/\(Footer\)/g) || []).length, 1);
  assert.strictEqual((two.match(/\(Thank you for supporting MESCO Trust\.\)/g) || []).length, 1);
  assert.ok(two.indexOf("(Footer)") > two.lastIndexOf("(Total received)"), "the footer follows the total");
  // Every page has the red bar at the top.
  assert.strictEqual((two.match(/ 798 499 4\.5 re f/g) || []).length, pageCount);
});

test("13. The email and the PDF word the payment mode the same way, from one MESCO contact lookup", () => {
  assert.strictEqual(humanizePaymentMode("upi"), "UPI");
  assert.strictEqual(humanizePaymentMode("net_banking"), "Net banking");
  assert.strictEqual(humanizePaymentMode(""), "");
  assert.match(source("lib/emailTemplates/donationReceipt.js"), /from "\.\.\/donations\/paymentMode\.js"/);
  assert.match(source("lib/donations/receiptPdf.js"), /from "\.\/paymentMode\.js"/);
  assert.match(source("lib/donationReceipt.js"), /await loadReceiptOrg\(\)/);
  assert.match(source("lib/donations/receipts.js"), /from "\.\/receiptOrg"/);
});

test("14. The MESCO logo is on the PDF receipt and inline in the receipt email", () => {
  const { jpegInfo } = require("../lib/pdf/simplePdf.js");
  const { renderDonationReceiptHtml } = require("../lib/emailTemplates/donationReceipt.js");
  const logo = fs.readFileSync(path.join(root, "public/images/receipt-logo.jpg"));
  const info = jpegInfo(logo);
  assert.ok(info && info.width > 300 && [1, 3].includes(info.channels), "receipt-logo.jpg is a usable JPEG");
  assert.strictEqual(jpegInfo(Buffer.from("not a jpeg")), null);

  // PDF: the JPEG is embedded as an image and drawn on the first page.
  const withLogo = buildReceiptPdf(donation, { name: "MESCO Trust", logo });
  const text = withLogo.toString("latin1");
  assert.match(text, /\/Subtype \/Image \/Width \d+ \/Height \d+ \/ColorSpace \/Device(RGB|Gray) \/BitsPerComponent 8 \/Filter \/DCTDecode/);
  assert.match(text, /\/XObject << \/Logo \d+ 0 R >>/);
  assert.match(text, /\/Logo Do/);
  assert.ok(withLogo.includes(logo), "the JPEG bytes are in the file unchanged");
  // The xref offsets still point at each object (binary stream doesn't shift them).
  const startxref = Number(text.match(/startxref\n(\d+)/)[1]);
  assert.strictEqual(text.slice(startxref, startxref + 4), "xref");
  for (const [, offset, id] of [...text.matchAll(/(\d{10}) 00000 n /g)].map((m, i) => [m[0], Number(m[1]), i + 1])) {
    assert.ok(text.slice(offset).startsWith(`${id} 0 obj`), `object ${id} is where the xref says`);
  }
  // No logo (or a broken one): the name heads the page and no image is written.
  for (const bad of [undefined, Buffer.from("png?")]) {
    const plain = buildReceiptPdf(donation, { name: "MESCO Trust", logo: bad }).toString("latin1");
    assert.doesNotMatch(plain, /\/XObject|\/Logo Do/);
    assert.match(plain, /\(MESCO Trust\) Tj/);
  }

  // Email: inline cid image on a white panel, text wordmark without it.
  const params = { donorName: "A", amount: 100, orgName: "MESCO Trust", orderId: "X" };
  const html = renderDonationReceiptHtml({ ...params, logoCid: "mesco-logo@mescotrust" });
  assert.match(html, /<img src="cid:mesco-logo@mescotrust" width="180" alt="MESCO Trust"/);
  assert.doesNotMatch(renderDonationReceiptHtml(params), /<img /);
  assert.doesNotMatch(renderDonationReceiptHtml({ ...params, logoCid: '"><script>' }), /<img |<script>/);

  // The logo travels as an inline attachment on both providers, and Resend
  // retries without it rather than losing the receipt.
  const transport = source("lib/mailTransport.js");
  assert.match(transport, /\.\.\.\(file\.cid \? \{ cid: file\.cid \} : \{\}\)/);
  assert.match(transport, /\.\.\.\(file\.cid \? \{ content_id: file\.cid \} : \{\}\)/);
  assert.match(transport, /result = await sendViaResend\(\{ from, to, subject, html, text, replyTo \}\);/);
  const email = source("lib/email.js");
  assert.match(email, /logoCid: orgInfo\.logo \? RECEIPT_LOGO_CID : ""/);
  assert.match(email, /cid: RECEIPT_LOGO_CID/);
  assert.match(source("lib/donationReceipt.js"), /logo: org\.logo \|\| null/);
  assert.match(source("lib/donations/receiptOrg.js"), /loadReceiptLogo\(\),/);
});

test("15. Receipt settings live under System > Receipts, not on the Donations screen", () => {
  const donations = source("app/admin/(authenticated)/donations/page.js");
  assert.doesNotMatch(donations, /ReceiptEmailSettingsModal|receiptSettings|>\s*Receipt email\s*</);
  assert.ok(!fs.existsSync(path.join(root, "components/admin/donations/ReceiptEmailSettingsModal.js")));
  assert.match(source("app/admin/(authenticated)/settings/donation-receipt/page.js"), /<ReceiptSettingsForm \/>/);
  assert.match(source("components/admin/donations/ReceiptSettingsForm.js"), /"\/api\/admin\/settings\/donation-receipt"/);
  assert.match(source("components/admin/AdminLayoutClient.js"), /<Link href="\/admin\/settings\/donation-receipt" style=\{linkStyle\}>\s*Receipts/);
  assert.match(source("lib/rbac/catalog.js"), /"\/admin\/settings\/donation-receipt": "settings\.settings_access"/);
  assert.match(source("components/admin/search/adminSearchScreens.js"), /href: "\/admin\/settings\/donation-receipt", label: "Receipts"/);
});

test("16. The PDF follows MESCO's receipt design", () => {
  const { textWidth } = require("../lib/pdf/simplePdf.js");
  const pdf = buildReceiptPdf(
    { ...donation, receiptNumber: undefined, completedAt: new Date("2026-10-07T10:26:00Z"), donor: { name: "A Donor", email: "a@example.com", mobile: "9876543210", pan: "aaaaa1234a", country: "India" } },
    { name: "MESCO Trust", address: "Mahim, Mumbai" },
  ).toString("latin1");
  assert.match(pdf, /\(DONATION RECEIPT\) Tj/);
  assert.match(pdf, /\(Thank you for your generosity\) Tj/);
  assert.match(pdf, /\(DONATION DATE & TIME\) Tj/);
  assert.match(pdf, /\(07 Oct 2026, 03:56 PM\) Tj/, "time in India time with PM in capitals");
  assert.match(pdf, /0\.420 0\.410 0\.460 rg BT \/F2 11 Tf [^\n]*\(Not issued\) Tj/, "a missing receipt number is greyed out");
  assert.match(pdf, /\(PAN: AAAAA1234A  \|  India\) Tj/);
  assert.match(pdf, /\/F3 9 Tf [^\n]*\(Rupees [^)]* only\) Tj/, "amount in words in italics");
  assert.match(pdf, /\/BaseFont \/Helvetica-Oblique/);
  assert.match(pdf, / c h B/, "payment details in a rounded box");
  assert.match(pdf, /\(Thank you for supporting MESCO Trust\.\) Tj/);
  // Right-aligned and centred text uses the real Helvetica widths.
  assert.strictEqual(Math.round(textWidth("DONATION RECEIPT", 1000, true)), 9945);
  assert.strictEqual(Math.round(textWidth("Rs. 30,000.00", 1000)), 6226);
});

test("17. The admin Receipt column is one line: number plus an email icon", () => {
  const page = source("app/admin/(authenticated)/donations/page.js");
  assert.match(page, /<ReceiptCell receiptNumber=\{row\.receiptNumber\} receiptEmail=\{row\.receiptEmail\} \/>/);
  assert.match(page, /CheckCircleFilled[\s\S]*ExclamationCircleFilled[\s\S]*MinusCircleOutlined/);
  assert.match(page, /<span style=\{\{ color: "#8c8c8c" \}\}>Not issued<\/span>/);
  assert.doesNotMatch(page, /No number yet/);
  // The full status (Sent / Failed / Not tracked, dates, errors) stays in the details.
  assert.match(page, /<ReceiptEmailTag receiptEmail=\{viewItem\.receiptEmail\} receiptNumber=\{viewItem\.receiptNumber\} detailed \/>/);
});

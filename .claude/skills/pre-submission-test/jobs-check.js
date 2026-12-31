#!/usr/bin/env node
/**
 * The jobs that need an emailed code, a payment or an upload, done from start to end in a browser on the
 * local copy. A stand-in plays the payment page, and mail-catcher.js keeps the emails.
 *
 *   node jobs-check.js http://localhost:3199 <local copy folder>/mail --out <folder> [--only payment,alumni]
 *
 * It adds donations, people and messages, so localhost only. Look at the pictures, the emails and the PDFs:
 * the script only says whether things arrived.
 */
const fs = require("fs");
const path = require("path");
const { chromium } = require("@playwright/test");
const { decrypt, encrypt } = require("../../../lib/ccavenue");
const { mailsTo } = require("./mail-catcher.js");

const args = process.argv.slice(2);
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : "");
const BASE = (args[0] || "").replace(/\/$/, "");
const MAIL = args[1] || "";
const [OUT, ONLY] = [option("--out"), option("--only").split(",").filter(Boolean)];
if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(BASE) || !fs.existsSync(MAIL) || !OUT) {
  console.error("Usage: node jobs-check.js http://localhost:3199 <copy>/mail --out <folder> [--only job,job]. Localhost only.");
  process.exit(2);
}
const WORKING_KEY = "0123456789ABCDEF0123456789ABCDEF"; // local-copy.sh's made-up key
const GATEWAY = "https://test.ccavenue.com/transaction/transaction.do?command=initiateTransaction";
const OFFICE = "office@example.com";
const stamp = Date.now().toString(36);
const mobile = `98${String(Date.now()).slice(-8)}`;
const donor = `asha.${stamp}@example.com`;

const results = [];
const say = (job, what, ok, detail = "") => {
  results.push({ job, what, ok, detail });
  console.log(`${ok === null ? "look" : ok ? "yes " : "NO  "} ${job}: ${what}${detail ? `. ${detail}` : ""}`);
  fs.writeFileSync(path.join(OUT, "report.md"), `# Jobs done on ${BASE}\n\n| Job | What | |\n|---|---|---|\n${results.map((r) => `| ${r.job} | ${r.what} | ${r.ok === null ? "look" : r.ok ? "yes" : "**no**"}${r.detail ? `: ${r.detail}` : ""} |`).join("\n")}\n`);
};
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const mail = async (address, about, since) => {
  for (let i = 0; i < 30; i += 1) {
    const found = mailsTo(MAIL, address, since).find((m) => about.test(m.subject));
    if (found) return found;
    await wait(500);
  }
  return null;
};
const codeIn = (m) => /\b(\d{6})\b/.exec(m?.text || "")?.[1] || "";
let shots = 0;
const shot = (tab, name) => tab.screenshot({ path: path.join(OUT, `${String((shots += 1)).padStart(2, "0")}-${name}.png`), fullPage: false });
const linksIn = (m) => [...(m?.html || "").matchAll(/href="([^"]+)"/g)].map((x) => x[1].replace(/&amp;/g, "&"));

/** Keep an email as a picture, and its files. */
async function keepMail(context, m, name) {
  if (!m) return;
  const tab = await context.newPage();
  const html = m.files.reduce((page, file) => page.replace(/src="cid:[^"]+"/, `src="data:${file.type};base64,${file.content.toString("base64")}"`), m.html || `<pre>${m.text}</pre>`);
  await tab.setViewportSize({ width: 720, height: 900 });
  await tab.setContent(`<p style="font:13px monospace;background:#eee;padding:8px">To: ${m.to}<br>From: ${m.from.replace(/</g, "&lt;")}<br>Subject: ${m.subject}<br>Files: ${m.files.map((f) => f.name).join(", ")}</p>${html}`);
  await tab.screenshot({ path: path.join(OUT, `email-${name}.png`), fullPage: true });
  await tab.close();
  for (const file of m.files) if (!/image/.test(file.type)) fs.writeFileSync(path.join(OUT, `email-${name}-${file.name.replace(/[^\w.-]/g, "_")}`), file.content);
}

/* ---- the site, as a person uses it ---- */

const open = async (browser, size = { width: 1280, height: 850 }) => {
  const context = await browser.newContext({ viewport: size, acceptDownloads: true });
  await context.addInitScript(() => {
    localStorage.setItem("mesco_cookie_consent", "accepted");
    localStorage.setItem("mesco_push_dismissed_at", String(Date.now()));
  });
  context.setDefaultTimeout(12_000);
  return context;
};
const field = (tab, label) => tab.locator("label", { hasText: label }).locator("..").locator("input, textarea").first();
const pick = async (tab, box, text) => {
  await box.scrollIntoViewIfNeeded();
  await box.locator(".ant-select-selector").click();
  await tab.waitForTimeout(500);
  const list = tab.locator(".ant-select-dropdown:visible .ant-select-item-option");
  await (text ? list.filter({ hasText: text }).first() : list.first()).click();
  await tab.waitForTimeout(300);
};
const card = (tab, title) => tab.locator("[data-scheme-card]").filter({ has: tab.locator("h4", { hasText: new RegExp(`^${title}$`) }) }).first();
const donateButton = (tab) => tab.locator("#donate-now-details-section button", { hasText: /^Donate Now$/ });

/** The payment page: answers like CCAvenue does, by sending the browser back with an encrypted answer. */
const playGateway = async (context, answer) => {
  const orders = [];
  // The site's security policy lets the browser post to CCAvenue's own addresses only, so the stand-in answers
  // under the test address. It stays inside this browser.
  await context.route("**/api/payment/initiate", async (route) => {
    const response = await route.fetch();
    const json = await response.json().catch(() => ({}));
    return route.fulfill({ response, json: json.gatewayUrl ? { ...json, gatewayUrl: GATEWAY } : json });
  });
  await context.route("https://test.ccavenue.com/**", async (route) => {
    const sent = Object.fromEntries(new URLSearchParams(decrypt(new URLSearchParams(route.request().postData()).get("encRequest"), WORKING_KEY)));
    orders.push(sent);
    if (!answer) return route.fulfill({ contentType: "text/html", body: "<h1>The payment page</h1>" });
    const back = new URLSearchParams({ order_id: sent.order_id, tracking_id: `T${Date.now()}`, bank_ref_no: "B123", order_status: answer, payment_mode: "Net Banking", card_name: "Test Bank", currency: sent.currency, amount: sent.amount, merchant_id: sent.merchant_id }).toString();
    return route.fulfill({ contentType: "text/html", body: `<form method="post" action="${sent.redirect_url || `${BASE}/api/payment/callback`}"><input name="encResp" value="${encrypt(back, WORKING_KEY)}"></form><script>document.forms[0].submit()</script>` });
  });
  return orders;
};

async function donate(browser, answer, email, size) {
  const context = await open(browser, size);
  const orders = await playGateway(context, answer);
  const tab = await context.newPage();
  await tab.goto(`${BASE}/donate-now`);
  await tab.waitForTimeout(1500);
  await card(tab, "Medical AID").locator("[aria-pressed]").first().click();
  await pick(tab, tab.locator('.ant-select:has(.ant-select-selection-placeholder:text-is("Select donor type"))').first(), "New Donor");
  for (const [label, value] of [["Full Name", "Asha D\u2019Souza"], ["Email ID", email], ["Mobile No.", mobile], ["PAN", "ABCDE1234F"], ["Address", "12 Marine Drive"], ["City", "Navi Mumbai"], ["Pincode", "400001"], ["State", "Maharashtra"], ["Country", "India"]]) {
    const box = field(tab, label);
    if (await box.count()) await box.fill(value).catch(() => {});
  }
  // Whatever else has to be chosen.
  for (const box of await tab.locator("#donate-now-details-section .ant-select:has(.ant-select-selection-placeholder)").all()) await pick(tab, box).catch(() => {});
  for (const box of await tab.locator("#donate-now-details-section input[type=checkbox]:not(:checked)").all()) await box.check().catch(() => {});
  await shot(tab, `donate-${answer || "left"}-filled`);
  const pressed = Date.now();
  await (await donateButton(tab).isVisible() ? donateButton(tab) : tab.getByRole("button", { name: /^Donate Now$/ }).last()).click();
  if (answer) await tab.waitForURL(/donation=/, { timeout: 20_000 }).catch(() => {});
  else await tab.waitForURL(/test\.ccavenue\.com/, { timeout: 20_000 }).catch(() => {});
  await tab.waitForTimeout(2500);
  await shot(tab, `donate-${answer || "left"}-after`);
  return { context, tab, order: orders[0], pressed };
}

const signInAdmin = async (browser) => {
  const context = await open(browser);
  const tab = await context.newPage();
  await tab.goto(`${BASE}/admin/login`);
  await tab.locator("#email, input[type=email], input[name=email]").first().fill("super_admin@example.com");
  await tab.locator("input[type=password]").first().fill("Test-Admin-2026!");
  await tab.locator("button[type=submit]").click();
  await tab.waitForURL((url) => !url.pathname.includes("login"), { timeout: 20_000 });
  return { context, tab };
};
const api = async (context, address, method = "GET", data) => {
  const answer = await context.request.fetch(BASE + address, { method, headers: { origin: BASE }, ...(data ? { data } : {}) });
  return { status: answer.status(), body: await answer.json().catch(() => null) };
};

/* ---- the jobs ---- */

const JOBS = {
  async payment(browser) {
    const paid = await donate(browser, "Success", donor);
    say("payment", "the payment page gets the order, amount and donor", Boolean(paid.order?.order_id && Number(paid.order?.amount) > 0), JSON.stringify(paid.order || {}).slice(0, 160));
    const text = await paid.tab.locator("body").innerText();
    say("payment", "paid: the donor is thanked", /Donation successful/i.test(text));
    const receipt = await mail(donor, /receipt/i, paid.pressed);
    say("receipts", "the donor gets one receipt email", Boolean(receipt) && mailsTo(MAIL, donor, paid.pressed).length === 1, receipt?.subject);
    await keepMail(paid.context, receipt, "receipt-donor");
    const office = mailsTo(MAIL, OFFICE, paid.pressed).find((m) => /donation|receipt/i.test(m.subject));
    say("receipts", "the office gets a copy", Boolean(office), office?.subject);
    await keepMail(paid.context, office, "receipt-office");
    const button = paid.tab.getByRole("link", { name: /download.*receipt|receipt.*pdf/i }).or(paid.tab.getByRole("button", { name: /download.*receipt|receipt.*pdf/i })).first();
    if (await button.count()) {
      const [file] = await Promise.all([paid.tab.waitForEvent("download").catch(() => null), button.click().catch(() => {})]);
      if (file) await file.saveAs(path.join(OUT, "receipt-after-payment.pdf"));
      say("receipts", "the receipt downloads from the thank-you page", Boolean(file), file?.suggestedFilename());
    } else say("receipts", "the receipt downloads from the thank-you page", false, "no button found");
    await paid.context.close();

    for (const [answer, words] of [["Failure", "refused"], ["Aborted", "cancelled"]]) {
      const email = `${words}.${stamp}@example.com`;
      const out = await donate(browser, answer, email, answer === "Aborted" ? { width: 390, height: 844 } : undefined);
      const message = (await out.tab.locator("[role=alert], [role=status], .ant-alert, .ant-notification, .ant-modal").allInnerTexts()).join(" / ").replace(/\s+/g, " ").slice(0, 200);
      say("payment", `${words}: the donor is told, and nothing is promised`, /unsuccessful|cancelled|failed/i.test(message) && !/Donation successful/i.test(message), message);
      await wait(1500);
      say("payment", `${words}: no receipt is sent`, mailsTo(MAIL, email, out.pressed).length === 0);
      await out.context.close();
    }
    const left = await donate(browser, "", `left.${stamp}@example.com`);
    await left.context.close();
    const admin = await signInAdmin(browser);
    const list = await api(admin.context, `/api/admin/donations?limit=20&search=${left.order?.order_id}`);
    const kept = (list.body?.items || list.body?.donations || list.body?.data || []).find((d) => d.orderId === left.order?.order_id);
    say("payment", "closed halfway: kept as pending, not as paid", kept?.status === "pending", kept?.status || `HTTP ${list.status}`);

    // Send the receipt again from the admin.
    const found = await api(admin.context, `/api/admin/donations?limit=20&search=${paid.order?.order_id}`);
    const row = (found.body?.items || found.body?.donations || found.body?.data || []).find((d) => d.orderId === paid.order?.order_id);
    say("receipts", "the donation has a receipt number in the admin", /^\d{9}$/.test(row?.receiptNumber || ""), row?.receiptNumber);
    const again = Date.now();
    await admin.tab.goto(`${BASE}/admin/donations?search=${paid.order?.order_id}`);
    await admin.tab.locator("tbody button").last().click().catch(() => {});
    await admin.tab.waitForTimeout(1200);
    await shot(admin.tab, "admin-donation");
    const resend = admin.tab.getByRole("button", { name: /resend|send.*again|email.*receipt/i }).first();
    await resend.click().catch(() => {});
    await admin.tab.getByRole("button", { name: /^(ok|yes|send|resend)/i }).last().click({ timeout: 2500 }).catch(() => {});
    say("receipts", "sent again from the admin", Boolean(await mail(donor, /receipt/i, again)));
    await admin.context.close();
  },

  async "returning-donor-code"(browser) {
    const context = await open(browser);
    const tab = await context.newPage();
    await tab.goto(`${BASE}/my-donations`);
    const since = Date.now();
    await tab.locator("#dh-identifier").fill(donor);
    await tab.getByRole("button", { name: "Email me a code" }).click();
    const m = await mail(donor, /code/i, since);
    say("returning-donor-code", "My Donations: the code arrives", Boolean(codeIn(m)), m?.subject);
    await keepMail(context, m, "code-my-donations");
    await tab.locator("#dh-code").fill("000000");
    await tab.getByRole("button", { name: "View my donations" }).click();
    await tab.waitForTimeout(1200);
    say("returning-donor-code", "My Donations: a wrong code is refused", await tab.locator("#dh-code-error").isVisible());
    await tab.locator("#dh-code").fill(codeIn(m));
    await tab.getByRole("button", { name: "View my donations" }).click();
    await tab.locator(".dh-list").waitFor();
    await tab.waitForTimeout(800);
    await shot(tab, "my-donations");
    say("returning-donor-code", "My Donations: only the paid donation is listed", (await tab.locator(".dh-td-amount").count()) === 1, (await tab.locator(".dh-count").innerText()));
    const [file] = await Promise.all([tab.waitForEvent("download").catch(() => null), tab.getByRole("button", { name: "Download PDF" }).first().click()]);
    if (file) await file.saveAs(path.join(OUT, "receipt-my-donations.pdf"));
    say("receipts", "the receipt downloads from My Donations", Boolean(file));
    const again = Date.now();
    await tab.getByRole("button", { name: "Email receipt again" }).first().click();
    say("receipts", "the receipt is sent again from My Donations", Boolean(await mail(donor, /receipt/i, again)));
    await tab.getByRole("tab", { name: "My details" }).click();
    await tab.waitForTimeout(1500);
    await shot(tab, "my-details");
    const city = tab.getByLabel(/^City/).first();
    await city.fill("Thane");
    await tab.getByRole("button", { name: /save/i }).first().click();
    await tab.waitForTimeout(1500);
    say("returning-donor-code", "My details: a new city is saved", /saved|updated/i.test(await tab.locator("#dh-panel-details").innerText()));
    await tab.getByRole("button", { name: "Sign out" }).click();
    await tab.waitForTimeout(800);
    await tab.reload();
    await tab.waitForTimeout(1200);
    say("returning-donor-code", "My Donations: signed out after Sign out", await tab.locator("#dh-identifier").isVisible());

    await tab.goto(`${BASE}/donate-now`);
    await tab.waitForTimeout(1500);
    await pick(tab, tab.locator('.ant-select:has(.ant-select-selection-placeholder:text-is("Select donor type"))').first(), "Existing Donor");
    const look = field(tab, "Email / Mobile No.");
    await look.fill(donor);
    await look.press("Enter");
    await tab.getByLabel("Verification Email").waitFor();
    say("returning-donor-code", "Donate: details are hidden before the code", /\*/.test(await field(tab, "Full Name").inputValue()));
    await tab.getByLabel("Verification Email").fill(donor);
    await tab.getByLabel("Verification Mobile").fill(mobile);
    const asked = Date.now();
    await tab.getByRole("button", { name: "Email Me a Code" }).click();
    const second = await mail(donor, /code/i, asked);
    await keepMail(context, second, "code-donate");
    await tab.getByLabel("Verification Code").fill(codeIn(second));
    await tab.getByRole("button", { name: "Verify & Show My Details" }).click();
    await tab.waitForTimeout(2500);
    await shot(tab, "donate-verified");
    say("returning-donor-code", "Donate: after the code the donor's own details show, with the new city", /^Asha D['\u2019]Souza$/.test(await field(tab, "Full Name").inputValue()) && (await field(tab, "City").inputValue()) === "Thane", await field(tab, "City").inputValue());
    await context.close();
  },

  async "alumni-signed-in"(browser) {
    const email = `alum.${stamp}@example.com`;
    const context = await open(browser);
    const tab = await context.newPage();
    await tab.goto(`${BASE}/alumni/account`);
    const since = Date.now();
    await tab.locator("#al-email").fill(email);
    await tab.getByRole("button", { name: "Email me a code" }).click();
    const m = await mail(email, /code/i, since);
    say("alumni-signed-in", "the code arrives", Boolean(codeIn(m)), m?.subject);
    await keepMail(context, m, "code-alumni");
    await tab.locator("#al-code").fill(codeIn(m));
    await tab.getByRole("button", { name: "Sign in", exact: true }).click();
    await tab.locator("#al-fullName").waitFor();
    await tab.locator("#al-fullName").fill("Asha D\u2019Souza");
    if (await tab.locator("select#al-institution").count()) await tab.locator("#al-institution").selectOption({ index: 1 });
    else await tab.locator("#al-institution").fill("MESCO School");
    await tab.locator("#al-batchYear").selectOption({ index: 12 });
    await tab.locator("#al-country").selectOption("India");
    await tab.locator("#al-profession").selectOption({ index: 1 });
    await tab.locator("#al-phone").fill("+91 98765 43210");
    await tab.locator("input[name=consent]").check();
    await tab.getByRole("button", { name: "Send my details" }).click();
    await tab.waitForTimeout(2000);
    await shot(tab, "alumni-sent");
    const office = await mail(OFFICE, /alumni/i, since);
    say("alumni-signed-in", "details are sent and the office hears about it", Boolean(office), office?.subject);
    await keepMail(context, office, "alumni-office");
    const photo = tab.locator("input[type=file]").first();
    await photo.setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: Buffer.from("not a picture") });
    await tab.waitForTimeout(1500);
    say("uploads", "alumni: a file that isn't a photo is refused", await tab.getByText(/isn't a photo/).count() > 0);
    await photo.setInputFiles(path.join(__dirname, "../../../public/images/receipt-logo.jpg"));
    await tab.waitForTimeout(2500);
    const picture = await tab.locator("img[src*='/uploads/alumni/'], img[src*='uploads%2Falumni']").first().evaluate((img) => [img.src, img.naturalWidth]).catch(() => ["", 0]);
    say("uploads", "alumni: a photo is saved, and shows straight away", picture[1] > 0, picture[0]);

    const admin = await signInAdmin(browser);
    const approved = Date.now();
    await admin.tab.goto(`${BASE}/admin/alumni?tab=members&status=pending`);
    await admin.tab.getByPlaceholder(/search name/i).fill(email);
    await admin.tab.keyboard.press("Enter");
    await admin.tab.waitForTimeout(1500);
    await admin.tab.getByRole("button", { name: /^Approve/ }).first().click();
    await admin.tab.getByRole("button", { name: /^(ok|yes|approve)/i }).last().click({ timeout: 2500 }).catch(() => {});
    const welcome = await mail(email, /./, approved);
    say("alumni-signed-in", "approved in the admin, and the member is told", Boolean(welcome), welcome?.subject);
    await keepMail(context, welcome, "alumni-approved");

    await tab.goto(`${BASE}/alumni/account`);
    await tab.waitForTimeout(1500);
    await tab.getByRole("tab", { name: /post/i }).first().click().catch(() => {});
    await tab.getByRole("tab", { name: /new|write|add/i }).first().click({ timeout: 2000 }).catch(() => {});
    await tab.waitForTimeout(800);
    await shot(tab, "alumni-post-form");
    const title = `Looking for old batchmates ${stamp}`;
    await tab.locator("#al-post-type").selectOption("community").catch(() => {});
    await tab.locator("#al-post-title").fill(title);
    await tab.locator("#al-post-body").fill("I finished in the same year and would like to meet. Please reply here.");
    await tab.locator("form:has(#al-post-title) button[type=submit]").click();
    await tab.waitForTimeout(2000);
    const posts = await api(admin.context, `/api/admin/alumni/posts?search=${encodeURIComponent(title)}`);
    const post = (posts.body?.items || posts.body?.posts || [])[0];
    const byHand = async () => {
      await admin.tab.goto(`${BASE}/admin/alumni?tab=posts&status=pending`);
      await admin.tab.waitForTimeout(1500);
      await shot(admin.tab, "admin-alumni-posts");
      await admin.tab.locator("tr", { hasText: title }).getByRole("button", { name: /^(Approve|Publish)/ }).click();
      await admin.tab.locator(".ant-popconfirm:visible .ant-btn-primary").click();
      await admin.tab.waitForTimeout(1200);
    };
    say("alumni-signed-in", "a post is sent", Boolean(post), post?.status);
    if (post?.status === "pending") await byHand();
    await tab.goto(`${BASE}/alumni/posts/${post?._id || post?.id}`);
    await tab.waitForTimeout(2500);
    await shot(tab, "alumni-post-page");
    const reply = tab.locator("textarea").first();
    await reply.fill("Count me in.");
    await tab.locator("form:has(textarea) button[type=submit]").first().click();
    await tab.waitForTimeout(1800);
    await shot(tab, "alumni-reply");
    say("alumni-signed-in", "a reply is sent", /Count me in/.test(await tab.locator("body").innerText()) || (await tab.getByText(/thank|check|review/i).count()) > 0);
    const stranger = await open(browser);
    const profile = await stranger.request.get(`${BASE}/alumni/account`);
    const page = await stranger.newPage();
    await page.goto(`${BASE}/alumni/posts/${post?._id || post?.id}`);
    await page.waitForTimeout(1200);
    say("alumni-signed-in", "a stranger sees no email address or phone", profile.ok() && !(await page.content()).includes(email) && !/98765 ?43210/.test(await page.content()));
    await stranger.close();
    await admin.context.close();
    await context.close();
  },

  async "event-reply"(browser) {
    const email = `guest.${stamp}@example.com`;
    const context = await open(browser, { width: 390, height: 844 });
    const tab = await context.newPage();
    await tab.goto(`${BASE}/events/top-ranking-students-felicitation-function`);
    await tab.locator(".rsvp-options button").first().scrollIntoViewIfNeeded();
    await tab.locator(".rsvp-options button").first().click();
    await tab.locator("#event-rsvp-name").fill("Asha D\u2019Souza");
    await tab.locator("#event-rsvp-email").fill(email);
    await tab.locator("#event-rsvp-phone").fill("+91 98765 43210");
    const since = Date.now();
    await tab.locator(".rsvp-submit").click();
    const m = await mail(email, /./, since);
    await shot(tab, "event-reply");
    say("event-reply", "the reply is confirmed by email", Boolean(m), m?.subject);
    await keepMail(context, m, "event-reply");
    const change = linksIn(m).find((l) => /[?&]rsvp=/.test(l));
    await tab.goto("about:blank");
    await tab.goto(change || `${BASE}/`);
    await tab.waitForTimeout(2500);
    await shot(tab, "event-change-link");
    const answers = tab.locator(".rsvp-options button");
    if (!(await answers.count())) await tab.getByRole("button", { name: /change/i }).first().click().catch(() => {});
    await answers.last().click();
    const changed = Date.now();
    await tab.locator(".rsvp-submit").click();
    await tab.waitForTimeout(1500);
    await shot(tab, "event-reply-changed");
    const admin = await signInAdmin(browser);
    const list = await api(admin.context, `/api/admin/event-registrations?limit=20&search=${encodeURIComponent(email)}`);
    const rows = (list.body?.items || list.body?.registrations || list.body?.data || []).filter((row) => row.payload?.email === email);
    say("event-reply", "the link changes the reply, without a second one", rows.length === 1 && /no/i.test(JSON.stringify(rows[0].payload?.attendance || rows[0].attendance || rows[0].rsvp || "")), `${rows.length} in the admin, mails after the change: ${mailsTo(MAIL, email, changed).length}`);
    const calendar = await context.request.get(`${BASE}/api/public/event-rsvp/calendar?slug=top-ranking-students-felicitation-function`);
    const ics = await calendar.text();
    fs.writeFileSync(path.join(OUT, "event.ics"), ics);
    say("event-reply", "the calendar file has the right day and hours", /DTSTART:20270116T0830/.test(ics) && /DTEND:20270116T1130/.test(ics), (ics.match(/DTSTART.*|DTEND.*/g) || []).join(" "));
    await admin.context.close();
    await context.close();
  },

  async uploads(browser) {
    const context = await open(browser);
    const cv = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Count 1/Kids[3 0 R]>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 300]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF");
    const admin = await signInAdmin(browser);
    for (const [where, address, list] of [["Careers", "/get-involved/careers", "career-submissions"], ["Internships", "/get-involved/internships", "internship-submissions"]]) {
      const email = `${where.toLowerCase()}.${stamp}@example.com`;
      const tab = await context.newPage();
      await tab.goto(BASE + address);
      const form = tab.locator("form:has(input[type=file])").first();
      await form.scrollIntoViewIfNeeded();
      await tab.waitForTimeout(1200);
      for (const [id, value] of [["fullName", "Asha D\u2019Souza"], ["email", email], ["phone", "9876543210"], ["currentCity", "Navi Mumbai"], ["skills", "First aid"], ["statement", "I would like to help."]]) {
        const box = form.locator(`[id$="${id}"]`).first();
        if (await box.count()) await box.fill(value).catch(() => {});
      }
      for (const box of await form.locator(".ant-select").all()) await pick(tab, box).catch(() => {});
      await form.locator("input[type=file]").setInputFiles({ name: "virus.exe", mimeType: "application/octet-stream", buffer: Buffer.from("MZ") });
      await tab.waitForTimeout(700);
      say("uploads", `${where}: an .exe is refused`, /pdf|doc/i.test((await tab.locator(".ant-form-item-explain-error, .ant-message, [role=alert]").allInnerTexts()).join(" ")), (await tab.locator(".ant-form-item-explain-error, .ant-message, [role=alert]").allInnerTexts()).join(" ").slice(0, 120));
      await form.locator("input[type=file]").setInputFiles({ name: "Asha's CV (final).pdf", mimeType: "application/pdf", buffer: cv });
      for (const box of await form.locator("input[type=checkbox]:not(:checked)").all()) await box.check().catch(() => {});
      await form.locator("button[type=submit]").click();
      await tab.waitForTimeout(3000);
      await shot(tab, `${where.toLowerCase()}-sent`);
      const rows = await api(admin.context, `/api/admin/${list}?limit=20&search=${encodeURIComponent(email)}`);
      const row = (rows.body?.items || rows.body?.submissions || rows.body?.data || [])[0];
      say("uploads", `${where}: the application is in the inbox`, Boolean(row), JSON.stringify(row || {}).slice(0, 200));
      const link = Object.values({ ...row, ...(row?.resume || {}), ...(row?.cv || {}) }).find((v) => typeof v === "string" && /^(\/|http).*(cv|resume|upload|media|file|\.pdf)/i.test(v));
      if (link) {
        const url = link.startsWith("http") ? link : BASE + link;
        const forStaff = await admin.context.request.get(url);
        const stranger = await browser.newContext();
        const forAnyone = await stranger.request.get(url);
        say("uploads", `${where}: staff can open the CV`, forStaff.ok() && (await forStaff.body()).slice(0, 4).toString() === "%PDF", link);
        say("uploads", `${where}: a stranger with the link can't`, !forAnyone.ok() || !(await forAnyone.body()).slice(0, 4).toString().startsWith("%PDF"), `HTTP ${forAnyone.status()}`);
        const viewer = await stranger.request.get(`${BASE}/api/public/pdf-viewer?src=${encodeURIComponent(link)}`);
        say("uploads", `${where}: nor through the public PDF viewer`, !viewer.ok(), `HTTP ${viewer.status()}`);
        await stranger.close();
      } else say("uploads", `${where}: a link to the CV`, null, "not found in the record");
      await tab.close();
    }
    await admin.context.close();
    await context.close();
  },

  async emails(browser) {
    const context = await open(browser);
    const send = async (name, address, formSelector, before) => {
      const email = `${name}.${stamp}@example.com`;
      const tab = await context.newPage();
      await tab.goto(BASE + address);
      if (before) await before(tab);
      const form = tab.locator(formSelector).last();
      await form.scrollIntoViewIfNeeded();
      await tab.waitForTimeout(1500);
      for (const box of await form.locator("input:visible, textarea:visible").all()) {
        // The hidden spam trap: filling it makes the site drop the message without a word.
        if (await box.evaluate((el) => el.tabIndex < 0 || Boolean(el.closest("[aria-hidden=true]")))) continue;
        const about = await box.evaluate((el) => `${el.type} ${el.name} ${el.id} ${el.placeholder} ${el.labels?.[0]?.innerText || ""} ${el.getAttribute("aria-label") || ""}`);
        if (/checkbox|radio|hidden|file|search/.test(about.split(" ")[0]) || /ant-select|rc_select/.test(about)) continue;
        const value = /e-?mail/i.test(about) ? email : /phone|mobile|tel/i.test(about) ? "9876543210" : /\bage\b|availability|hours/i.test(about) ? "30" : /name/i.test(about) ? "Asha D\u2019Souza" : /city|location/i.test(about) ? "Navi Mumbai" : "Please call me about this.";
        await box.fill(value).catch(() => {});
      }
      for (const box of await form.locator("select:visible").all()) await box.selectOption({ index: 1 }).catch(() => {});
      for (const box of await form.locator(".ant-select:visible").all()) await pick(tab, box).catch(() => {});
      for (const kind of ["radio", "checkbox"]) await form.locator(`input[type=${kind}]`).first().check({ force: true, timeout: 1500 }).catch(() => {});
      const since = Date.now();
      await form.locator("button[type=submit]").last().click();
      await tab.waitForTimeout(3500);
      await shot(tab, `form-${name}`);
      const [visitor, office] = [mailsTo(MAIL, email, since), mailsTo(MAIL, OFFICE, since)];
      say("emails", `${name}: to the visitor`, visitor.length ? true : null, visitor.map((m) => m.subject).join(", ") || "none");
      say("emails", `${name}: to the office`, office.length ? true : null, office.map((m) => m.subject).join(", ") || "none");
      await keepMail(context, visitor[0], `${name}-visitor`);
      await keepMail(context, office[0], `${name}-office`);
      await tab.close();
    };
    const tries = [
      ["contact", "/get-involved/contact-us", "main form:has([name=message])"],
      ["volunteer", "/about-us/volunteer", "main form:has([name=motivation])"],
      ["event-registration", "/our-works/event-registration", "main form"],
      ["feedback", "/faq", "form:has(.footer-feedback-submit)", async (tab) => { await tab.getByRole("button", { name: "Feedback" }).last().click(); await tab.waitForTimeout(800); }],
      ["newsletter", "/", "form.finaleForm"],
    ];
    for (const one of tries) await send(...one).catch((e) => say("emails", one[0], false, e.message.split("\n")[0]));
    await context.close();
  },
};

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  try {
    for (const [name, job] of Object.entries(JOBS)) {
      if (ONLY.length && !ONLY.includes(name)) continue;
      await job(browser).catch((e) => say(name, "stopped", false, e.message.split("\n").slice(0, 3).join(" ").slice(0, 260)));
    }
  } finally {
    await browser.close();
  }
  const wrong = results.filter((r) => r.ok === false).length;
  console.log(`\n${results.length} looked at, ${wrong} "no". ${path.join(OUT, "report.md")}`);
})();

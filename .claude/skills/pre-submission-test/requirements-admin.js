#!/usr/bin/env node
/**
 * The admin points of the requirements table: MESCO's own, and the ones from our earlier checks. Each is
 * really tried, so it changes things and only runs on localhost (local-copy.sh).
 *
 *   node requirements-admin.js http://localhost:3199 --out <folder> [--only A-1,T3-24]
 *
 * Signs in with the accounts local-copy.sh makes. A "no" isn't proof: look at the picture first.
 */
const fs = require("fs");
const path = require("path");
const { chromium } = require("@playwright/test");

const args = process.argv.slice(2);
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : "");
const BASE = (args[0] || "").replace(/\/$/, "");
const [OUT, ONLY] = [option("--out"), option("--only")];
if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(BASE) || !OUT) {
  console.error("Usage: node requirements-admin.js http://localhost:3199 --out <folder> [--only ref,ref]. It changes things, so localhost only.");
  process.exit(2);
}
const PASSWORD = "Test-Admin-2026!";
const stamp = Date.now().toString(36);

/* ---- helpers ---- */

const send = async (p, method, address, data) => {
  const answer = await p.context().request.fetch(BASE + address, { method, headers: { origin: BASE }, ...(data ? { data } : {}) });
  const text = await answer.text();
  let body = text;
  try {
    body = JSON.parse(text);
  } catch {}
  return { status: answer.status(), body, text };
};
const get = (p, address) => send(p, "GET", address);
const list = (body) => (Array.isArray(body) ? body : body.items || body.data || body.pages || body.blogs || body.events || body.menus || Object.values(body).find(Array.isArray) || []);
const idOf = (record) => record._id || record.id;
const screen = async (p, address) => {
  await p.goto(BASE + address, { waitUntil: "load" });
  await p.waitForTimeout(2500);
};
const main = (p) => p.locator("#admin-content, main").first();
const box = (p) => p.locator(".ant-modal-wrap:visible, .ant-drawer-open").last();
const button = (scope, name) => scope.getByRole("button", { name }).first();
const said = async (p) => (await p.locator(".ant-message-notice:visible, .ant-notification-notice:visible, .ant-form-item-explain-error:visible, .ant-alert:visible, [role=alert]:visible, .ant-modal-confirm:visible").allInnerTexts()).join(" / ").replace(/\s+/g, " ");
const publicText = async (p, address) => (await get(p, address)).text.replace(/<(script|style)[\s\S]*?<\/\1>/g, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const asks = /(Close|Leave) without saving\?/;
/** A form kept in closed groups: open the one with words in it. */
const openSection = async (p) => {
  const group = box(p).locator(".ant-collapse-header").filter({ hasText: /title|content|name/i }).first();
  if (await group.count()) await group.click();
  await p.waitForTimeout(600);
};
/** Opens the form behind `opener`, types into its first text field, and presses Esc: it has to ask first. */
const asksBeforeClosing = async (p, address, opener) => {
  await screen(p, address);
  await (typeof opener === "string" ? p.locator(opener).first() : button(main(p), opener)).click();
  await p.waitForTimeout(1200);
  await openSection(p);
  await box(p).locator("input[type=text]:visible:not([readonly]):not([role=combobox]), textarea:visible, input:not([type]):visible").first().pressSequentially("abc", { delay: 25 });
  await p.keyboard.press("Escape");
  await p.waitForTimeout(700);
  return asks.test(await said(p));
};

/* ---- the points: [ref, role, what, try]. try returns [ok, what was seen] ---- */

const POPUP_FORMS = [
  ["FAQs", "/admin/faqs", /add|new/i],
  ["Users", "/admin/users", /add user/i],
  ["Team", "/admin/team", /add|new|create/i],
  ["Notification settings", "/admin/push-notifications", /settings/i],
  ["Roles", "/admin/rbac/roles", /add|new|create/i],
  ["Blog categories", "/admin/blog-categories", /add|new|create/i],
];

const CHECKS = [
  ["T1-1", "super_admin", "Picture boxes say the size needed", async (p) => {
    await screen(p, "/admin/blogs/new");
    const size = (await p.locator("body").innerText()).match(/[^\n]*\d{3,4}\s?(px)?\s?[x×]\s?\d{3,4}[^\n]*/);
    return [Boolean(size), size?.[0] || "no size by the pictures of a blog post"];
  }],
  ["T1-2", "super_admin", "Editing a pop-up is saved", async (p) => {
    await screen(p, "/admin/popups");
    await button(main(p), /edit/i).click();
    await p.waitForTimeout(3000);
    const field = async () => {
      await button(main(p), /edit/i).click();
      await p.waitForTimeout(1200);
      await openSection(p);
      return box(p).locator("input:not([type]):visible, input[type=text]:visible").first();
    };
    const first = await field();
    const before = await first.inputValue();
    await first.fill(`${before} ${stamp}`);
    await button(box(p), /save|update|apply/i).click();
    await p.waitForTimeout(2500);
    const told = await said(p);
    await p.reload();
    await p.waitForTimeout(3000);
    const after = await (await field()).inputValue();
    return [after.endsWith(stamp), `${before} -> ${after}; ${told}`];
  }],
  ["T1-8, ADM-01", "super_admin", "Home slider under Sliders, and Back returns there", async (p) => {
    await screen(p, "/admin/sliders");
    const home = /home/i.test(await main(p).innerText());
    await button(main(p), /edit/i).click();
    await p.waitForTimeout(3000);
    await button(main(p), /back/i).click();
    await p.waitForTimeout(2000);
    return [home && new URL(p.url()).pathname === "/admin/sliders", `home slider ${home}, Back goes to ${new URL(p.url()).pathname}`];
  }],
  ["T1-10", "super_admin", "New menu item shows on the site", async (p) => {
    const menus = list((await get(p, "/api/admin/menus")).body);
    const menu = menus.find((m) => /primary/i.test(m.name)) || menus[0];
    const label = `Zz ${stamp}`;
    const saved = await send(p, "PUT", `/api/admin/menus/${encodeURIComponent(menu.name)}`, { ...menu, items: [...menu.items, { id: `t${stamp}`, label, type: "custom_link", url: "/faq", order: 99 }] });
    const shown = (await publicText(p, "/")).includes(label);
    await send(p, "PUT", `/api/admin/menus/${encodeURIComponent(menu.name)}`, menu);
    return [saved.status === 200 && shown, `saved ${saved.status}, on the site ${shown}`];
  }],
  ["T1-11", "super_admin", "A form has a link to share", async (p) => {
    const { body } = await get(p, "/api/admin/forms?limit=100");
    const form = list(body).find((f) => f.status === "published");
    await screen(p, "/admin/form-builder");
    const copy = await main(p).getByRole("button", { name: /copy link/i }).count();
    return [copy > 0 && (await get(p, `/forms/${form.formId}`)).status === 200, `${copy} Copy link buttons, /forms/${form.formId} opens`];
  }],
  ["T1-12", "super_admin", "Committee members in the admin", async (p) => {
    await screen(p, "/admin/team");
    const text = await main(p).innerText();
    return [/committee/i.test(text), text.match(/[^\n]*committee[^\n]*/i)?.[0]];
  }],
  ["T1-15", "super_admin", "A change in the admin shows on the page", async (p) => {
    const faq = list((await get(p, "/api/admin/faqs?limit=100")).body).find((f) => f.isPublished !== false && f.status !== "draft");
    const question = `${faq.question} ${stamp}`;
    const saved = await send(p, "PUT", `/api/admin/faqs/${idOf(faq)}`, { ...faq, question });
    const shown = (await publicText(p, "/faq")).includes(stamp);
    await send(p, "PUT", `/api/admin/faqs/${idOf(faq)}`, faq);
    return [saved.status === 200 && shown, `saved ${saved.status}, on /faq ${shown}`];
  }],
  ["T1-21", "super_admin", "The guide explains how to publish a page", async (p) => {
    await screen(p, "/admin/documentation");
    const text = await main(p).innerText();
    return [/publish/i.test(text) && /page/i.test(text), text.match(/[^\n]*publish[^\n]*/i)?.[0]];
  }],
  ["Roles", "author", "An Author sees only their menu", async (p) => {
    await screen(p, "/admin");
    const menu = (await p.locator(".ant-menu:visible").first().innerText()).replace(/\s+/g, " ");
    return [/content/i.test(menu) && !/inbox|system|outreach|appearance/i.test(menu), menu];
  }],
  ["ADM-03", "super_admin", "A changed form label shows on the website", async (p) => {
    const found = list((await get(p, "/api/admin/pages?limit=500")).body).find((x) => x.slug === "donate-now");
    const page = (await get(p, `/api/admin/pages/${idOf(found)}`)).body;
    const field = (value) => {
      if (Array.isArray(value)) return value.map(field).find(Boolean);
      if (value && typeof value === "object") return value.key === "pincode" && value.label ? value : Object.values(value).map(field).find(Boolean);
      return null;
    };
    const pin = field(page.layout);
    if (!pin) return [null, "no pincode field saved on the page"];
    const before = pin.label;
    pin.label = `PIN ${stamp}`;
    const saved = await send(p, "PUT", `/api/admin/pages/${idOf(found)}`, page);
    const shown = (await get(p, "/donate-now")).text.includes(`PIN ${stamp}`);
    pin.label = before;
    await send(p, "PUT", `/api/admin/pages/${idOf(found)}`, page);
    return [saved.status === 200 && shown, `saved ${saved.status}, on the site ${shown}`];
  }],
  ["ADM-05, T3-17", "super_admin", "Submissions can't be deleted", async (p) => {
    const saw = [];
    for (const [address, api] of [["/admin/donations", "donations"], ["/admin/contacts", "contacts"], ["/admin/career-submissions", "career-submissions"], ["/admin/internship-submissions", "internship-submissions"], ["/admin/event-registrations", "event-registrations"], ["/admin/volunteers-feedback", "volunteers-feedback"]]) {
      const record = list((await get(p, `/api/admin/${api}?limit=1`)).body)[0];
      const { status } = await send(p, "DELETE", `/api/admin/${api}/${idOf(record)}`);
      await screen(p, address);
      const buttons = await main(p).getByRole("button", { name: /delete/i }).count();
      saw.push([api, status, buttons]);
    }
    return [saw.every(([, status, buttons]) => status === 405 && !buttons), JSON.stringify(saw)];
  }],
  ["BRD-22", "super_admin", "Settings for notifications, Analytics and receipts", async (p) => {
    const receipt = await get(p, "/api/admin/settings/donation-receipt");
    await screen(p, "/admin/settings/donation-receipt");
    const subject = await main(p).locator("input:visible").count();
    await screen(p, "/admin/settings/frontend-theme");
    const theme = await get(p, "/api/admin/push-notifications/settings");
    return [receipt.status === 200 && subject > 0 && theme.status === 200, `receipt ${receipt.status} with ${subject} fields, notifications ${theme.status}`];
  }],
  ["BRD-23, T3-22", "super_admin", "One search for the whole admin", async (p) => {
    await screen(p, "/admin");
    await p.keyboard.press("Control+k");
    await p.waitForTimeout(700);
    await p.keyboard.type("careers", { delay: 40 });
    await p.waitForTimeout(2000);
    const text = (await box(p).innerText()).replace(/\s+/g, " ");
    return [/career/i.test(text.replace(/^careers/i, "")), text];
  }],
  ["A2", "author", "An Author can't publish", async (p) => {
    const made = await send(p, "POST", "/api/admin/blogs", { title: `Author ${stamp}`, slug: `author-${stamp}`, content: "<p>Text</p>", status: "published" });
    const live = await get(p, `/blog/author-${stamp}`);
    return [live.status === 404, `saved with ${made.status}, the site answers ${live.status}`];
  }],
  ["A5", "super_admin", "Leaving a page without saving asks, and a title is needed", async (p) => {
    await screen(p, "/admin/pages/new");
    await button(p, /page settings/i).click();
    await p.waitForTimeout(1000);
    await box(p).locator("input:visible").first().pressSequentially("Draft page", { delay: 25 });
    await p.keyboard.press("Escape");
    await p.waitForTimeout(900);
    await p.locator(".ant-menu a[href='/admin/blogs']").first().click();
    await p.waitForTimeout(900);
    const ask = asks.test(await said(p));
    const empty = await send(p, "POST", "/api/admin/pages", { title: " ", slug: `x-${stamp}`, layout: [] });
    return [ask && empty.status >= 400, `asks ${ask}, empty title ${empty.status}`];
  }],
  ["T3-16", "super_admin", "Names on hover in the text editor", async (p) => {
    await screen(p, "/admin/blogs/new");
    const names = await p.locator(".ql-toolbar button, .ql-toolbar .ql-picker-label").evaluateAll((all) => all.map((e) => e.title || e.getAttribute("aria-label") || e.closest("[title]")?.title || ""));
    return [names.length > 5 && names.every(Boolean), `${names.length} buttons, ${names.filter((n) => !n).length} without a name`];
  }],
  ["T3-18", "super_admin", "A PDF can be uploaded", async (p) => {
    const pdf = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Count 1/Kids[3 0 R]>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF");
    const upload = (name, mimeType, buffer) => p.context().request.post(`${BASE}/api/admin/media`, { headers: { origin: BASE }, multipart: { file: { name, mimeType, buffer } } });
    const good = await upload(`test-${stamp}.pdf`, "application/pdf", pdf);
    const bad = await upload("page.html", "text/html", Buffer.from("<script>alert(1)</script>"));
    return [good.ok() && !bad.ok(), `PDF ${good.status()}, HTML file ${bad.status()} ${(await bad.text()).slice(0, 90)}`];
  }],
  ["T3-19", "super_admin", "Page settings open as a pop-up", async (p) => {
    const page = list((await get(p, "/api/admin/pages?limit=5")).body)[0];
    await screen(p, `/admin/pages/${idOf(page)}`);
    await button(p, /page settings|settings/i).click();
    await p.waitForTimeout(1200);
    const [pop, side] = [await p.locator(".ant-modal-wrap:visible").count(), await p.locator(".ant-drawer-open").count()];
    return [pop > 0 && !side, `pop-ups ${pop}, side panels ${side}`];
  }],
  ["T3-21", "super_admin", "A failed save says so", async (p) => {
    const page = list((await get(p, "/api/admin/pages?limit=5")).body)[0];
    await screen(p, `/admin/pages/${idOf(page)}`);
    await p.route("**/api/admin/pages/**", (r) => (r.request().method() === "PUT" ? r.fulfill({ status: 500, contentType: "application/json", body: '{"error":"Test failure"}' }) : r.continue()));
    await p.keyboard.press("Control+s");
    await p.waitForTimeout(1500);
    let text = await said(p);
    if (!text) {
      await button(p, /^\W*(save|update)/i).click();
      await p.waitForTimeout(1500);
      text = await said(p);
    }
    return [/could not|couldn't|test failure|failed/i.test(text), text];
  }],
  ["T3-23", "super_admin", "Edit on Our Impact and Welcome to MESCO", async (p) => {
    const saw = [];
    for (const name of ["OurImpact", "WelcometoMESCO"]) {
      await screen(p, `/admin/components/${name}/edit`);
      const text = (await main(p).innerText()).replace(/\s+/g, " ");
      saw.push([name, !/error|not found/i.test(text.slice(0, 300)) && (await main(p).locator("input,textarea").count()) > 0]);
    }
    return [saw.every(([, ok]) => ok), JSON.stringify(saw)];
  }],
  ["T3-24", "super_admin", "Counters on the search title and description", async (p) => {
    await screen(p, "/admin/blogs/new");
    const text = (await main(p).innerText()).replace(/\s+/g, " ");
    return [/\d+ ?\/ ?(60|70|160|200)/.test(text), text.match(/.{0,30}\d+ ?\/ ?(60|70|160|200).{0,20}/)?.[0] || "no counter on the first screen"];
  }],

  ["A-1", "super_admin", "Every contact message, not the newest 50", async (p) => {
    await screen(p, "/admin/contacts");
    const total = (await p.locator(".ant-pagination").first().innerText().catch(() => "")).replace(/\s+/g, " ");
    const pages = Math.max(...(total.match(/\d+/g) || [0]).map(Number));
    const search = main(p).getByPlaceholder(/search/i).first();
    await search.fill("test250@example.com");
    await p.waitForTimeout(1200);
    const old = /test250@/.test(await main(p).innerText());
    return [old, `${total}; the oldest messages ${old ? "are found" : "aren't found"} (${pages})`];
  }],
  ["A-2", "super_admin", "Publishing a post keeps unsaved edits", async (p) => {
    const made = await send(p, "POST", "/api/admin/blogs", { title: `Edits ${stamp}`, slug: `edits-${stamp}`, content: "<p>First text</p>", description: "A post", status: "draft" });
    await screen(p, `/admin/blogs/${idOf(made.body)}`);
    await p.locator("#title").fill(`Edits ${stamp} changed`);
    await p.getByRole("button", { name: /publish post/i }).last().click();
    await p.waitForTimeout(1500);
    await box(p).getByRole("button", { name: /publish|yes|ok/i }).first().click({ timeout: 2500 }).catch(() => {});
    await p.waitForTimeout(2500);
    const after = (await get(p, `/api/admin/blogs/${idOf(made.body)}`)).body;
    return [after.title?.endsWith("changed") && after.status === "published", `${after.title}, ${after.status}; ${await said(p)}`];
  }],
  ["A-3, A-18", "super_admin", "Event dates: Enter doesn't save, a typed date counts, a link must be a link", async (p) => {
    await screen(p, "/admin/events/new");
    await main(p).locator("input:visible").first().fill(`Camp ${stamp}`);
    const picker = main(p).locator(".ant-picker input").first();
    await picker.click();
    await picker.fill("2027-03-04");
    await p.keyboard.press("Enter");
    await p.waitForTimeout(900);
    const stayed = new URL(p.url()).pathname === "/admin/events/new";
    const typed = await picker.inputValue();
    const bad = await send(p, "POST", "/api/admin/events", { title: `Link ${stamp}`, slug: `link-${stamp}`, isOnline: true, eventLink: "not a link", status: "draft" });
    return [stayed && /2027/.test(typed) && bad.status === 400, `still on the form ${stayed}, date "${typed}", bad link ${bad.status} ${bad.text.slice(0, 80)}`];
  }],
  ["A-4", "super_admin", "Media settings can be saved", async (p) => {
    const now = await get(p, "/api/admin/media/settings");
    const saved = await send(p, "PUT", "/api/admin/media/settings", now.body.settings || now.body);
    return [saved.status === 200, `${saved.status} ${saved.status === 200 ? "" : saved.text.slice(0, 120)}`];
  }],
  ["A-6", "super_admin", "Closing a section with changes asks", async (p) => {
    const page = list((await get(p, "/api/admin/pages?limit=100")).body).find((x) => x.slug === "faq") || {};
    await screen(p, `/admin/pages/${idOf(page)}`);
    await p.getByRole("button", { name: /^edit/i }).first().click();
    await p.waitForTimeout(1800);
    await box(p).locator("input[type=text]:visible, textarea:visible, input:not([type]):visible").first().pressSequentially("abc", { delay: 25 });
    await p.waitForTimeout(500);
    await p.keyboard.press("Escape");
    await p.waitForTimeout(800);
    const text = await said(p);
    return [/without|unsaved|lose|lost|discard/i.test(text), text || "nothing asked"];
  }],
  ["A-7", "super_admin", "Exports: everything, and no formulas", async (p) => {
    const csv = await send(p, "POST", "/api/admin/contacts/export", { format: "csv" });
    const rows = csv.text.trim().split("\n").length;
    const formula = csv.text.match(/(^|,)"?[=@][A-Za-z]/m);
    return [csv.status === 200 && rows > 180 && !formula, `${csv.status}, ${rows} lines, formula ${Boolean(formula)}`];
  }],
  ["A-8", "super_admin", "Half-finished events and forms can't slip through", async (p) => {
    const event = await send(p, "POST", "/api/admin/events", { title: `No date ${stamp}`, slug: `no-date-${stamp}`, status: "draft", description: "x" });
    await screen(p, `/admin/events/${idOf(event.body)}`);
    await p.getByRole("button", { name: /publish event/i }).last().click();
    await p.waitForTimeout(1200);
    const ask = /without a date/i.test(await said(p));
    const form = await send(p, "POST", "/api/admin/forms", {});
    const formId = form.body.formId || form.body.form?.formId || form.body.item?.formId;
    const publish = await send(p, "POST", `/api/admin/forms/${formId}/publish`, {});
    return [ask && publish.status >= 400, `event asks ${ask}, unnamed form ${publish.status} ${publish.text.slice(0, 100)}`];
  }],
  ["A-9, A-16", "super_admin", "Footer refuses a junk email, an empty Donate label falls back", async (p) => {
    const footer = (await get(p, "/api/admin/appearance/footer")).body;
    const props = footer.defaultProps || footer.item?.defaultProps || footer;
    const junk = await send(p, "PUT", "/api/admin/appearance/footer", { defaultProps: { ...props, footerEmail: "not an email" } });
    const header = (await get(p, "/api/admin/appearance/header")).body;
    const empty = JSON.parse(JSON.stringify(header).replace(/"([a-zA-Z]*[dD]onate[a-zA-Z]*(?:Label|Text))":"[^"]*"/g, '"$1":""'));
    const saved = await send(p, "PUT", "/api/admin/appearance/header", empty);
    await screen(p, "/faq");
    const names = await p.locator("header a[href*=donate]:visible").allInnerTexts();
    await p.screenshot({ path: path.join(OUT, "A-16-header.png") });
    await send(p, "PUT", "/api/admin/appearance/header", header);
    return [junk.status === 400 && names.length > 0 && names.every((n) => n.trim()), `junk email ${junk.status}; emptied label (${saved.status}) shows "${names.join(", ")}"`];
  }],
  ["A-10, A-19", "super_admin", "Menu editor: Indent goes one level, Save stays in view", async (p) => {
    await screen(p, "/admin/menus");
    await button(main(p), /edit/i).click();
    await p.waitForTimeout(2500);
    await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await p.waitForTimeout(600);
    const save = await button(p, /^\W*save/i).boundingBox();
    const seen = Boolean(save) && save.y > 0 && save.y < 900;
    return [seen, `at the end of the list Save is at ${Math.round(save?.y)} of 900 (Indent: test:page-editor)`];
  }],
  ["A-11", "super_admin", "Dashboard numbers open the matching list", async (p) => {
    await screen(p, "/admin");
    const links = await main(p).locator("a[href*='/admin/donations'], a[href*='/admin/subscribers']").evaluateAll((all) => all.map((a) => a.getAttribute("href")));
    return [links.some((l) => /month=\d{4}-\d\d/.test(l)), [...new Set(links)].join(" ")];
  }],
  ["A-15", "super_admin", "Closing a window with something typed asks first", async (p) => {
    const saw = [];
    for (const [name, address, opener] of POPUP_FORMS) saw.push([name, await asksBeforeClosing(p, address, opener).catch((e) => `not tried: ${e.message.split("\n")[0].slice(0, 60)}`)]);
    // Gallery editor, and a picture's details.
    const gallery = list((await get(p, "/api/admin/galleries")).body)[0];
    saw.push(["Gallery", await asksBeforeClosing(p, `/admin/gallery/${idOf(gallery)}/edit`, /edit|settings/i).catch((e) => `not tried: ${e.message.split("\n")[0].slice(0, 60)}`)]);
    return [saw.every(([, ok]) => ok === true), JSON.stringify(saw)];
  }],
  ["A-17", "super_admin", "A pop-up with only words opens", async (p) => {
    const all = list((await get(p, "/api/admin/popups")).body);
    return [null, `${all.length} pop-ups: ${JSON.stringify(all[0] || {}).slice(0, 200)}`];
  }],
  ["A-20", "super_admin", "Volunteer feedback: the message shows", async (p) => {
    await screen(p, "/admin/volunteers-feedback");
    const cell = main(p).locator("td").filter({ hasText: "I enjoyed the camp" }).first();
    const at = await cell.boundingBox();
    return [Boolean(at) && at.width > 120 && at.x + 60 < 1366, `the message column is ${Math.round(at?.width)} px wide`];
  }],
  ["A-21", "super_admin", "Keyboard: skip link, and where you are in the menu", async (p) => {
    await screen(p, "/admin/faqs");
    await p.keyboard.press("Tab");
    const first = await p.evaluate(() => document.activeElement.textContent.trim());
    const here = await p.locator(".ant-menu-item-selected").allInnerTexts();
    return [/skip/i.test(first) && here.length > 0, `first Tab "${first}", current "${here.join(", ")}"`];
  }],
  ["N-49", "super_admin", "A newly uploaded PDF can be found by its text", async (p) => {
    const word = `zebrawood${stamp}`;
    const stream = `BT /F1 12 Tf 20 100 Td (Annual report about ${word} and scholarships) Tj ET`;
    const pdf = Buffer.from(`%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Count 1/Kids[3 0 R]>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 400 200]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj\n4 0 obj<</Length ${stream.length}>>stream\n${stream}\nendstream endobj\n5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF`);
    const upload = await p.context().request.post(`${BASE}/api/admin/media`, { headers: { origin: BASE }, multipart: { file: { name: `annual-report-${stamp}.pdf`, mimeType: "application/pdf", buffer: pdf } } });
    await p.waitForTimeout(4000);
    const found = (await publicText(p, `/search?q=${word}`)).match(new RegExp(`.{0,60}about ${word}.{0,30}`, "i"));
    return [upload.ok() && Boolean(found), `upload ${upload.status()}, search ${found?.[0] || "finds nothing"}`];
  }],
  ["N-50", "visitor", "Signed-in screens can't be reached with a made-up header", async (p) => {
    const saw = [];
    for (const address of ["/admin", "/admin/donations", "/api/admin/donations", "/api/admin/users"]) {
      const answer = await fetch(BASE + address, { redirect: "manual", headers: { "x-middleware-subrequest": Array(5).fill("middleware").join(":") } });
      saw.push([address, answer.status]);
    }
    await p.goto(`${BASE}/admin/login`);
    return [saw.every(([, status]) => status >= 300 && status < 400), JSON.stringify(saw)];
  }],
  ["A-22", "super_admin", "Archived filter on Careers and Internships", async (p) => {
    const saw = [];
    for (const address of ["/admin/career-submissions", "/admin/internship-submissions"]) {
      await screen(p, address);
      await main(p).locator(".ant-select").filter({ hasText: /status|all/i }).first().click();
      await p.waitForTimeout(500);
      saw.push(/archived/i.test((await p.locator(".ant-select-dropdown:visible").allInnerTexts()).join(" ")));
    }
    return [saw.every(Boolean), saw.join(", ")];
  }],
];

(async () => {
  const wanted = ONLY && ONLY.split(",");
  fs.mkdirSync(OUT, { recursive: true });
  const lines = [];
  const browser = await chromium.launch();
  try {
    const signedIn = {};
    const contextFor = async (role) => {
      if (!signedIn[role]) {
        const context = await browser.newContext({ viewport: { width: 1366, height: 900 } });
        if (role === "visitor") return (signedIn[role] = context);
        const tab = await context.newPage();
        await tab.goto(`${BASE}/admin/login`);
        await tab.waitForTimeout(1500);
        await tab.locator('input[type="email"], input#email').first().fill(`${role}@example.com`);
        await tab.locator('input[type="password"]').first().fill(PASSWORD);
        await tab.keyboard.press("Enter");
        await tab.waitForURL((u) => !u.pathname.includes("/login"), { timeout: 30000 });
        await tab.close();
        signedIn[role] = context;
      }
      return signedIn[role];
    };
    for (const [ref, role, what, look] of CHECKS) {
      if (wanted && !ref.split(/,\s*/).some((r) => wanted.includes(r))) continue;
      const p = await (await contextFor(role)).newPage();
      p.setDefaultTimeout(12000);
      let verdict = "FAILED";
      let saw = "";
      try {
        const [ok, text] = await look(p);
        verdict = ok === null ? "look" : ok ? "yes" : "no";
        saw = text;
      } catch (error) {
        saw = error.message.split("\n")[0];
      }
      await p.screenshot({ path: path.join(OUT, `${ref.split(/\W/).slice(0, 2).join("-")}.png`) }).catch(() => {});
      await p.close({ runBeforeUnload: false });
      const line = `${verdict.padEnd(6)} ${ref} | ${what} | ${String(saw).replace(/\s+/g, " ").slice(0, 330)}`;
      lines.push(line);
      console.log(line);
      fs.writeFileSync(path.join(OUT, "requirements-admin.md"), `# Admin points on ${BASE}, ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC\n\n${lines.map((l) => `- ${l}`).join("\n")}\n`);
    }
  } finally {
    await browser.close();
  }
})();

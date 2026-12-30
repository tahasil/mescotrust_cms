#!/usr/bin/env node
/**
 * Stranger check: opens public pages the way a first-time visitor does (no
 * cookie choice made, no popup dismissed) at phone and desktop size, and writes
 * down what a careful tester would report.
 *
 *   node stranger-check.js <site address> --out <folder> [--all | --pages /a,/b] [--sizes phone,desktop]
 *
 * Run it from the project folder: it uses the project's own Playwright and axe.
 * Safe on a live site: everything except GET is stopped inside the browser, so
 * no form, payment or email is ever sent. Results: <folder>/report.md,
 * findings.json and a screenshot per page and size.
 */
const fs = require("fs");
const path = require("path");
const { createRequire } = require("module");

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const at = args.indexOf(`--${name}`);
  return at < 0 ? fallback : args[at + 1];
};
const BASE = (args[0] || "").replace(/\/$/, "");
const OUT = option("out", "");
if (!/^https?:\/\//.test(BASE) || !OUT) {
  console.error("Usage: node stranger-check.js <site address> --out <folder> [--all | --pages /a,/b] [--sizes phone,desktop]");
  process.exit(2);
}
const ORIGIN = new URL(BASE).origin;
const fromProject = createRequire(path.join(process.cwd(), "package.json"));
const { chromium } = fromProject("@playwright/test");
const AXE = fs.readFileSync(fromProject.resolve("axe-core/axe.min.js"), "utf8");

const ALL_SIZES = {
  phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  desktop: { viewport: { width: 1280, height: 800 } },
};
const SIZES = option("sizes", "phone,desktop").split(",");
const PAGES_AT_ONCE = 3;
// Pages a sitemap leaves out.
const EXTRA_PAGES = ["/", "/donate-now", "/my-donations", "/alumni/account", "/search?q=scholarship"];

// Typed into every field, one round each.
const JUNK = ["0000000000", "00000", "123", "!!!!", "999999999999"];
// Then ordinary details, which no field should refuse. The curly apostrophe is
// what an iPhone types.
const REAL = [
  [/e-?mail/i, ["asha.dsouza@example.com"]],
  [/phone|mobile|whatsapp|\btel$/i, ["9876543210", "+91 98765 43210", "+971 50 123 4567"]],
  [/pin ?code|postcode/i, ["400001"]],
  [/\bpan\b/i, ["ABCDE1234F"]],
  [/\bcity|location/i, ["Navi Mumbai"]],
  [/\bstate\b/i, ["Jammu & Kashmir"]],
  [/country/i, ["India"]],
  [/\bage\b/i, ["30"]],
  [/hours|availability|quantity|students/i, ["10"]],
  [/amount|₹/i, ["500"]],
  [/url|link|website/i, ["https://example.com/asha"]],
  [/full name|your name|^name|donor name/i, ["Asha Khan", "Asha D\u2019Souza", "Mohammed K."]],
];
const ORDINARY_TEXT = "An ordinary answer";

const RULES = {
  "check failed": "The page couldn't be checked. Open it by hand.",
  "popups on top of each other": "Two popups are open at once and one hides the other.",
  "covered control": "A button is hidden behind something else, so it can't be pressed.",
  "site name twice": "The browser tab says the site's name twice.",
  "already chosen on opening": "Something is selected, or a total shows, before the visitor has done anything.",
  "limit not shown": "An amount over the limit says nothing until Donate is pressed.",
  "silent until the button": "Leaving the field with a wrong value says nothing. The message only comes after the button is pressed.",
  "junk accepted": "The field took this without a word, and it isn't a free-text field.",
  "form went through with junk": "The page let it go with junk in every field. The server may still refuse it: try it on a test copy.",
  "real details refused": "An ordinary answer was turned away.",
  "typing changed": "What stayed in the field isn't what was typed, and nothing said so.",
  "error not announced": "Nothing ties the message to its field or reads it out, so a screen reader user misses it.",
  "sent without signing in": "The server sent this to someone who hasn't signed in. Check that each one is meant to be public.",
  "disabled with no reason": "A greyed-out button that doesn't say what's missing.",
  "same icon on every card": "Cards that should look different share one icon.",
  keyboard: "Pressing a key does something else than a click would.",
  "phone menu": "Links in the phone menu that can't be seen once their group is opened.",
  "mouse only": "It can be clicked but not reached with Tab, so a keyboard user can't open it.",
  "skipped by Tab": "Tab jumps past these until the page has been scrolled to them.",
  "invisible when focused": "Tab reaches this, but nothing shows on the screen, so a keyboard user is lost.",
  "same name on every button": "A screen reader lists several buttons with one name and no way to tell them apart.",
  accessibility: "Found by axe (WCAG 2.1 A and AA).",
  "shadow on the edge": "Something waiting just off-screen casts its shadow over the page.",
  "sideways scroll": "The page is wider than the screen.",
  "failed request": "Something the page asked for returned an error.",
  "page error": "An error in the browser console.",
  "form not tested": "The fields couldn't be tried. Test this form by hand.",
  "free text": "Took the junk, which is normal for a message or an address. Check nothing here needs a rule.",
  "field ok": "Refused all the junk.",
};
const SENSITIVE =
  /amount|donat|purpose|scheme|email|mobile|phone|pan$|address|status|password|secret|_id$|Id$|createdBy|updatedBy/i;
const PUBLIC_APIS = /chatbot|popups|theme|galler|media|menus|appearance/;

const findings = [];
const add = (page, size, rule, message) => {
  if (findings.some((f) => f.page === page && f.size === size && f.rule === rule && f.message === message)) return;
  findings.push({ page, size, rule, message });
};
const fileName = (page) => page.replace(/\W+/g, "_").replace(/^_|_$/g, "") || "home";

/* ---- run inside the page ---- */

/** Fixed or sticky controls whose middle is covered by something else. */
function coveredControls() {
  const visible = (e) => {
    const r = e.getBoundingClientRect();
    const c = getComputedStyle(e);
    return r.width > 8 && r.height > 8 && c.visibility !== "hidden" && c.display !== "none" && +c.opacity > 0.05 && c.pointerEvents !== "none";
  };
  const layer = (e) => {
    for (let n = e; n && n !== document.body; n = n.parentElement) {
      if (["fixed", "sticky"].includes(getComputedStyle(n).position)) return n;
    }
    return null;
  };
  const name = (e) =>
    String(e.getAttribute("aria-label") || e.innerText || e.title || e.className?.baseVal || e.className || e.tagName)
      .trim()
      .replace(/\s+/g, " ")
      .slice(0, 40);
  const out = new Set();
  for (const e of document.querySelectorAll("button,a[href],input,[role=button]")) {
    const own = visible(e) && layer(e);
    if (!own) continue;
    const r = e.getBoundingClientRect();
    const x = r.x + r.width / 2;
    const y = r.y + r.height / 2;
    if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
    const top = document.elementFromPoint(x, y);
    if (!top || e.contains(top) || top.contains(e)) continue;
    // A sticky side panel that has reached the end of its section scrolls away
    // under the header like the rest of the page.
    if (getComputedStyle(own).position === "sticky" && own.getBoundingClientRect().top < parseFloat(getComputedStyle(own).top) - 1) continue;
    const over = layer(top) || top;
    if (over !== own) out.add(`"${name(e)}" is covered by "${name(over)}"`);
  }
  return [...out];
}

function overlappingPopups() {
  const open = [];
  for (const e of document.querySelectorAll("body *")) {
    const c = getComputedStyle(e);
    if (c.position !== "fixed" || c.display === "none" || c.visibility === "hidden" || +c.opacity < 0.1) continue;
    const r = e.getBoundingClientRect();
    if (r.width * r.height < innerWidth * innerHeight * 0.05 || r.height > innerHeight * 0.95 || r.top <= 5) continue;
    if (!e.innerText?.trim() || r.bottom <= 0 || r.top >= innerHeight) continue;
    open.push({ text: e.innerText.trim().replace(/\s+/g, " ").slice(0, 40), r });
  }
  const hits = [];
  open.forEach((a, i) =>
    open.slice(i + 1).forEach((b) => {
      const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.x, b.r.x);
      const h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.y, b.r.y);
      if (w > 20 && h > 20) hits.push(`"${a.text}" and "${b.text}"`);
    }),
  );
  return hits;
}

function firstLook() {
  const text = (e) => (e?.innerText || "").trim().replace(/\s+/g, " ");
  const shown = (e) => e.getClientRects().length > 0;
  const chosen = [...document.querySelectorAll("[aria-pressed=true],[aria-checked=true],input:checked,.ant-checkbox-checked")]
    .filter(shown)
    .map((e) => (e.getAttribute("aria-label") || text(e.closest("label")) || text(e) || e.name || "(unnamed)").slice(0, 60));
  const total = [...document.querySelectorAll("*")].find(
    (e) => getComputedStyle(e).position === "fixed" && /₹\s?[1-9]/.test(e.innerText || ""),
  );
  if (total) chosen.push(`a total shows before any choice: ${text(total).slice(0, 60)}`);
  const disabled = [...document.querySelectorAll("button:disabled,[aria-disabled=true]")]
    .filter((e) => shown(e) && getComputedStyle(e).opacity !== "0" && !e.title && !e.getAttribute("aria-describedby"))
    .map((e) => (text(e) || e.getAttribute("aria-label") || "").slice(0, 50))
    .filter((label) => label.length > 2);
  // Only an icon above the heading stands for the card. Icons after it mark
  // rows (person, email, phone) and are meant to repeat.
  const icons = new Map();
  for (const h of document.querySelectorAll("h3,h4,h5")) {
    const card = h.closest("[role=button],article,li,[class*=card i]");
    if (!card) continue;
    const before = (e) => e && !e.contains(h) && h.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_PRECEDING;
    const first = card.firstElementChild;
    const icon =
      [...card.querySelectorAll("svg,img")].find(before) || (before(first) && !first.innerText?.trim() ? first : null);
    if (!icon || !shown(icon)) continue;
    const key = icon.tagName === "IMG" ? icon.src : (icon.className?.baseVal ?? icon.className) + icon.innerHTML;
    icons.set(key, (icons.get(key) || new Set()).add(h.innerText.trim()));
  }
  const sameIcon = [...icons.values()].filter((s) => s.size >= 4).map((s) => `${s.size} cards (${[...s].slice(0, 2).join(", ")}...)`);
  return { chosen, disabled, sameIcon };
}

/** Numbers the forms and their typed fields, and remembers the text around each field. */
function markFields(looseFields) {
  const typed = (root) =>
    [...root.querySelectorAll("input,textarea")].filter(
      (e) =>
        !/hidden|checkbox|radio|file|search|submit|button/.test(e.type) &&
        e.getAttribute("role") !== "combobox" &&
        !e.readOnly &&
        !e.disabled &&
        e.tabIndex >= 0 && // traps for bots
        !e.closest("[aria-hidden=true]") &&
        !/^search/i.test(e.getAttribute("aria-label") || e.placeholder || "") &&
        e.getClientRects().length,
    );
  const main = document.querySelector("main") || document.body;
  const forms = [...main.querySelectorAll("form")];
  // Donate's fields aren't inside a <form>, so there the whole page is one.
  if (looseFields) forms.splice(0, forms.length, main);
  return forms
    .map((form, f) => {
      form.dataset.formNo = f;
      const fields = typed(form).map((e, n) => {
        e.dataset.fieldNo ||= `${f}-${n}-${Math.round(performance.now())}`;
        let box = e;
        while (box.parentElement && box !== form && box.parentElement.querySelectorAll("input,textarea,[role=combobox]").length <= 1) box = box.parentElement;
        const texts = [...box.querySelectorAll("*")]
          .filter((x) => !x.children.length && /\p{L}{3}/u.test(x.innerText || ""))
          .map((x) => x.innerText.trim());
        e.textBefore ??= new Set(texts);
        const label = e.labels?.[0]?.innerText || e.getAttribute("aria-label") || box.querySelector("label")?.innerText || e.placeholder || e.name || "?";
        const describedBy = (e.getAttribute("aria-describedby") || "").split(/\s+/).filter(Boolean);
        // Without noValidate the browser refuses it and reads its own message out.
        const byBrowser = e.form && !e.form.noValidate && !e.validity.valid;
        return {
          id: e.dataset.fieldNo,
          name: label.replace(/[*\n]/g, " ").trim().slice(0, 40),
          kind: `${label.replace(/[*\n]/g, " ").trim()} ${e.type}`,
          value: e.value,
          says: byBrowser ? e.validationMessage : texts.filter((t) => !e.textBefore.has(t)).join(" / ").slice(0, 110),
          announced: byBrowser || (e.getAttribute("aria-invalid") === "true" && describedBy.some((id) => document.getElementById(id)?.innerText?.trim())) || [...box.querySelectorAll("[role=alert],[aria-live]")].some((x) => x.innerText.trim()),
        };
      });
      return { form: f, fields };
    })
    .filter((f) => f.fields.length > 0);
}

/* ---- steps ---- */

async function open(browser, size, page) {
  const seen = { errors: [], failed: [], json: [], writes: [] };
  const context = await browser.newContext(ALL_SIZES[size]);
  // Headless Chromium says notifications are denied, which hides that popup.
  await context.addInitScript(() => {
    try {
      Object.defineProperty(Notification, "permission", { get: () => "default" });
    } catch {}
  });
  await context.route("**/*", (route) => {
    const request = route.request();
    if (["GET", "HEAD", "OPTIONS"].includes(request.method())) return route.continue();
    const url = new URL(request.url());
    if (url.origin === ORIGIN) seen.writes.push(`${request.method()} ${url.pathname}`);
    return route.abort();
  });
  const tab = await context.newPage();
  tab.on("console", (m) => {
    if (m.type() === "error" && !/ERR_FAILED|Failed to load resource/i.test(m.text())) seen.errors.push(m.text().slice(0, 140));
  });
  tab.on("pageerror", (e) => seen.errors.push(e.message.slice(0, 140)));
  tab.on("response", async (r) => {
    const url = new URL(r.url());
    if (url.origin !== ORIGIN) return;
    if (r.status() >= 400 && r.request().method() === "GET") seen.failed.push(`${r.status()} ${url.pathname.replace(/[a-f0-9]{24}/g, "*")}`);
    if (url.pathname.startsWith("/api/") && /json/.test(r.headers()["content-type"] || "")) {
      const body = await r.json().catch(() => null);
      if (body) seen.json.push([url.pathname, body]);
    }
  });
  await tab.goto(BASE + page, { waitUntil: "load", timeout: 60000 });
  await tab.waitForTimeout(7000); // late popups
  return { context, tab, seen };
}

async function scrollAndLook(tab, page, size, when) {
  for (const at of [0, 0.15, 0.35, 0.6, 0.85]) {
    await tab.evaluate((f) => scrollTo({ top: (document.body.scrollHeight - innerHeight) * f, behavior: "instant" }), at);
    await tab.waitForTimeout(700);
    for (const m of await tab.evaluate(coveredControls)) add(page, size, "covered control", `${m} (${when})`);
  }
  await tab.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
}

async function lookAround(tab, page, size, seen) {
  for (const m of await tab.evaluate(overlappingPopups)) add(page, size, "popups on top of each other", m);
  await tab.screenshot({ path: path.join(OUT, `${size}-${fileName(page)}.png`) });
  const look = await tab.evaluate(firstLook);
  const title = await tab.title();
  const names = title.split(/\s[|\u2013\u2014-]\s/);
  if (new Set(names).size < names.length) add(page, size, "site name twice", title);
  for (const m of look.chosen) add(page, size, "already chosen on opening", m);
  for (const m of look.disabled) add(page, size, "disabled with no reason", m);
  for (const m of look.sameIcon) add(page, size, "same icon on every card", m);

  await scrollAndLook(tab, page, size, "nothing dismissed");
  const accept = tab.getByRole("button", { name: /accept all/i }).first();
  if (await accept.count()) {
    await accept.click({ timeout: 4000 }).catch(() => add(page, size, "covered control", "the cookie banner's Accept can't be pressed"));
    await tab.waitForTimeout(2000);
    await scrollAndLook(tab, page, size, "after accepting cookies");
  }
  for (const m of await tab.evaluate(() =>
    [...document.querySelectorAll("body *")]
      .filter((e) => {
        const c = getComputedStyle(e);
        const r = e.getBoundingClientRect();
        return c.boxShadow !== "none" && c.visibility !== "hidden" && +c.opacity > 0.05 && r.height > innerHeight / 2 && r.width > 40 && (Math.abs(r.left - innerWidth) < 3 || Math.abs(r.right) < 3);
      })
      .map((e) => String(e.className).slice(0, 60)),
  )) add(page, size, "shadow on the edge", m);
  const wider = await tab.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  if (wider > 2) add(page, size, "sideways scroll", `${wider}px`);
  for (const m of new Set(seen.failed)) add(page, size, "failed request", m);
  // Sections fade in as they're reached, and axe skips what isn't showing yet.
  const height = await tab.evaluate(() => document.body.scrollHeight);
  for (let y = 0; y < height; y += 350) {
    await tab.evaluate((top) => scrollTo({ top, behavior: "instant" }), y);
    await tab.waitForTimeout(150);
  }
  await tab.waitForTimeout(1200);
  // Read before axe runs: axe itself trips the site's content security policy.
  for (const m of new Set(seen.errors)) add(page, size, "page error", m);
  await tab.evaluate(AXE);
  const problems = await tab.evaluate(() =>
    window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] }).then((r) =>
      r.violations.flatMap((v) =>
        v.nodes.map((n) => {
          const c = n.any[0]?.data || {};
          const tag = n.html.replace(/\s+/g, " ").replace(/\bjsx-\w+ ?/g, "").slice(0, 90);
          return `${v.impact} ${v.id}: ${tag}${c.contrastRatio ? ` (${c.fgColor} on ${c.bgColor}, ${c.contrastRatio}:1)` : ""}`;
        }),
      ),
    ),
  );
  const seenProblems = {};
  for (const m of problems) {
    const key = m.replace(/>[^<]*/g, ">").replace(/(href|id|src)="[^"]*"?/g, ""); // the same element in a list, once
    if (!seenProblems[key]) add(page, size, "accessibility", m);
    seenProblems[key] = true;
  }
}

/** Tab to a control inside something clickable and press it: the outer one mustn't react. */
async function tryKeyboard(tab, page, size) {
  const outer = tab.locator("main [aria-pressed=false][role=button]").first();
  if (!(await outer.count())) return;
  const pressed = () => tab.locator("main [aria-pressed=true][role=button]").count();
  const before = await pressed();
  await outer.focus({ timeout: 2000 }).catch(() => {});
  await tab.keyboard.press("Enter");
  await tab.waitForTimeout(500);
  if ((await pressed()) !== before + 1) return add(page, size, "keyboard", "Enter on a card doesn't choose it");
  await tab.keyboard.press("Tab");
  const inner = await tab.evaluate(() => document.activeElement?.getAttribute("aria-label") || document.activeElement?.innerText?.trim().slice(0, 40) || "");
  if (/increase|decrease|quantity/i.test(inner)) {
    await tab.keyboard.press("Enter");
    await tab.waitForTimeout(500);
    if ((await pressed()) !== before + 1) add(page, size, "keyboard", `Enter on "${inner}" undid the choice`);
  }
  const seen = await tab.evaluate(() =>
    window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] }).then((result) => result.violations.flatMap((v) => v.nodes.map((n) => `${v.impact} ${v.id} once something is chosen: ${n.html.replace(/\s+/g, " ").slice(0, 90)}`))),
  );
  for (const m of seen) add(page, size, "accessibility", m);
}

async function tryForm(tab, page, size, seen, formNo, looseFields = false) {
  // Sections fade in when scrolled to; until then their button can't be pressed.
  await tab.locator("main form").nth(formNo).scrollIntoViewIfNeeded({ timeout: 4000 }).catch(() => {});
  await tab.waitForTimeout(1500);
  const read = async () => (await tab.evaluate(markFields, looseFields)).find((f) => f.form === formNo)?.fields || [];
  const fill = async (fields, valueFor) => {
    for (const f of fields) await tab.locator(`[data-field-no="${f.id}"]`).fill(valueFor(f), { timeout: 2000 }).catch(() => {});
  };
  const form = tab.locator(`[data-form-no="${formNo}"]`);
  const submit = async () => {
    const button = looseFields
      ? form.getByRole("button", { name: /^donate( now)?$/i }).last()
      : form.locator('button[type="submit"],input[type="submit"]').last();
    const sentBefore = seen.writes.length;
    await button.click({ timeout: 4000 });
    await tab.waitForTimeout(1200);
    return seen.writes.slice(sentBefore).filter((w) => !/push|chatbot/.test(w));
  };

  const fields = await read();
  const label = `form ${formNo + 1} (${fields.map((f) => f.name).slice(0, 3).join(", ")})`;
  const accepted = {};
  const messages = {};
  const announced = {};

  // A mistake should show when the visitor leaves the field, before any button.
  const onLeaving = {};
  for (const f of fields) {
    const field = tab.locator(`[data-field-no="${f.id}"]`);
    if (!(await field.click({ timeout: 2000 }).then(() => true, () => false))) continue;
    await tab.keyboard.type("!!!!", { delay: 25 });
    await tab.keyboard.press("Tab");
    await tab.waitForTimeout(500);
    onLeaving[f.id] = (await read()).find((now) => now.id === f.id)?.says || "";
  }
  await submit().catch(() => {}); // a button that can't be pressed is reported below
  for (const f of await read()) {
    if (f.id in onLeaving && f.says && !onLeaving[f.id]) add(page, size, "silent until the button", `${f.name}: "${f.says}"`);
  }
  // Error messages only exist now, so the first axe run never saw them.
  await tab.evaluate(AXE).catch(() => {});
  const faint = await tab.evaluate((no) => {
    const form = document.querySelector(`[data-form-no="${no}"]`);
    if (!form || !window.axe) return [];
    return window.axe.run(form, { runOnly: ["color-contrast"] }).then((result) =>
      result.violations.flatMap((v) => v.nodes.map((n) => `with errors showing: "${(n.html.match(/>([^<]{3,60})/) || [])[1] || n.html.slice(0, 60)}" ${n.any[0]?.data?.contrastRatio}:1`)),
    );
  }, formNo).catch(() => []);
  for (const m of faint) add(page, size, "accessibility", m);

  for (const junk of JUNK) {
    await fill(fields, () => junk);
    try {
      for (const w of await submit()) add(page, size, "form went through with junk", `${label}: "${junk}" in every field, ${w}`);
    } catch (e) {
      add(page, size, "form not tested", `${label}: the button couldn't be pressed (${e.message.split("\n")[0].slice(0, 60)})`);
      return;
    }
    for (const f of await read()) {
      if (f.says && f.value) {
        messages[f.id] ||= f.says;
        announced[f.id] ||= f.announced;
      } else if (f.value === junk) (accepted[f.id] ||= []).push(junk);
    }
  }
  for (const f of fields) {
    const hasFormat = REAL.some(([pattern]) => pattern.test(f.kind));
    if (accepted[f.id]) add(page, size, hasFormat ? "junk accepted" : "free text", `${f.name}: ${accepted[f.id].join(", ")}${messages[f.id] ? ` (it does say "${messages[f.id]}" for the rest)` : ""}`);
    else if (messages[f.id]) add(page, size, "field ok", `${f.name}: "${messages[f.id]}"`);
    if (messages[f.id] && !announced[f.id]) add(page, size, "error not announced", `${f.name}: "${messages[f.id]}"`);
  }

  for (let round = 0; round < 3; round += 1) {
    const typed = {};
    const valueFor = (f) => {
      const options = REAL.find(([pattern]) => pattern.test(f.kind))?.[1] || [ORDINARY_TEXT];
      return (typed[f.id] = options[Math.min(round, options.length - 1)]);
    };
    const now = await read();
    // Clicked and typed like a person: fill() skips a field's length limit, and
    // typing straight after it loses keys no person would.
    for (const f of now) {
      const text = valueFor(f);
      const field = tab.locator(`[data-field-no="${f.id}"]`);
      if (!(await field.click({ timeout: 2000 }).then(() => true, () => false))) {
        await field.fill(text, { timeout: 2000 }).catch(() => {});
        continue;
      }
      await tab.keyboard.press("ControlOrMeta+a");
      await tab.keyboard.press("Backspace");
      await tab.keyboard.type(text, { delay: 25 });
    }
    for (const f of await read()) {
      const plain = (v) => v.replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();
      // Dropping +91 is fine, losing digits from the end isn't.
      if (typed[f.id] && f.value && !plain(typed[f.id]).endsWith(plain(f.value))) add(page, size, "typing changed", `${f.name}: "${typed[f.id]}" became "${f.value}"`);
    }
    const sent = await submit().catch(() => []);
    if (sent.length) continue; // the page was happy; any message now is about the blocked send
    for (const f of await read()) {
      if (f.says && typed[f.id] && f.value) add(page, size, "real details refused", `${f.name}: "${typed[f.id]}" got "${f.says}"`);
    }
  }
}

/** Donate only: a new donor, an amount over the limit, then an existing donor. */
async function tryDonate(tab, page, size, seen) {
  const pick = async (type) => {
    const select = tab.locator(".ant-select").filter({ hasText: /Select donor type|New Donor|Existing Donor/ }).first();
    await select.evaluate((e) => e.scrollIntoView({ block: "center", behavior: "instant" }));
    await select.locator(".ant-select-selector").click({ force: true });
    await tab.locator(`.ant-select-dropdown:visible .ant-select-item-option[title="${type}"]`).first().click();
    await tab.waitForTimeout(800);
  };
  await pick("New Donor");
  await tab.screenshot({ path: path.join(OUT, `${size}-${fileName(page)}-new-donor.png`), fullPage: true });

  const other = tab.getByRole("button", { name: /other amount/i }).first();
  if (await other.count()) {
    await other.click();
    await tab.waitForTimeout(500);
    const amount = tab.locator('main input[inputmode="decimal"]:visible').first();
    await amount.fill("99999999999");
    await tab.waitForTimeout(800);
    const said = await tab.evaluate(() => /crore|maximum|limit|up to ₹/i.test((document.querySelector("main") || document.body).innerText));
    if (!said) add(page, size, "limit not shown", "₹99999999999 typed as Other Amount");
    await tab.screenshot({ path: path.join(OUT, `${size}-${fileName(page)}-over-limit.png`) });
    await amount.fill("500");
  } else add(page, size, "form not tested", "no Other Amount card found, so the amount limit wasn't tried");

  await tryForm(tab, page, size, seen, 0, true);

  seen.json.length = 0;
  await tab.goto(BASE + page);
  await tab.waitForTimeout(3000);
  await pick("Existing Donor");
  const lookup = tab.locator("label", { hasText: /Email \/ Mobile/ }).locator("..").locator("input").first();
  await lookup.fill("probe.person@example.com"); // made up: only a local test database holds this donor
  await lookup.blur();
  await tab.waitForTimeout(2500);
  await tab.screenshot({ path: path.join(OUT, `${size}-${fileName(page)}-existing-donor.png`), fullPage: true });
}

function whatTheServerSent(page, size, seen) {
  const walk = (value, at, out) => {
    if (value && typeof value === "object") {
      for (const key in value) walk(value[key], Array.isArray(value) ? at : [at, key].filter(Boolean).join("."), out);
    } else if (value !== "" && value != null && value !== false) out.push([at, value]);
    return out;
  };
  const sent = {};
  for (const [url, body] of seen.json) {
    if (PUBLIC_APIS.test(url)) continue;
    for (const [key, value] of walk(body, "", [])) {
      if (SENSITIVE.test(key.split(".").pop()) && !/\*{3,}/.test(String(value))) (sent[url] ||= new Set()).add(key);
    }
  }
  for (const url in sent) add(page, size, "sent without signing in", `${url}: ${[...sent[url]].slice(0, 12).join(", ")}`);
}

/** Things that open on a click but can't be reached with Tab: a plain box with a click on it. */
function mouseOnly() {
  const KEYS = 'a[href], button, input, select, textarea, label, summary, iframe, video, [contenteditable=true], [tabindex]:not([tabindex="-1"])';
  const out = new Set();
  for (const e of document.querySelectorAll("header *, main *, footer *")) {
    const style = getComputedStyle(e);
    if (style.cursor !== "pointer" || style.visibility === "hidden") continue;
    if (e.parentElement && getComputedStyle(e.parentElement).cursor === "pointer") continue; // only the outermost one
    const box = e.getBoundingClientRect();
    if (box.width < 12 || box.height < 12 || e.closest(KEYS) || e.closest("[aria-hidden=true]") || e.querySelector(KEYS)) continue;
    const text = (e.getAttribute("aria-label") || e.innerText || e.querySelector("img")?.alt || "").replace(/\s+/g, " ").trim();
    out.add(`"${text.slice(0, 50) || String(e.className).slice(0, 50)}"`);
  }
  return [...out];
}

/** On a page nobody has scrolled yet, controls that Tab skips and that only appear on scrolling. */
async function trySkipped(context, page, size) {
  const tab = await context.newPage();
  try {
    await tab.goto(BASE + page, { waitUntil: "load" });
    await tab.waitForTimeout(1500);
    await tab.keyboard.press("Tab");
    await tab.waitForTimeout(600);
    const skipped = await tab.evaluate(async () => {
      const hidden = [...document.querySelectorAll("main a[href], main button, main input, main select, main textarea")].filter(
        (e) => !e.closest("[aria-hidden=true]") && e.tabIndex >= 0 && e.getClientRects().length && getComputedStyle(e).visibility === "hidden",
      );
      for (let y = 0; y < document.body.scrollHeight; y += innerHeight * 0.6) {
        scrollTo(0, y);
        await new Promise((done) => setTimeout(done, 120));
      }
      await new Promise((done) => setTimeout(done, 900));
      return hidden
        .filter((e) => getComputedStyle(e).visibility !== "hidden")
        .map((e) => (e.getAttribute("aria-label") || e.innerText || e.name || e.tagName).replace(/\s+/g, " ").trim().slice(0, 40));
    });
    if (skipped.length) add(page, size, "skipped by Tab", `${skipped.length} not reached until scrolled to: ${skipped.slice(0, 5).join(", ")}`);
  } finally {
    await tab.close();
  }
}

/** Opens the phone menu and every group in it: each link must really be showing, not cut off by its box. */
async function tryPhoneMenu(context, page, size) {
  const tab = await context.newPage();
  try {
    await tab.goto(BASE + page, { waitUntil: "load" });
    await tab.waitForTimeout(1500);
    await tab.getByRole("button", { name: /^(reject|accept)/i }).first().click({ timeout: 3000 }).catch(() => {});
    const opener = tab.locator('header button[aria-label*="menu" i]:visible').first();
    if (!(await opener.count())) return add(page, size, "phone menu", "no menu button found");
    await opener.click();
    await tab.waitForTimeout(700);
    const groups = await tab.evaluate(() => {
      const open = (e) => e.getClientRects().length && getComputedStyle(e).visibility !== "hidden";
      return [...document.querySelectorAll("button[aria-expanded=false]")].filter((e) => open(e) && e.innerText.trim()).map((e, i) => (e.setAttribute("data-menu-group", i), e.innerText.trim()));
    });
    for (const [i, group] of groups.entries()) {
      await tab.locator(`[data-menu-group="${i}"]`).click({ timeout: 4000 }).catch(() => add(page, size, "phone menu", `"${group}" can't be opened`));
      await tab.waitForTimeout(600);
      const cut = await tab.evaluate((n) => {
        const box = document.querySelector(`[data-menu-group="${n}"]`).parentElement;
        return [...box.querySelectorAll("a[href]")]
          .filter((link) => {
            const at = link.getBoundingClientRect();
            for (let x = link.parentElement; x && x !== document.body; x = x.parentElement) {
              const r = x.getBoundingClientRect();
              if (getComputedStyle(x).overflowY === "hidden" && at.bottom > r.bottom + 2) return true;
            }
            return !at.height;
          })
          .map((link) => link.innerText.trim());
      }, i);
      if (cut.length) add(page, size, "phone menu", `cut off under "${group}": ${cut.join(", ")}`);
    }
  } finally {
    await tab.close();
  }
}

/** Buttons that only appear under the mouse, and rows of buttons that all have one name. */
async function tryFocus(tab, page, size) {
  await tab.keyboard.press("Tab"); // from here on focus() counts as coming from the keyboard
  const found = await tab.evaluate(async () => {
    const wait = (ms) => new Promise((done) => setTimeout(done, ms));
    const controls = [...document.querySelectorAll("main a[href], main button, main input, main select, main textarea")].filter(
      (e) => !e.disabled && e.tabIndex >= 0 && !e.closest("[aria-hidden=true], form, .ant-select") && e.getClientRects().length,
    );
    const nameOf = (e) => (e.getAttribute("aria-label") || e.innerText || e.title || "").replace(/\s+/g, " ").trim();
    const kinds = new Map();
    for (const e of controls) if (!kinds.has(e.className)) kinds.set(e.className, e);
    const invisible = [];
    for (const e of [...kinds.values()].slice(0, 40)) {
      let hidden = false;
      // Twice, because a slider may change slides during the first look.
      for (let look = 0; look < 2; look += 1) {
        e.focus();
        if (document.activeElement !== e) break;
        await wait(700 + look * 1000);
        const box = e.getBoundingClientRect();
        let seen = 1;
        for (let x = e; x; x = x.parentElement) seen *= Number(getComputedStyle(x).opacity);
        hidden = document.activeElement === e && (seen < 0.1 || box.width < 4 || box.height < 4);
        if (!hidden) break;
      }
      if (hidden) invisible.push(nameOf(e) || e.outerHTML.slice(0, 80));
    }
    const names = {};
    for (const e of controls) if (e.tagName === "BUTTON" && nameOf(e)) names[nameOf(e)] = (names[nameOf(e)] || 0) + 1;
    return { invisible, repeated: Object.entries(names).filter(([, n]) => n > 2).map(([name, n]) => `"${name}" x ${n}`) };
  });
  for (const m of found.invisible) add(page, size, "invisible when focused", m);
  for (const m of found.repeated) add(page, size, "same name on every button", m);
}

let menuTried = false; // the menu is the same on every page

async function checkPage(browser, size, page) {
  let session;
  try {
    session = await open(browser, size, page);
    const { tab, seen } = session;
    await lookAround(tab, page, size, seen);
    for (const m of await tab.evaluate(mouseOnly)) add(page, size, "mouse only", m);
    if (size === "phone" && !menuTried) {
      menuTried = true;
      await tryPhoneMenu(session.context, page, size);
    }
    if (size === "desktop") await trySkipped(session.context, page, size);
    await tryFocus(tab, page, size);
    const isDonate = await tab.locator(".ant-select").filter({ hasText: "Select donor type" }).count();
    if (await tab.locator("main [aria-pressed=false][role=button]").count()) {
      await tryKeyboard(tab, page, size);
      await tab.goto(BASE + page);
      await tab.waitForTimeout(3000);
    }
    if (isDonate) await tryDonate(tab, page, size, seen);
    else {
      const forms = await tab.evaluate(markFields, false);
      for (const [index, { form }] of forms.entries()) {
        // The blocked send from the form before can leave the page broken.
        if (index > 0) {
          await tab.goto(BASE + page);
          await tab.waitForTimeout(3000);
        }
        await tryForm(tab, page, size, seen, form);
      }
    }
    whatTheServerSent(page, size, seen);
  } catch (e) {
    add(page, size, "check failed", e.message.split("\n")[0].slice(0, 200));
  }
  await session?.context.close();
  console.log(`${size} ${page}: ${findings.filter((f) => f.page === page && f.size === size && !["field ok", "free text"].includes(f.rule)).length} to look at`);
}

/** Every page in the sitemap, but only two of each long list (posts, events). */
async function allPages() {
  const xml = await (await fetch(`${BASE}/sitemap.xml`)).text();
  const paths = [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => new URL(m[1]).pathname);
  const perList = {};
  return paths.filter((p) => {
    const list = /^\/(blog|events|alumni\/posts)\/./.exec(p)?.[1];
    if (!list) return true;
    perList[list] = (perList[list] || 0) + 1;
    return perList[list] <= 2;
  });
}

function report(pages) {
  const lines = [`# Stranger check: ${BASE}`, "", `${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC, ${pages.length} pages, ${SIZES.join(" and ")}.`, ""];
  for (const [rule, meaning] of Object.entries(RULES)) {
    const byMessage = new Map();
    for (const f of findings.filter((x) => x.rule === rule)) {
      const where = byMessage.get(f.message) || new Map();
      where.set(f.page, [...(where.get(f.page) || []), f.size]);
      byMessage.set(f.message, where);
    }
    if (!byMessage.size) continue;
    lines.push(`## ${rule} (${byMessage.size})`, "", meaning, "");
    for (const [message, where] of byMessage) {
      const places = [...where].map(([page, sizes]) => (sizes.length === SIZES.length ? page : `${page} (${sizes.join(", ")})`));
      lines.push(`- ${message}. ${places.length > 5 ? `${places.slice(0, 4).join(", ")} and ${places.length - 4} more pages` : places.join(", ")}`);
    }
    lines.push("");
  }
  fs.writeFileSync(path.join(OUT, "report.md"), lines.join("\n"));
  fs.writeFileSync(path.join(OUT, "findings.json"), JSON.stringify(findings, null, 1));
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const listed = option("pages", "");
  const pages = [...new Set(listed ? listed.split(",") : args.includes("--all") ? [...EXTRA_PAGES, ...(await allPages())] : EXTRA_PAGES)];
  const jobs = SIZES.flatMap((size) => pages.map((page) => [size, page]));
  const browser = await chromium.launch();
  await Promise.all(
    Array.from({ length: PAGES_AT_ONCE }, async () => {
      for (let job = jobs.shift(); job; job = jobs.shift()) await checkPage(browser, ...job);
    }),
  );
  await browser.close();
  report(pages);
  console.log(`\nReport: ${path.join(OUT, "report.md")}`);
})();

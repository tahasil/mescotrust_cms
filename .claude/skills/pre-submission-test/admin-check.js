#!/usr/bin/env node
/**
 * Opens every admin screen as a signed-in person and reports what looks broken. The screens come from
 * the code, not from the menu: following links only, it never opened Header, Footer, Menus, Chatbot or
 * the editor of an existing page, and didn't say so. An editor ([id]) gets the first record it finds.
 *
 *   ADMIN_EMAIL=... ADMIN_PASSWORD=... node admin-check.js <site address> --out <folder>
 *       [--sizes desktop,tablet,phone] [--pages /admin/pages,/admin/faqs] [--try-forms]
 *
 * Signing in is the only thing sent: every other request except GET is stopped inside the
 * browser, so it's safe on the live demo. --try-forms also presses Add and saves empty forms,
 * and only works on localhost. The report and coverage.json (what was looked at, for round.js) are
 * written after every screen. Screenshots of the live admin hold real people's details:
 * keep them out of git and delete them afterwards.
 */
const fs = require("fs");
const path = require("path");
const { chromium } = require("@playwright/test");
const { mouseOnly } = require("./in-page.js");
const { adminScreens, matching } = require("./pages.js");

const args = process.argv.slice(2);
const option = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const BASE = String(args[0] || "").replace(/\/$/, "");
const OUT = option("--out");
const LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(BASE);
const TRY = args.includes("--try-forms");
const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
if (!BASE || !OUT || !ADMIN_EMAIL || !ADMIN_PASSWORD) {
  console.error("Usage: ADMIN_EMAIL=.. ADMIN_PASSWORD=.. node admin-check.js <site> --out <folder> [--sizes ..] [--pages ..] [--try-forms]");
  process.exit(2);
}
if (TRY && !LOCAL) {
  console.error("--try-forms saves things, so it only runs on localhost.");
  process.exit(2);
}
const SIZES = { desktop: [1366, 900], tablet: [820, 1180], phone: [390, 844] };
const sizes = option("--sizes", "desktop,phone").split(",");
const AXE = path.join(path.dirname(require.resolve("axe-core/package.json")), "axe.min.js");
fs.mkdirSync(OUT, { recursive: true });

const found = {};
const covered = [];
const done = new Set();
const add = (rule, page, size, text) => {
  const line = String(text).replace(/\s+/g, " ").trim().slice(0, 220);
  ((found[rule] ||= {})[line] ||= new Set()).add(`${page} (${size})`);
};

function report() {
  const lines = [`# Admin check: ${BASE}`, "", `${new Date().toISOString().slice(0, 16)} UTC, ${done.size} screens, ${sizes.join(" and ")}.`];
  for (const rule in found) {
    lines.push("", `## ${rule} (${Object.keys(found[rule]).length})`, "");
    for (const text in found[rule]) lines.push(`- ${text}. ${[...found[rule][text]].slice(0, 8).join(", ")}${found[rule][text].size > 8 ? ` and ${found[rule][text].size - 8} more` : ""}`);
  }
  fs.writeFileSync(path.join(OUT, "report.md"), lines.join("\n") + "\n");
  fs.writeFileSync(path.join(OUT, "coverage.json"), JSON.stringify(covered, null, 1));
}

/** Tab through the screen: is it always visible where you are, and can Tab get out again? */
async function tryKeyboard(tab, page, size) {
  for (const m of await tab.evaluate(mouseOnly)) add("mouse only", page, size, m);
  const lost = new Set();
  let stuck = 0, before = null;
  for (let i = 0; i < 40; i += 1) {
    await tab.keyboard.press("Tab");
    await tab.waitForTimeout(120);
    const now = await tab.evaluate(() => {
      const e = document.activeElement;
      if (!e || e === document.body) return null;
      let seen = 1;
      for (let x = e; x; x = x.parentElement) seen *= Number(getComputedStyle(x).opacity);
      const r = e.getBoundingClientRect();
      // A search box inside a dropdown is see-through by design: its frame shows the focus.
      const hidden = !e.closest(".ant-select, .ant-picker, .ant-upload, .ant-switch, .ant-radio-group, .ant-checkbox-wrapper") && (seen < 0.1 || r.width < 3 || r.height < 3);
      e.dataset.tabStop ||= String(Math.random());
      return { stop: e.dataset.tabStop, name: hidden ? (e.getAttribute("aria-label") || e.innerText || e.outerHTML).trim().slice(0, 80) : "" };
    });
    if (!now) break;
    if (now.name) lost.add(now.name);
    stuck = now.stop === before ? stuck + 1 : 0;
    if (stuck === 3) {
      add("keyboard stuck", page, size, "Tab stays in one place");
      break;
    }
    before = now.stop;
  }
  for (const m of lost) add("invisible when focused", page, size, m);
}

/**
 * On a fresh screen, does the very first key stay in the field, and does Tab leave every big text box? In the page
 * editor the first key (or first paste) was thrown away for a month: a banner went live as "edicated to creating".
 * Only the first change shows it, so each field gets a screen of its own.
 */
async function firstKey(tab, page, size) {
  const fields = "input:not([type]):visible, input[type=text]:visible, textarea:visible";
  const usable = ":not([readonly]):not([disabled]):not([role=combobox]):not(.ant-picker input)"; // a date box drops letters
  const panels = tab.locator('button[aria-label^="Edit "]:visible, main button:visible:text-matches("^\\\\W*Edit\\\\b", "i")');
  const ways = (await panels.count()) ? [false, true] : [false];
  for (const inPanel of ways) {
    await tab.goto(BASE + page, { waitUntil: "domcontentloaded" });
    await tab.waitForLoadState("networkidle", { timeout: 12000 }).catch(() => {});
    await tab.waitForTimeout(800);
    if (inPanel) {
      await panels.first().click();
      await tab.waitForTimeout(3000);
    }
    const scope = inPanel ? tab.locator(".ant-drawer-open, .ant-modal-wrap:visible").last() : tab.locator("main");
    const field = scope.locator(fields).and(tab.locator(usable)).first();
    if (await field.count()) {
      const before = await field.inputValue();
      await field.click({ timeout: 4000 }).catch(() => {});
      await tab.keyboard.press("End");
      await tab.keyboard.type("z");
      await tab.waitForTimeout(400);
      if ((await field.inputValue()) === before) add("first key lost", page, size, `${inPanel ? "section panel" : "screen"}: typed z in "${before.slice(0, 40)}"`);
    }
    for (const box of await scope.locator("textarea:visible, [contenteditable=true]:visible").all()) {
      const left = await box.evaluate((e) => { e.focus(); return document.activeElement === e; }).catch(() => false);
      if (!left) continue;
      await tab.keyboard.press("Tab");
      await tab.waitForTimeout(100);
      if (await box.evaluate((e) => document.activeElement === e)) add("keyboard stuck", page, size, "Tab doesn't leave a text box");
    }
  }
}

/**
 * Does Save already work while the screen waits for its content, or after the content couldn't be fetched? The form
 * then holds built-in values, and saving puts them over the real ones: a whole theme, or a section without its text.
 */
async function saveTooEarly(tab, page, size) {
  if (page.endsWith("/new")) return;
  const slow = (route) => new Promise((done) => setTimeout(done, 7000)).then(() => route.continue());
  const down = (route) => route.fulfill({ status: 500, contentType: "application/json", body: '{"error":"Test failure"}' });
  for (const [rule, answer] of [["save works before the screen has loaded", slow], ["save works though loading failed", down]]) {
    const handler = (route) => (route.request().method() !== "GET" || route.request().url().includes("/api/auth/") ? route.fallback() : answer(route).catch(() => {}));
    await tab.route("**/api/**", handler);
    await tab.goto(BASE + page, { waitUntil: "domcontentloaded" });
    await tab.waitForTimeout(3500);
    const working = async (where) => {
      const names = await tab.locator("main button:visible:enabled").filter({ hasText: /^\W*(save|update|publish)\b/i }).allInnerTexts();
      for (const name of new Set(names)) add(rule, page, size, `"${name.trim()}"${where}`);
    };
    await working("");
    for (const part of (await tab.locator("main [role=tab][aria-selected=false]:visible").all()).slice(0, 6)) {
      const name = await part.innerText().catch(() => "");
      await part.click({ timeout: 2000 }).catch(() => {});
      await tab.waitForTimeout(400);
      await working(` under ${name.trim()}`);
    }
    await tab.unroute("**/api/**", handler);
  }
}

/** Look at the screen as it is now. */
function look() {
  const seen = (e) => {
    const r = e.getBoundingClientRect(), s = getComputedStyle(e);
    return r.width > 1 && r.height > 1 && s.visibility !== "hidden" && Number(s.opacity) > 0.05;
  };
  const text = document.body.innerText;
  const nameOf = (e) => (e.getAttribute("aria-label") || e.innerText || e.title || e.querySelector("img")?.alt || "").trim();
  const wide = document.documentElement.scrollWidth - innerWidth;
  const offEdge = [...document.querySelectorAll("main button, main input, .ant-modal button, .ant-drawer-open button")].filter((e) => {
    const r = e.getBoundingClientRect();
    if (!seen(e) || r.right <= innerWidth + 2) return false;
    for (let x = e.parentElement; x; x = x.parentElement) if (/(auto|scroll)/.test(getComputedStyle(x).overflowX) && x.scrollWidth > x.clientWidth) return false;
    return true;
  });
  // Columns squeezed to nothing, or past the edge of a table that can't be scrolled sideways.
  const lostColumns = [...document.querySelectorAll("main .ant-table-thead th")].filter((e) => {
    if (!e.innerText.trim() || !e.getClientRects().length) return false;
    const r = e.getBoundingClientRect(), table = e.closest(".ant-table-wrapper").getBoundingClientRect();
    if (r.width < 34) return true;
    if (r.right <= table.right + 2) return false;
    for (let x = e.parentElement; x && !x.classList.contains("ant-table-wrapper"); x = x.parentElement) if (/(auto|scroll)/.test(getComputedStyle(x).overflowX) && x.scrollWidth > x.clientWidth) return false;
    return true;
  });
  // Buttons at the end of a row that only show after scrolling the table sideways.
  const lostButtons = [...document.querySelectorAll("main .ant-table-tbody > tr:not(.ant-table-measure-row)")].slice(0, 5).flatMap((row) =>
    [...row.querySelectorAll("button, a[href]")].filter((e) => {
      const box = e.closest(".ant-table-content, .ant-table-body");
      return box && e.getClientRects().length && e.getBoundingClientRect().right > box.getBoundingClientRect().right + 2;
    }),
  );
  return {
    lostButtons: [...new Set(lostButtons.map(nameOf))],
    lostColumns: lostColumns.map((e) => e.innerText.trim()),
    title: document.title,
    h1: [...document.querySelectorAll("h1")].filter(seen).map((e) => e.innerText.trim()),
    odd: [...new Set(text.match(/\b(undefined|NaN|\[object Object\]|Invalid Date|lorem ipsum)\b/gi) || [])],
    stuck: [...document.querySelectorAll(".ant-skeleton-active, .ant-spin-spinning, [class*=skeleton i]")].filter(seen).length,
    wide: wide > 2 ? wide : 0,
    offEdge: offEdge.slice(0, 5).map((e) => nameOf(e) || e.outerHTML.slice(0, 80)),
    noName: [...document.querySelectorAll("button, a[href]")].filter((e) => seen(e) && !nameOf(e) && !e.getAttribute("aria-labelledby")).slice(0, 8).map((e) => e.outerHTML.replace(/\s+/g, " ").slice(0, 110)),
    broken: [...document.images].filter((i) => seen(i) && i.complete && !i.naturalWidth).slice(0, 5).map((i) => i.alt || i.src.slice(-60)),
    cut: [...document.querySelectorAll("main button")].filter((e) => seen(e) && e.scrollWidth > e.clientWidth + 3 && getComputedStyle(e).overflow === "hidden").slice(0, 5).map(nameOf),
    links: [...document.querySelectorAll("a[href]")].map((a) => a.getAttribute("href")).filter((h) => h?.startsWith("/admin")),
    empty: text.trim().length < 40,
  };
}

async function signIn(context) {
  const tab = await context.newPage();
  await tab.goto(`${BASE}/admin/login`, { waitUntil: "domcontentloaded" });
  await tab.waitForTimeout(1500);
  await tab.locator('input[type="email"], input[name="email"], input#email').first().fill(ADMIN_EMAIL);
  await tab.locator('input[type="password"]').first().fill(ADMIN_PASSWORD);
  await tab.keyboard.press("Enter");
  await tab.waitForURL((u) => !u.pathname.includes("/login"), { timeout: 30000 });
  await tab.close();
}

/** Press Add / New on this screen and save the empty form: it has to say what's missing. */
async function tryAdd(tab, page, size) {
  const button = tab.locator("main button:visible, main a:visible").filter({ hasText: /^\W*(add|new|create)\b/i }).first();
  if (!(await button.count())) return;
  const label = (await button.innerText()).trim();
  const before = tab.url();
  await button.click({ timeout: 5000 }).catch(() => {});
  await tab.waitForTimeout(1500);
  const box = tab.locator(".ant-modal-wrap:visible, .ant-drawer-open").last();
  const scope = (await box.count()) ? box : tab.locator("main");
  if (!(await box.count()) && tab.url() === before) return add("add does nothing", page, size, `"${label}" opens nothing`);
  const state = await tab.evaluate(look);
  if (state.wide) add("sideways scroll", page, size, `after "${label}": ${state.wide}px too wide`);
  for (const m of state.offEdge) add("off the edge", page, size, `after "${label}": ${m}`);
  await tab.screenshot({ path: path.join(OUT, `${size}${page.replace(/\W+/g, "_")}-add.png`) });
  const save = scope.locator("button:visible").filter({ hasText: /^\W*(save|create|add|publish|submit|ok|upload)\b/i }).last();
  if (!(await save.count()) || (await save.isDisabled())) return;
  await save.click({ timeout: 5000 }).catch(() => {});
  await tab.waitForTimeout(1500);
  const said = await tab.locator(".ant-form-item-explain-error:visible, .ant-message-notice:visible, .ant-alert:visible, [role=alert]:visible").allInnerTexts();
  if (!said.join("").trim()) add("empty form says nothing", page, size, `"${label}", then "${(await save.innerText().catch(() => "Save")).trim()}"`);
  else add("empty form (for reading)", page, size, `"${label}": ${[...new Set(said)].join(" / ")}`);
  await tab.screenshot({ path: path.join(OUT, `${size}${page.replace(/\W+/g, "_")}-empty.png`) });
}

/** The address behind the first Edit button on a list, for editors no link leads to. */
async function firstRecord(context, page) {
  const tab = await context.newPage();
  try {
    await tab.goto(BASE + page, { waitUntil: "domcontentloaded" });
    const edit = tab.getByRole("button", { name: /^edit/i }).first();
    await edit.waitFor({ timeout: 15000 });
    await edit.click();
    await tab.waitForURL((url) => url.pathname !== page, { timeout: 15000 });
    return new URL(tab.url()).pathname;
  } catch {
    return "";
  } finally {
    await tab.close();
  }
}

async function check(context, page, size, links) {
  const tab = await context.newPage();
  const failed = [], errors = [];
  tab.on("response", (r) => r.status() >= 400 && failed.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname.replace(/[0-9a-f]{24}/g, "*")}`));
  tab.on("pageerror", (e) => errors.push(e.message));
  tab.on("console", (m) => m.type() === "error" && !/Failed to load resource|ERR_BLOCKED_BY_CLIENT|Failed to fetch/.test(m.text()) && errors.push(m.text()));
  tab.on("dialog", (d) => d.accept().catch(() => {}));
  try {
    const answer = await tab.goto(BASE + page, { waitUntil: "domcontentloaded", timeout: 60000 });
    if (answer && answer.status() >= 400) add("doesn't open", page, size, answer.status());
    await tab.waitForLoadState("networkidle", { timeout: 12000 }).catch(() => {});
    await tab.waitForTimeout(1200);
    let state = await tab.evaluate(look);
    if (state.stuck) {
      await tab.waitForTimeout(8000);
      state = await tab.evaluate(look);
      if (state.stuck) add("still loading after 10 seconds", page, size, `${state.stuck} placeholders`);
    }
    if (state.empty) add("doesn't open", page, size, "blank screen");
    if (!state.h1.length) add("no heading", page, size, state.title);
    for (const m of state.odd) add("odd text", page, size, m);
    if (state.wide) add("sideways scroll", page, size, `${state.wide}px too wide`);
    for (const m of state.offEdge) add("off the edge", page, size, m);
    if (size === "desktop" && state.lostButtons.length) add("button only after scrolling sideways", page, size, state.lostButtons.join(", "));
    if (state.lostColumns.length) add("table column can't be seen", page, size, state.lostColumns.join(", "));
    for (const m of state.noName) add("no name for a screen reader", page, size, m);
    for (const m of state.broken) add("broken picture", page, size, m);
    for (const m of state.cut) add("cut-off button", page, size, m);
    state.links.forEach((l) => links.add(l.split(/[?#]/)[0]));
    await tab.screenshot({ path: path.join(OUT, `${size}${page.replace(/\W+/g, "_")}.png`), fullPage: size === "desktop" });
    await tab.addScriptTag({ path: AXE }).catch(() => {});
    const axe = await tab
      .evaluate(() => window.axe?.run(document, { runOnly: ["wcag2a", "wcag2aa"], preload: false }).then((r) => r.violations.map((v) => `${v.impact} ${v.id} x${v.nodes.length}: ${v.nodes[0].html.replace(/\s+/g, " ").slice(0, 110)}`)))
      .catch(() => []);
    for (const m of axe || []) add("accessibility", page, size, m);
    if (size === "desktop") {
      await tryKeyboard(tab, page, size);
      covered.push({ page, situation: "keyboard", by: "admin check" });
    }
    if (size === "desktop") await firstKey(tab, page, size);
    for (const m of new Set(failed)) add("failed request", page, size, m);
    failed.length = 0;
    if (size === "desktop") {
      const before = errors.length;
      await saveTooEarly(tab, page, size);
      failed.length = 0; // these were ours
      errors.length = before;
    }
    if (TRY) {
      await tab.goto(BASE + page, { waitUntil: "domcontentloaded" });
      await tab.waitForTimeout(2500);
      await tryAdd(tab, page, size);
    }
    if (size !== "tablet") covered.push({ page, situation: size === "phone" ? "phone" : "computer", by: "admin check" });
  } catch (error) {
    add("check failed", page, size, error.message.split("\n")[0]);
  }
  for (const m of new Set(failed)) add("failed request", page, size, m);
  for (const m of new Set(errors)) add("page error", page, size, m);
  await tab.close();
}

(async () => {
  const browser = await chromium.launch();
  try {
    for (const size of sizes) {
      const [width, height] = SIZES[size];
      const context = await browser.newContext({ viewport: { width, height }, isMobile: size === "phone", hasTouch: size !== "desktop" });
      await signIn(context);
      if (!TRY) await context.route("**/*", (r) => (["GET", "HEAD", "OPTIONS"].includes(r.request().method()) ? r.continue() : r.abort("blockedbyclient")));
      const only = option("--pages")?.split(",");
      const screens = adminScreens();
      const todo = new Set(only || screens.filter((screen) => !screen.includes("[")));
      const links = new Set();
      for (const page of todo) {
        await check(context, page, size, links);
        done.add(page);
        report();
        console.log(size, page);
        if (only) continue;
        // Records turn up as links on the lists, or behind an Edit button: one of each kind.
        const waiting = () => screens.filter((screen) => screen.includes("[") && ![...todo].some((other) => matching(screens, other) === screen));
        for (const screen of waiting()) {
          const link = [...links].find((address) => matching(screens, address) === screen);
          const record = link || (screen.split("/[")[0] === page && (await firstRecord(context, page)));
          if (record && matching(screens, record) === screen) todo.add(record);
        }
      }
      for (const screen of only ? [] : screens) {
        if (![...todo].some((page) => matching(screens, page) === screen)) add("not opened", screen, size, "no link to a record found on any screen. Open one by hand, or with --pages");
      }
      await context.close();
    }
  } finally {
    await browser.close();
  }
  console.log(`\nReport: ${path.join(OUT, "report.md")}`);
})();

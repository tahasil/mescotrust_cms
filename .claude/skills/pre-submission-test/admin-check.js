#!/usr/bin/env node
/**
 * Opens every admin screen as a signed-in person and reports what looks broken.
 *
 *   ADMIN_EMAIL=... ADMIN_PASSWORD=... node admin-check.js <site address> --out <folder>
 *       [--sizes desktop,tablet,phone] [--pages /admin/pages,/admin/faqs] [--try-forms]
 *
 * Signing in is the only thing sent: every other request except GET is stopped inside the
 * browser, so it's safe on the live demo. --try-forms also presses Add and saves empty forms,
 * and only works on localhost. Screenshots of the live admin hold real people's details:
 * keep them out of git and delete them afterwards.
 */
const fs = require("fs");
const path = require("path");
const { chromium } = require("@playwright/test");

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
const add = (rule, page, size, text) => {
  const line = String(text).replace(/\s+/g, " ").trim().slice(0, 220);
  ((found[rule] ||= {})[line] ||= new Set()).add(`${page} (${size})`);
};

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
  return {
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
    if (TRY) await tryAdd(tab, page, size);
  } catch (error) {
    add("check failed", page, size, error.message.split("\n")[0]);
  }
  for (const m of new Set(failed)) add("failed request", page, size, m);
  for (const m of new Set(errors)) add("page error", page, size, m);
  await tab.close();
}

(async () => {
  const browser = await chromium.launch();
  const done = new Set();
  for (const size of sizes) {
    const [width, height] = SIZES[size];
    const context = await browser.newContext({ viewport: { width, height }, isMobile: size === "phone", hasTouch: size !== "desktop" });
    await signIn(context);
    if (!TRY) await context.route("**/*", (r) => (["GET", "HEAD", "OPTIONS"].includes(r.request().method()) ? r.continue() : r.abort("blockedbyclient")));
    const links = new Set((option("--pages") || "/admin").split(","));
    const visited = new Set(), perKind = {};
    const queue = () => [...links].filter((l) => !visited.has(l) && !/logout|signout|\/api\//.test(l));
    for (let next = queue(); next.length; next = option("--pages") && visited.size ? next.slice(1) : queue()) {
      const page = next[0];
      visited.add(page);
      const kind = page.replace(/[0-9a-f]{24}|(?<=\/(form-builder|components|popups|documentation|pages|team|gallery|events|blogs)\/)[^/]+/g, "*");
      perKind[kind] = (perKind[kind] || 0) + 1;
      if (kind.includes("*") && perKind[kind] > 1) continue; // one editor of each kind
      done.add(page);
      await check(context, page, size, links);
      console.log(size, page);
    }
    await context.close();
  }
  await browser.close();
  const lines = [`# Admin check: ${BASE}`, "", `${new Date().toISOString().slice(0, 16)} UTC, ${done.size} screens, ${sizes.join(" and ")}.`];
  for (const rule in found) {
    lines.push("", `## ${rule} (${Object.keys(found[rule]).length})`, "");
    for (const text in found[rule]) lines.push(`- ${text}. ${[...found[rule][text]].slice(0, 8).join(", ")}${found[rule][text].size > 8 ? ` and ${found[rule][text].size - 8} more` : ""}`);
  }
  fs.writeFileSync(path.join(OUT, "report.md"), lines.join("\n") + "\n");
  console.log(`\nReport: ${path.join(OUT, "report.md")}`);
})();

#!/usr/bin/env node
/**
 * Saving without changing anything mustn't change anything. It saves pages, so it only runs on localhost
 * (local-copy.sh). About 40 minutes, one browser, and it writes its report after every page.
 *
 *   node saves-check.js http://localhost:3199 --out <folder> [--pages /faq,/about-us/milestones] [--only pages|sections|records] [--resume]
 *
 * pages:    opens every page in the editor and saves it as it is. Then opens every section's form, presses Update
 *           without touching anything, and saves again. The stored content and what a visitor gets (words and
 *           pictures) are compared before and after. A page that did change is put back.
 * sections: adds every section in "Add Component" to a draft, saves it, opens the draft again, and opens and
 *           updates each form. Every error in the browser and every refused form is noted.
 * records:  the same for everything else with a form: a post, an event, a team, the header, the settings, a user, and
 *           each section on the Components screen. Until 31 December a section kept only the groups of fields that
 *           had been opened: "Welcome to MESCO" and "Our Impact" lost all their other text on Update.
 */
const fs = require("fs");
const path = require("path");
const { chromium } = require("@playwright/test");

const args = process.argv.slice(2);
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : "");
const BASE = (args[0] || "").replace(/\/$/, "");
const [OUT, PAGES, ONLY] = [option("--out"), option("--pages"), option("--only")];
if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(BASE) || !OUT) {
  console.error("Usage: node saves-check.js http://localhost:3199 --out <folder> [--pages a,b] [--only pages|sections|records] [--resume]. It saves pages, so localhost only.");
  process.exit(2);
}
const PASSWORD = "Test-Admin-2026!";
const STATE = path.join(OUT, "saves.json");
fs.mkdirSync(OUT, { recursive: true });
const state = args.includes("--resume") && fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, "utf8")) : { pages: {}, sections: {}, records: {} };
state.records ||= {};

/** For the screen. All of them are in report.md. */
const printed = (points) => {
  const all = [...new Set(points)];
  return [...all.slice(0, 6), ...(all.length > 6 ? [`and ${all.length - 6} more in report.md`] : [])].join("\n       ");
};
const short = (value) => (JSON.stringify(value) ?? "nothing").slice(0, 90);
/** "0,0" is "0, 0", and the text editor puts plain text in a paragraph. If a page shows that tag, seenByVisitors differs. */
const plain = (text) => text.replace(/\s/g, "").replace(/^<p>((?:(?!<p>).)*)<\/p>$/, "$1");
const isEmpty = (v) => v === undefined || v === null || v === "" || (Array.isArray(v) && !v.length) || (typeof v === "object" && v && !Object.keys(v).length);
/** Where `after` differs from `before`. A setting that is only filled in with its default is no difference: the visitor's page decides that. */
const differences = (before, after, at = "") => {
  if (JSON.stringify(before) === JSON.stringify(after) || (isEmpty(before) && isEmpty(after))) return [];
  if (typeof before === "string" && typeof after === "string" && plain(before) === plain(after)) return [];
  if (before !== null && after !== null && typeof before !== "object" && typeof after !== "object" && String(before) === String(after)) return []; // 0 and "0"
  if (before === undefined) return [];
  if (before && after && typeof before === "object" && typeof after === "object") {
    return [...new Set([...Object.keys(before), ...Object.keys(after)])].flatMap((key) => differences(before[key], after[key], at ? `${at}.${key}` : key));
  }
  return [`${at}: ${short(before)} became ${short(after)}`];
};
/** What a visitor gets: the words, the links and the pictures. */
const seenByVisitors = (html) => {
  const page = html.replace(/<(script|style|noscript)[\s\S]*?<\/\1>/g, " ");
  return [
    ...page.replace(/<[^>]+>/g, "\n").split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean),
    ...[...page.matchAll(/<(?:img|source|a|iframe|video)\b[^>]*?\b(?:src|href)="([^"]+)"/g)].map((m) => m[1]),
  ];
};
const missing = (one, other) => {
  const left = [...other];
  return one.filter((x) => {
    const i = left.indexOf(x);
    if (i >= 0) left.splice(i, 1);
    return i < 0;
  });
};

const SAVE = /^\s*(save|update)\b/i;
/**
 * [what, where it's stored, screen, buttons to open the form]. {blogs} is the first record of /api/admin/blogs.
 * The form is the window or panel that opens, or the screen itself.
 */
const RECORDS = [
  ["a post", "/api/admin/blogs/{blogs}", "/admin/blogs/{blogs}"],
  ["an event", "/api/admin/events/{events}", "/admin/events/{events}"],
  ["a team", "/api/admin/teams/{teams}", "/admin/team/{teams}/edit", /^\s*edit/i],
  ["a gallery", "/api/admin/galleries/{galleries}", "/admin/gallery/{galleries}/edit"],
  ["a gallery's pictures", "/api/admin/galleries/{galleries}", "/admin/gallery/{galleries}/edit", /^\s*edit/i],
  ["a testimonial group", "/api/admin/testimonials", "/admin/testimonials", /^\s*edit/i],
  ["a question", "/api/admin/faqs?limit=100", "/admin/faqs", /^\s*edit(?! colors)/i],
  ["a pop-up", "/api/admin/popups", "/admin/popups/edit/MarketingPopup", /^\s*edit/i],
  ["the header", "/api/admin/appearance/header", "/admin/appearance/header", /^\s*edit/i],
  ["the header ribbon", "/api/admin/appearance/header-ribbon", "/admin/appearance/header-ribbon", /^\s*edit/i],
  ["the footer", "/api/admin/appearance/footer", "/admin/appearance/footer", /^\s*edit/i],
  ["a menu", "/api/admin/menus", "/admin/menus", /^\s*edit/i],
  ["a chat question", "/api/admin/chatbot/faqs?includeInactive=true&limit=5000", "/admin/chatbot"],
  ["the chat settings", "/api/admin/chatbot/settings", "/admin/chatbot", /^\s*settings/i],
  ["a form", "/api/admin/forms/{forms}", "/admin/form-builder/{forms}/edit"],
  ["the media settings", "/api/admin/media/settings", "/admin/media/settings"],
  ["the site's theme", "/api/theme", "/admin/settings/frontend-theme"],
  ["the admin's theme", "/api/theme", "/admin/settings/admin-theme"],
  ["the receipt texts", "/api/admin/settings/donation-receipt", "/admin/settings/donation-receipt"],
  ["the notification settings", "/api/admin/push-notifications/settings", "/admin/push-notifications", /^\s*settings/i],
  ["a blog category", "/api/admin/blog-categories", "/admin/blog-categories", /^\s*edit/i],
  ["a user", "/api/admin/users?limit=100", "/admin/users", /^\s*edit/i],
  ["a role", "/api/admin/rbac/roles", "/admin/rbac/roles", /^\s*edit/i],
  ["the alumni settings", "/api/admin/alumni/settings", "/admin/alumni", /^\s*settings/i],
  ["the social wall settings", "/api/admin/social-wall/settings", "/admin/social-wall", /^\s*settings/i],
  ["the social wall platforms", "/api/admin/social-wall/platforms", "/admin/social-wall", /^\s*platforms/i],
];
/** Without who saved it and when. */
const content = (value) => (Array.isArray(value) ? value.map(content) : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).filter(([key]) => !/^(updated|modified|lastSaved)\w*$|^_id$|^__v$|workflowHistory|[vV]ersion$/.test(key)).map(([key, v]) => [key, content(v)])) : value);

const write = () => {
  fs.writeFileSync(STATE, JSON.stringify(state, null, 1));
  const lines = (group) => Object.entries(state[group]).flatMap(([name, r]) => (r.points.length ? [`### ${name}`, "", ...r.points.map((p) => `- ${p}`), ""] : []));
  const forms = Object.values(state.pages).reduce((n, r) => n + (r.forms || 0), 0);
  fs.writeFileSync(path.join(OUT, "report.md"), [
    `# Saving without changing anything on ${BASE}`, "",
    `${Object.keys(state.pages).length} pages saved as they are, ${forms} section forms opened and updated on them. ${Object.keys(state.sections).length} sections added to a draft. ${Object.keys(state.records).length} other records saved as they are.`, "",
    "## Pages", "", ...lines("pages"), "## Sections", "", ...lines("sections"), "## Other records", "", ...lines("records"),
  ].join("\n"));
};

(async () => {
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, baseURL: BASE });
    const p = await context.newPage();
    p.setDefaultTimeout(15000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(String(e.message).split("\n")[0].slice(0, 200)));
    p.on("dialog", (d) => d.accept());

    const send = async (method, address, data) => {
      const answer = await context.request.fetch(BASE + address, { method, headers: { origin: BASE }, ...(data ? { data } : {}) });
      return { status: answer.status(), body: await answer.json().catch(() => null) };
    };
    const { csrfToken } = (await send("GET", "/api/auth/csrf")).body;
    await context.request.post(`${BASE}/api/auth/callback/credentials`, { form: { csrfToken, email: "super_admin@example.com", password: PASSWORD, json: "true" }, headers: { origin: BASE } });
    if (!(await send("GET", "/api/auth/session")).body?.user) throw new Error("Couldn't sign in");

    const stored = async (id) => (await send("GET", `/api/admin/pages/${id}`)).body;
    const visitors = async (address) => seenByVisitors(await (await context.request.get(BASE + address)).text());
    const openEditor = async (id) => {
      const open = () => p.goto(`${BASE}/admin/pages/${id}`, { waitUntil: "load" });
      await open().catch(() => p.waitForTimeout(3000).then(open)); // the editor before it can still be moving
      await p.locator("button", { hasText: /Update live page|Save draft/ }).first().waitFor();
      await p.waitForTimeout(1500);
    };
    /** Presses the save button and gives back the answer of the server. */
    const save = async (id) => {
      const answer = p.waitForResponse((r) => r.url().endsWith(`/api/admin/pages/${id}`) && r.request().method() === "PUT", { timeout: 20000 }).catch(() => null);
      await p.locator("button", { hasText: /Update live page|Save draft/ }).first().click();
      const r = await answer;
      return r ? r.status() : 0;
    };
    const told = async () => [...new Set(await p.locator(".ant-message-notice:visible, .ant-notification-notice:visible, .ant-form-item-explain-error:visible").allInnerTexts())].join(" / ").replace(/\s+/g, " ").slice(0, 220);
    /** Opens each section's form and presses Update or Apply. Returns what went wrong, and how many were opened. */
    const updateEverySection = async () => {
      const points = [];
      const pencils = p.locator('button[aria-label^="Edit "]:not([aria-label="Edit properties"])');
      const count = await pencils.count();
      for (let i = 0; i < count; i += 1) {
        const name = (await pencils.nth(i).getAttribute("aria-label")).replace("Edit ", "");
        const before = errors.length;
        await pencils.nth(i).click();
        const drawer = p.locator(".ant-drawer-open").last();
        const button = drawer.locator(".ant-drawer-header button", { hasText: /^\s*(Update|Apply)\s*$/ }).first();
        if (!(await button.waitFor({ timeout: 6000 }).then(() => true, () => false))) {
          points.push(`${i + 1}. ${name}: its form has no Update button (${errors.slice(before).join(" / ") || "nothing said"})`);
          await p.keyboard.press("Escape");
          continue;
        }
        // First at once, while the form may still be loading: then nothing may happen. After that as a patient person.
        await button.click();
        await drawer.locator(".ant-drawer-body").locator(".ant-form-item, .ant-collapse, input, textarea").first().waitFor({ state: "attached", timeout: 10000 }).catch(() => {});
        await p.waitForTimeout(500);
        if (await button.isVisible()) await button.click({ timeout: 2000 }).catch(() => {});
        const closed = await p.waitForFunction(() => !document.querySelector(".ant-drawer-open"), null, { timeout: 5000 }).then(() => true, () => false);
        if (!closed) {
          points.push(`${i + 1}. ${name}: Update without a change is refused or leaves the form open: ${(await told()) || "nothing said"}`);
          await p.locator(".ant-drawer-open .ant-drawer-close").last().click().catch(() => {});
          await p.locator(".ant-modal-confirm button", { hasText: "lose them" }).click({ timeout: 1500 }).catch(() => {});
          await p.waitForTimeout(500);
        }
        if (errors.length > before) points.push(`${i + 1}. ${name}: error in the browser: ${[...new Set(errors.slice(before))].join(" / ")}`);
      }
      return { points, count };
    };

    /* ---- pages ---- */
    if (!ONLY || ONLY === "pages") {
      const all = (await send("GET", "/api/admin/pages?limit=500")).body;
      const pages = (Array.isArray(all) ? all : all.items || all.pages || []).filter((x) => !PAGES || PAGES.split(",").includes(`/${x.slug}`.replace("//", "/")));
      for (const { _id: id, slug } of pages) {
        const name = `/${slug}`.replace("//", "/");
        if (state.pages[name]) continue;
        const points = [];
        const start = errors.length;
        let forms = 0;
        const original = await stored(id);
        const address = slug === "home" ? "/" : name;
        const [first, second] = [await visitors(address), await visitors(address)];
        // What differs between two visits (a random order, a code) says nothing about saving.
        const steady = new Set(missing(first, second).concat(missing(second, first)));
        const compare = async (when) => {
          const now = await stored(id);
          for (const d of differences(original.layout, now.layout)) points.push(`${when}, stored: ${d}`);
          for (const key of ["title", "slug", "status", "meta"]) for (const d of differences(original[key], now[key], key)) points.push(`${when}, stored: ${d}`);
          const html = await visitors(address);
          const gone = missing(first, html).filter((x) => !steady.has(x));
          const added = missing(html, first).filter((x) => !steady.has(x));
          if (gone.length || added.length) points.push(`${when}, visitors see a difference. Gone: ${short(gone.slice(0, 6))}. New: ${short(added.slice(0, 6))}`);
        };
        try {
          await openEditor(id);
          const plain = await save(id);
          if (plain !== 200) points.push(`saved as it is: ${plain || "no answer"} ${await told()}`);
          await compare("saved as it is");
          await openEditor(id);
          const updated = await updateEverySection();
          forms = updated.count;
          points.push(...updated.points);
          const again = await save(id);
          if (again !== 200) points.push(`saved after opening every form: ${again || "no answer"} ${await told()}`);
          await compare("after Update in every form");
        } catch (error) {
          points.push(`check failed: ${String(error.message).split("\n")[0]}`);
        }
        if (errors.length > start) points.push(`errors in the browser: ${[...new Set(errors.slice(start))].join(" / ")}`);
        if (points.length) await send("PUT", `/api/admin/pages/${id}`, { title: original.title, slug: original.slug, layout: original.layout, meta: original.meta });
        state.pages[name] = { forms, points: [...new Set(points)] };
        write();
        console.log(`${points.length ? "LOOK" : "ok  "} ${name} (${forms} forms)${points.length ? `\n       ${printed(points)}` : ""}`);
      }
    }

    /* ---- sections ---- */
    if (!ONLY || ONLY === "sections") {
      const stamp = Date.now().toString(36);
      const made = await send("POST", "/api/admin/pages", { title: `Every section ${stamp}`, slug: `every-section-${stamp}`, status: "draft", layout: [] });
      const id = made.body?._id || made.body?.page?._id;
      if (!id) throw new Error(`Couldn't make a draft: ${made.status}`);
      await openEditor(id);
      const add = async () => {
        await p.locator("button", { hasText: "Add Component" }).first().click();
        await p.locator('.ant-modal-wrap:visible [aria-label^="Add "][role=button]').first().waitFor();
      };
      await add();
      const names = await p.locator('.ant-modal-wrap:visible [aria-label^="Add "][role=button]').evaluateAll((all) => all.map((x) => x.getAttribute("aria-label")));
      await p.locator(".ant-modal-wrap:visible .ant-modal-close").click();
      console.log(`${names.length} sections in the list`);
      const layers = p.locator('button[aria-label^="Edit "]:not([aria-label="Edit properties"])');
      // Ten at a time: a page with all of them at once is slower than any real page.
      for (let from = 0; from < names.length; from += 10) {
        const set = names.slice(from, from + 10).filter((n) => !state.sections[n.replace("Add ", "")]);
        if (!set.length) continue;
        await send("PUT", `/api/admin/pages/${id}`, { layout: [] });
        await openEditor(id);
        const found = Object.fromEntries(set.map((n) => [n, []]));
        for (const label of set) {
          const start = errors.length;
          const had = await layers.count();
          await add();
          await p.locator(`.ant-modal-wrap:visible [aria-label="${label}"][role=button]`).first().click();
          const came = await p.waitForFunction((n) => document.querySelectorAll('button[aria-label^="Edit "]:not([aria-label="Edit properties"])').length > n, had, { timeout: 10000 }).then(() => true, () => false);
          await p.waitForTimeout(600);
          if (!came) found[label].push(`doesn't get added: ${await told()}`);
          await p.locator(".ant-modal-wrap:visible .ant-modal-close").click({ timeout: 800 }).catch(() => {});
          await p.locator(".ant-drawer-open .ant-drawer-close").last().click({ timeout: 400 }).catch(() => {});
          if (errors.length > start) found[label].push(`error when it's added: ${[...new Set(errors.slice(start))].join(" / ")}`);
        }
        const last = set[set.length - 1];
        const status = await save(id);
        if (status !== 200) found[last].push(`the draft with ${set.join(", ")} isn't saved: ${status || "no answer"} ${await told()}`);
        const kept = (await stored(id)).layout || [];
        if (kept.length !== set.length) found[last].push(`${set.length} sections added, ${kept.length} kept`);
        const reopened = errors.length;
        await openEditor(id);
        if (errors.length > reopened) found[last].push(`error on opening the draft again: ${[...new Set(errors.slice(reopened))].join(" / ")}`);
        // The editor's sign for a section that isn't in components/site/publicComponents.js. Visitors get nothing there.
        for (const box of await p.getByText(/^\s*Unavailable block/).allInnerTexts()) {
          const name = box.split(":")[1]?.trim();
          const i = kept.findIndex((block) => block.baseComponent === name);
          found[set[i] || last].push(`isn't shown on the site: ${box.trim()}`);
        }
        const { points } = await updateEverySection();
        for (const point of points) found[set[Number(point.split(".")[0]) - 1] || last].push(point.replace(/^\d+\. /, ""));
        const again = await save(id);
        if (again !== 200) found[last].push(`after Update in every form it isn't saved: ${again || "no answer"} ${await told()}`);
        const after = (await stored(id)).layout || [];
        kept.forEach((block, i) => differences(block.props, after[i]?.props).forEach((d) => found[set[i] || last].push(`Update without a change changes ${d}`)));
        const view = await context.newPage();
        const broken = [];
        view.on("pageerror", (e) => broken.push(String(e.message).split("\n")[0].slice(0, 200)));
        const answer = await view.goto(`${BASE}/preview/${id}`, { waitUntil: "load" }).catch((e) => ({ status: () => e.message.slice(0, 80) }));
        await view.waitForTimeout(2500);
        await view.screenshot({ path: path.join(OUT, `sections-${String(from / 10 + 1).padStart(2, "0")}.jpg`), type: "jpeg", quality: 60, fullPage: true }).catch(() => {});
        if (answer?.status() !== 200) found[last].push(`the preview answers ${answer?.status()}`);
        if (broken.length) found[last].push(`error in the preview: ${[...new Set(broken)].join(" / ")}`);
        await view.close();
        for (const label of set) state.sections[label.replace("Add ", "")] = { points: [...new Set(found[label])] };
        write();
        for (const label of set) console.log(`${found[label].length ? "LOOK" : "ok  "} ${label.replace("Add ", "")}${found[label].length ? `\n       ${printed(found[label])}` : ""}`);
      }
      await send("DELETE", `/api/admin/pages/${id}`);
    }
    /* ---- everything else with a form ---- */
    if (!ONLY || ONLY === "records") {
      const first = {};
      const listOf = (body) => (Array.isArray(body) ? body : body?.items || Object.values(body || {}).find(Array.isArray) || []);
      const fill = async (address) => {
        const kind = /\{(\w+)\}/.exec(address)?.[1];
        if (!kind) return address;
        first[kind] ||= listOf((await send("GET", `/api/admin/${kind}`)).body).map((x) => (kind === "forms" ? x.formId : x._id))[0] || "none";
        return address.replace(/\{\w+\}/, first[kind]);
      };
      const components = listOf((await send("GET", "/api/admin/site-components")).body).map((x) => x.componentId).filter((id) => id && !["Header", "Footer"].includes(id));
      const todo = [...RECORDS, ...components.map((id) => [`the section ${id} on Components`, `/api/theme/${id}`, `/admin/components/${id}/edit`, /^\s*edit/i])];
      for (const [name, where, screen, opener] of todo.filter(([n]) => !state.records[n] && (!PAGES || PAGES.split(",").some((x) => n.includes(x))))) {
        const points = [];
        const start = errors.length;
        try {
          const [api, address] = [await fill(where), await fill(screen)];
          const before = (await send("GET", api)).body;
          await p.goto(BASE + address, { waitUntil: "load" });
          await p.waitForLoadState("networkidle", { timeout: 10000 }).catch(() => {});
          await p.waitForTimeout(1000);
          if (opener) {
            const button = p.locator("main button:visible, main a:visible, main [role=tab]:visible").filter({ hasText: opener }).first();
            if (!(await button.count())) {
              state.records[name] = { points: [], none: true };
              console.log(`-    ${name}: no form to open`);
              continue;
            }
            await button.click();
            await p.waitForTimeout(1500);
          }
          const box = p.locator(".ant-modal-wrap:visible, .ant-drawer-open").last();
          const scope = (await box.count()) ? box : p.locator("main");
          const save = scope.locator("button:visible").filter({ hasText: SAVE }).last();
          await save.waitFor({ timeout: 8000 });
          const answer = p.waitForResponse((r) => ["PUT", "PATCH", "POST"].includes(r.request().method()) && !/\/api\/auth\//.test(r.url()), { timeout: 8000 }).catch(() => null);
          if (await save.isDisabled()) points.push("SKIP");
          else await save.click();
          const r = points.length ? null : await answer;
          await p.waitForTimeout(1200);
          if (points.length) points.length = 0; // nothing changed, so there is nothing to save: fine
          else if (!r) points.push(`saving it as it is sends nothing: ${(await told()) || "and nothing is said"}`);
          else if (r.status() >= 300) points.push(`isn't saved as it is: ${r.status()} ${await told()}`);
          for (const d of differences(content(before), content((await send("GET", api)).body))) points.push(d);
        } catch (error) {
          points.push(`check failed: ${String(error.message).split("\n")[0]}`);
        }
        if (errors.length > start) points.push(`error in the browser: ${[...new Set(errors.slice(start))].join(" / ")}`);
        state.records[name] = { points: [...new Set(points)] };
        write();
        console.log(`${points.length ? "LOOK" : "ok  "} ${name}${points.length ? `\n       ${printed(points)}` : ""}`);
      }
    }
    write();
    console.log(`\n${path.join(OUT, "report.md")}`);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

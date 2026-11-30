/**
 * Offline tests for the redirects written when a page changes address
 * (AGENTS.md section 9, guarantee 5).
 *
 * No database: the Page, Menu and PageSlugRedirect model methods that
 * lib/menuPageSync.js calls are replaced with small in-memory fakes, and
 * mongoose command buffering is off, so anything not faked fails at once
 * instead of trying to reach a server. `.env` is never loaded.
 *
 * Run with: npm run test:page-redirects
 *
 * Covers:
 *   1. Renaming a page's own slug records old -> new.
 *   2. Older addresses that led to the old slug are re-pointed at the new one.
 *   3. Redirects that already lead to the new slug are kept.
 *   4. A redirect away from the new slug is removed (it's a real page now).
 *   5. Renaming back and forth never leaves a loop.
 *   6. A Parent Menu move takes the child pages along and records each move.
 *   7. In one batch, an address that another page moved into isn't redirected.
 *   8. The menu item follows the page to its new address.
 */

const path = require("path");
const Module = require("module");
const test = require("node:test");
const assert = require("node:assert/strict");

const projectRoot = path.resolve(__dirname, "..");

// Resolve the `@/` alias used in lib/ so this script can require it.
const originalResolve = Module._resolveFilename;
Module._resolveFilename = function resolveWithAlias(request, ...rest) {
  if (request.startsWith("@/")) {
    return originalResolve.call(this, path.join(projectRoot, request.slice(2)), ...rest);
  }
  return originalResolve.call(this, request, ...rest);
};

const mongoose = require("mongoose");
// Fail straight away if anything reaches for a real database.
mongoose.set("bufferCommands", false);

const Page = require("@/models/Page");
const Menu = require("@/models/Menu");
const PageSlugRedirect = require("@/models/PageSlugRedirect");
const sync = require("@/lib/menuPageSync");

/* ------------------------------------------------------------------ *
 * In-memory stand-ins for the model methods menuPageSync uses
 * ------------------------------------------------------------------ */

function matchesCondition(value, condition) {
  if (condition && typeof condition === "object" && !Array.isArray(condition)) {
    if ("$in" in condition) return condition.$in.map(String).includes(String(value));
    if ("$ne" in condition) return String(value) !== String(condition.$ne);
    throw new Error(`Fake store: unsupported condition ${JSON.stringify(condition)}`);
  }
  return String(value) === String(condition);
}

function matches(doc, filter = {}) {
  return Object.entries(filter || {}).every(([key, condition]) => matchesCondition(doc[key], condition));
}

const clone = (value) => JSON.parse(JSON.stringify(value));

function query(result) {
  return {
    lean: async () => clone(result),
    populate() {
      return this;
    },
  };
}

function fakeModel(Model, rows) {
  const store = { rows };
  Model.find = (filter = {}) => query(store.rows.filter((doc) => matches(doc, filter)));
  Model.findOne = (filter = {}) => query(store.rows.find((doc) => matches(doc, filter)) || null);
  Model.updateOne = async (filter, update, options = {}) => {
    const doc = store.rows.find((row) => matches(row, filter));
    if (doc) {
      Object.assign(doc, clone(update.$set || {}));
      return { matchedCount: 1, modifiedCount: 1 };
    }
    if (options.upsert) {
      const equality = Object.fromEntries(
        Object.entries(filter).filter(([, condition]) => typeof condition !== "object"),
      );
      store.rows.push({ ...equality, ...clone(update.$set || {}) });
      return { matchedCount: 0, upsertedCount: 1 };
    }
    return { matchedCount: 0, modifiedCount: 0 };
  };
  Model.updateMany = async (filter, update) => {
    let count = 0;
    for (const doc of store.rows) {
      if (!matches(doc, filter)) continue;
      Object.assign(doc, clone(update.$set || {}));
      count += 1;
    }
    return { matchedCount: count, modifiedCount: count };
  };
  Model.deleteMany = async (filter) => {
    const before = store.rows.length;
    store.rows = store.rows.filter((doc) => !matches(doc, filter));
    return { deletedCount: before - store.rows.length };
  };
  return store;
}

let pages;
let menus;
let redirects;

/** Fresh fake data for one test. */
function setup({ pageSlugs = [], menuItems = [], redirectRows = [] } = {}) {
  pages = fakeModel(
    Page,
    pageSlugs.map((slug, i) => ({ _id: `p${i}`, slug, title: slug, status: "published" })),
  );
  menus = fakeModel(Menu, [{ _id: "m1", name: "main", items: clone(menuItems) }]);
  redirects = fakeModel(PageSlugRedirect, clone(redirectRows));
}

/** What the PUT route does: save the page under its new slug, then sync. */
async function savePageSlug(oldSlug, newSlug) {
  const doc = pages.rows.find((p) => p.slug === oldSlug);
  assert.ok(doc, `page ${oldSlug} exists`);
  doc.slug = newSlug;
  return sync.syncAfterPageChange({ oldSlug, newSlug, title: doc.title });
}

const redirectMap = () =>
  Object.fromEntries(redirects.rows.map((row) => [row.from, row.to]));

/* ------------------------------------------------------------------ *
 * Tests
 * ------------------------------------------------------------------ */

test("1. renaming a page's own slug records old -> new", async () => {
  setup({ pageSlugs: ["about"] });
  await savePageSlug("about", "about-mesco");

  const row = redirects.rows.find((r) => r.from === "about");
  assert.ok(row, "a redirect row was written for the page itself");
  assert.equal(row.to, "about-mesco");
  assert.equal(row.reason, "page_rename");
  assert.equal(await sync.resolveRedirect("about"), "about-mesco");
});

test("2. older addresses that led to the old slug now lead to the new one", async () => {
  setup({
    pageSlugs: ["about"],
    redirectRows: [{ from: "about-us-old", to: "about", reason: "page_rename" }],
  });
  await savePageSlug("about", "about-mesco");

  assert.equal(redirectMap()["about-us-old"], "about-mesco", "chain shortened to one hop");
  assert.equal(await sync.resolveRedirect("about-us-old"), "about-mesco");
});

test("3. redirects that already lead to the new slug are kept", async () => {
  // "get-in-touch" was set up to lead to "contact-us" before the contact page
  // took that address. The old clean-up step deleted every row with
  // `to: newSlug`, which threw this one away.
  setup({
    pageSlugs: ["contact"],
    redirectRows: [{ from: "get-in-touch", to: "contact-us", reason: "manual" }],
  });
  await savePageSlug("contact", "contact-us");

  const map = redirectMap();
  assert.equal(map["get-in-touch"], "contact-us");
  assert.equal(map.contact, "contact-us");
});

test("4. a redirect away from the new slug is removed", async () => {
  setup({
    pageSlugs: ["news", "media/news"],
    redirectRows: [{ from: "updates", to: "media/news", reason: "page_move" }],
  });
  // "updates" used to redirect to media/news. A page is now renamed to
  // "updates", so that address must show the page, not redirect.
  await savePageSlug("news", "updates");

  const map = redirectMap();
  assert.equal(map.updates, undefined, "no redirect away from a live page");
  assert.equal(map.news, "updates");
});

test("5. renaming back and forth never leaves a loop", async () => {
  setup({ pageSlugs: ["events"] });
  await savePageSlug("events", "whats-on");
  await savePageSlug("whats-on", "events");

  const map = redirectMap();
  assert.equal(map.events, undefined, "events is a live page again");
  assert.equal(map["whats-on"], "events");
  assert.equal(await sync.resolveRedirect("events"), null);
  assert.equal(await sync.resolveRedirect("whats-on"), "events");
  for (const row of redirects.rows) assert.notEqual(row.from, row.to);
});

test("6. a Parent Menu move takes child pages along and records each move", async () => {
  setup({ pageSlugs: ["team", "team/leaders", "team/volunteers", "about"] });
  const result = await savePageSlug("team", "about/team");

  const slugs = pages.rows.map((p) => p.slug).sort();
  assert.deepEqual(slugs, ["about", "about/team", "about/team/leaders", "about/team/volunteers"]);
  const map = redirectMap();
  assert.equal(map.team, "about/team");
  assert.equal(map["team/leaders"], "about/team/leaders");
  assert.equal(map["team/volunteers"], "about/team/volunteers");
  assert.equal(redirects.rows.find((r) => r.from === "team").reason, "page_move");
  assert.equal(result.movedPages.length, 2, "movedPages lists the child pages");
});

test("7. in one batch, an address another page moved into isn't redirected", async () => {
  setup();
  await sync.recordRedirects(
    [
      { from: "a", to: "b" },
      { from: "b", to: "c" },
    ],
    "menu_move",
  );
  const map = redirectMap();
  assert.equal(map.a, "b");
  assert.equal(map.b, undefined, "b holds a page again");
});

test("8. the menu item follows the page to its new address", async () => {
  setup({
    pageSlugs: ["about-us/history"],
    menuItems: [
      {
        label: "About Us",
        type: "custom",
        url: "#",
        order: 0,
        children: [
          { label: "History", type: "page", pageSlug: "about-us/history", url: "/about-us/history", order: 0, children: [] },
        ],
      },
    ],
  });
  await savePageSlug("about-us/history", "about-us/our-history");

  const item = menus.rows[0].items[0].children[0];
  assert.equal(item.pageSlug, "about-us/our-history");
  assert.equal(item.url, "/about-us/our-history");
  assert.equal(redirectMap()["about-us/history"], "about-us/our-history");
});

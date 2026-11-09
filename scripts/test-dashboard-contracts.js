/**
 * Contract tests for the admin dashboard. Offline: reads source files only.
 *
 * Run with: npm run test:dashboard
 */

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { test } = require("node:test");

const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const data = read("lib/admin/dashboardData.js");
const view = read("components/admin/dashboard/CommonDashboard.js");

test("1. Data is built for the signed-in person", () => {
  assert.match(data, /export async function getDashboardData\(sessionLike = \{\}\)/);
  assert.match(read("app/api/admin/dashboard/route.js"), /getDashboardData\(session\)/);
  assert.match(read("app/admin/(authenticated)/page.js"), /resolveAccessFromSession/);
});

test("2. Every item is checked against the same rule as the page it opens", () => {
  assert.match(data, /getPermissionForAdminPage\(href\.split\("\?"\)\[0\]\)/);
  assert.match(data, /\.filter\(\(item\) => canOpen\(item\.href\)\)/);
  assert.match(data, /QUICK_ACTIONS\.filter\(\(action\) => canOpen\(action\.href\)\)/);
});

test("3. Authors only get their own content", () => {
  assert.match(data, /const ownContent = isAuthor/);
  assert.match(data, /countByStatus\(Blog, ownContent\)/);
  assert.match(data, /recent\(Blog, ownContent/);
  assert.match(data, /recent\(Event, ownContent/);
});

test("4. Nothing on screen is decoration pretending to be data", () => {
  assert.ok(!/sparkline/i.test(view), "no made-up trend lines");
  assert.ok(!/Live Feed/.test(view), "no button that does nothing");
  assert.ok(!/useAnimatedNumber/.test(view), "numbers don't recount on every refresh");
});

test("5. Attention rows and summary tiles are links", () => {
  assert.match(view, /<Link href=\{item\.href\} className=\{styles\.attentionRow\}>/);
  assert.match(view, /<Link key=\{tile\.key\} href=\{tile\.href\} className=\{styles\.summaryTile\}>/);
  assert.match(view, /You&apos;re all caught up/);
});

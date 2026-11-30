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
  assert.match(view, /<Link\s+key=\{tile\.key\}\s+href=\{tile\.href\}\s+className=\{`\$\{styles\.summaryTile\}/);
  assert.match(view, /<Link href=\{tile\.href\} className=\{styles\.contentRow\}>/, "content counts are links too");
  assert.match(view, /You&apos;re all caught up/);
});

test("Footer feedback and the message pop-up stay with contact messages, wherever they were sent from", async () => {
  const { contactSubmissionFilter, volunteerSubmissionFilter, GENERAL_MESSAGE_SOURCES } = await import("../lib/contacts/submissionType.js");
  // A tiny evaluator for the two filters, enough to check the rule.
  const re = /volunteer/i;
  const looksVolunteer = (doc) => re.test(doc.source || "") || re.test(doc.page || "") || re.test(doc.payload?.subject || "");
  const isGeneral = (doc) => GENERAL_MESSAGE_SOURCES.includes(doc.source);
  const isVolunteer = (doc) => looksVolunteer(doc) && !isGeneral(doc);
  const feedbackOnVolunteerPage = { source: "footer-feedback", page: "/get-involved/volunteer" };
  const volunteerForm = { source: "volunteer-form", page: "/get-involved/volunteer" };
  assert.strictEqual(isVolunteer(feedbackOnVolunteerPage), false);
  assert.strictEqual(isVolunteer(volunteerForm), true);
  // The Mongo filters say the same thing.
  assert.deepStrictEqual(volunteerSubmissionFilter().$and[1], { source: { $nin: ["footer-feedback", "leave-us-a-message"] } });
  assert.deepStrictEqual(contactSubmissionFilter().$or[1], { source: { $in: ["footer-feedback", "leave-us-a-message"] } });
  for (const file of ["app/api/admin/contacts/route.js", "app/api/admin/contacts/export/route.js", "lib/admin/dashboardData.js"]) {
    const text = read(file);
    assert.ok(text.includes("@/lib/contacts/submissionType"), `${file} uses the shared rule`);
    assert.ok(!/\/volunteer\/i/.test(text), `${file} has no copy of the volunteer match`);
  }
});

test("7. Donations, upcoming events, alumni, subscribers and new submissions, each gated like its screen", () => {
  for (const href of ["/admin/donations", "/admin/event-registrations", "/admin/subscribers", "/admin/alumni"]) {
    assert.ok(data.includes(`canOpen("${href}")`), `${href} decides whether its numbers are loaded`);
  }
  assert.match(data, /canSee\.donations \? donationTotals\(\) : \[\]/);
  assert.match(data, /\]\.filter\(\(item\) => canOpen\(item\.href\)\);\n\n  const donationTotals/, "New this week rows are filtered by permission");
  assert.match(data, /const donations = canSee\.donations\s*\?/);
  assert.match(data, /const events = canSee\.events\s*\?/);
  // Authors only see their own events here too.
  assert.match(data, /const upcomingEventsQuery = \{\s*\.\.\.ownContent,\s*status: "published"/);
  // Real money: only successful, not deleted, counted in India time.
  assert.match(data, /const SUCCESSFUL_DONATIONS = \{ status: "success", isDeleted: \{ \$ne: true \} \}/);
  assert.match(data, /const monthStart = istStartOf\("month"\);/);
  // Donations without completedAt count on the day they were made.
  assert.match(data, /const DONATED_AT = \{ \$ifNull: \["\$completedAt", "\$createdAt"\] \};/);
  assert.match(data, /\$expr: \{ \$gte: \[DONATED_AT, yearStart\] \}/);
  assert.match(data, /\{ \$sort: \{ donatedAt: -1, _id: -1 \} \}/);
  // Replies counted the same way the Event registrations screen groups them.
  assert.match(data, /row\._id\.eventId === id \|\| \(!row\._id\.eventId && row\._id\.eventTitle === event\.title\)/);
  assert.match(data, /status: \{ \$ne: "cancelled" \}/);
  // A failed receipt email is something to act on.
  assert.match(data, /"receiptEmail\.status": "failed"/);
});

test("8. The new cards link to the matching screens and say so when empty", () => {
  assert.match(view, /<Link href=\{item\.href\} className=\{styles\.recentRow\}>/);
  assert.match(view, /<Link href=\{item\.href\} className=\{styles\.weekRow\}>/);
  assert.match(view, /No successful donations yet\./);
  assert.match(view, /No upcoming events are published\./);
  assert.match(view, /Nothing new has come in\./);
  assert.match(view, /newThisWeek\.filter\(\(item\) => item\.count > 0\)/, "only inboxes with something new are listed");
  assert.match(view, /tile\.format === "inr" \? formatInr\(tile\.value\)/);
});

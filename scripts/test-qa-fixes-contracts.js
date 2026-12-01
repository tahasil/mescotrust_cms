/**
 * Contract tests for the 1 Dec 2026 QA fixes: donor search in the admin
 * search, department contacts (BRD-9/10), Careers -> Internships link (BRD-16),
 * Contact Us WhatsApp (UI-08), Cookie Settings link, multi-day event times and
 * empty team groups. Offline: reads source files and runs pure helpers only.
 *
 * Run with: npm run test:qa-fixes
 */

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { test } = require("node:test");

const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const loadEsm = (file) => import(path.join(__dirname, "..", file));

test("1. Admin search finds donors only for people who can open Donations", () => {
  const route = read("app/api/admin/search/route.js");
  const block = route.slice(route.indexOf('key: "donations"'), route.indexOf('key: "media"'));
  assert.match(block, /permission: "submissions\.view"/);
  for (const field of ['"donor.name"', '"donor.email"', '"donor.mobile"', "orderId", "receiptNumber"]) {
    assert.ok(block.includes(field), `matches ${field}`);
  }
  assert.match(block, /isDeleted: \{ \$ne: true \}/);
  // Only what the result line shows is read: no PAN, address or contact details.
  assert.match(block, /\.select\("donor\.name orderId amount status receiptNumber createdAt completedAt"\)/);
  assert.doesNotMatch(block, /pan|address/i);
  assert.match(block, /editHref: `\/admin\/donations\?search=\$\{encodeURIComponent\(doc\.orderId/);
  assert.match(block, /listQueryParam: "search"/);
});

test("2. The search pop-up shows donation states and mentions donors", () => {
  const ui = read("components/admin/search/AdminGlobalSearch.js");
  assert.match(ui, /success: "green"/);
  assert.match(ui, /if \(status === "success"\) return "paid";/);
  assert.match(ui, /donor name/);
});

test("3. Department contacts: unpublished rows hidden, filter by name, shared list by default", async () => {
  const lib = await loadEsm("lib/contacts/departmentContacts.js");
  const rows = [
    { name: "Volunteering", email: "v@example.org" },
    { name: "Donations & Fundraising", active: false },
    { name: "General Enquiries" },
    { name: "" },
  ];
  assert.deepStrictEqual(lib.normalizeDepartments(rows).map((d) => d.name), ["Volunteering", "General Enquiries"]);
  assert.deepStrictEqual(lib.normalizeDepartments(JSON.stringify(rows)).length, 2);
  assert.deepStrictEqual(
    lib.filterDepartments(lib.normalizeDepartments(rows), " volunteering ").map((d) => d.name),
    ["Volunteering"],
  );
  assert.strictEqual(lib.filterDepartments(rows, "").length, rows.length);
  assert.strictEqual(lib.usesSharedDepartments({ contactUsLayout: "departments" }), true);
  assert.strictEqual(lib.usesSharedDepartments({ contactUsLayout: "departments", contactUsDeptSource: "own" }), false);
  assert.strictEqual(lib.usesSharedDepartments({ contactUsLayout: "form" }), false);
});

test("4. Department contacts load on the server and never reach the browser bundle with Mongoose", () => {
  const pure = read("lib/contacts/departmentContacts.js");
  assert.doesNotMatch(pure, /import .*(mongoose|@\/models|@\/lib\/db)/);
  assert.doesNotMatch(read("components/site/ContactUs/ContactUs.js"), /departmentContactsServer/);
  const server = read("lib/serverBlockData.js");
  assert.match(server, /loadSharedDepartments/);
  assert.match(server, /_sharedDepartments: shared\.departments, _contactPagePath: shared\.path/);
  // A "departments only" copy is never taken as the source list.
  assert.match(read("lib/contacts/departmentContactsServer.js"), /!isDepartmentsOnlyBlock\(item\?\.props\)/);
});

test("5. Departments-only sections skip the form, and Enquire Now still works without it", () => {
  const form = read("components/forms/ContactForm.js");
  assert.match(form, /\{departmentsOnly \? null : \(\n\s*<div className="contact-layout">/);
  assert.match(form, /if \(!formHeading\) \{/);
  assert.match(form, /window\.location\.href = `mailto:\$\{email\}`/);
  for (const field of ["dept.description", "dept.designation", "dept.officeHours", "dept.location"]) {
    assert.ok(form.includes(field), `card shows ${field}`);
  }
  const editor = read("components/site/ContactUs/EditForm.js");
  for (const field of ["contactUsLayout", "contactUsDeptSource", "contactUsDeptFilter", '"officeHours"', '"designation"', '"active"', "contactUsWhatsapp"]) {
    assert.ok(editor.includes(field), `editor has ${field}`);
  }
});

test("6. WhatsApp shows on Contact Us only once a number is entered", () => {
  const form = read("components/forms/ContactForm.js");
  assert.match(form, /whatsappDigits\.length >= 10 \? `https:\/\/wa\.me\/\$\{whatsappDigits\}` : ""/);
  assert.match(form, /\{whatsappHref && \(/);
  assert.match(read("components/site/ContactUs/ContactUs.js"), /whatsapp: \(props\?\.contactUsWhatsapp \?\? ""\)/);
});

test("7. Careers links to the Internships page, but not on the Internships page", () => {
  const careers = read("components/site/Careers/Careers.js");
  assert.match(careers, /defaultKind !== OPENING_KIND_INTERNSHIP && props\?\.careersInternshipLinkEnabled !== false/);
  assert.match(careers, /<a href=\{internshipsPath\}>\{internshipLinkText\}<\/a>/);
  assert.match(read("components/site/Careers/EditForm.js"), /careersInternshipLinkEnabled/);
});

test("8. The footer has the Cookie Settings link the cookie banner promises", () => {
  const footer = read("components/appearance/AppearanceFooter.js");
  assert.match(footer, /new Event\("mesco:open-cookie-settings"\)/);
  assert.match(footer, />\s*Cookie Settings\s*</);
  assert.match(read("components/site/CookieConsent/CookieConsent.js"), /addEventListener\("mesco:open-cookie-settings"/);
});

test("9. Multi-day events show which day each time belongs to", async () => {
  const src = read("components/events/eventDisplay.js").replace(
    'from "@/lib/events/months"',
    `from ${JSON.stringify(path.join(__dirname, "..", "lib/events/months.js"))}`,
  );
  const tmp = path.join(require("os").tmpdir(), `eventDisplay-${process.pid}.mjs`);
  fs.writeFileSync(tmp, src);
  try {
    const { formatEventTimeText } = await import(tmp);
    assert.strictEqual(
      formatEventTimeText({ time: "11:00 - 08:00", startDate: "2026-12-31", endDate: "2027-01-02" }),
      "11:00, 31 Dec – 08:00, 2 Jan",
    );
    assert.strictEqual(formatEventTimeText({ time: "14:00 - 17:00", startDate: "2027-01-16", endDate: "2027-01-16" }), "14:00 - 17:00");
    assert.strictEqual(formatEventTimeText({ time: "10 AM", startDate: "2026-12-31", endDate: "2027-01-02" }), "10 AM");
  } finally {
    fs.unlinkSync(tmp);
  }
  assert.match(read("components/site/EventsListing/EventsListing.js"), /safeText\(formatEventTimeText\(event\)\)/);
  assert.match(read("components/site/EventDetails/EventDetails.js"), /text\(formatEventTimeText\(event\)\)/);
});

test("10. A team group with nobody in it shows nothing", () => {
  assert.match(read("components/site/TeamEmbed/TeamEmbed.js"), /if \(!error && members\.length === 0\) return null;/);
});

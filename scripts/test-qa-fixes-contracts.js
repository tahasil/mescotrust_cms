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

test("11. Everything on the page can be reached and seen with the keyboard and on a phone", () => {
  const fade = read("components/cms/FadeInSection.js");
  assert.match(fade, /addEventListener\("keydown", showNow, true\)/, "Tab shows sections that haven't faded in");
  assert.match(fade, /addEventListener\("beforeprint", showNow\)/);
  for (const dir of fs.readdirSync(path.join(__dirname, "../components/site"))) {
    const file = path.join(__dirname, "../components/site", dir, `${dir}.js`);
    if (fs.existsSync(file)) assert.doesNotMatch(fs.readFileSync(file, "utf8"), /autoAlpha/, `${dir}: fade with opacity, autoAlpha takes its links out of the Tab order`);
  }
  assert.match(read("components/site/Videogallery/Videogallery.js"), /const GalleryCard = styled\.button`/);
  const accordion = read("components/appearance/ResponsiveHeaderStyle.js").split("export const MobileAccordionContent")[1].split("`;")[0];
  assert.doesNotMatch(accordion, /max-height/, "a fixed height cut off the last links of a long submenu");
  assert.match(read("components/appearance/AppearanceFooter.js"), /\.footer-feedback-dialog \{ margin: auto;/);
  const cookies = read("components/site/CookieConsent/CookieConsent.js");
  assert.match(cookies, /bannerRef\.current\?\.querySelector\("button"\)\?\.focus\(\)/, "Cookie Settings takes the keyboard to the banner");
  assert.match(cookies, /returnFocusRef\.current\?\.focus/);
});

test("14. Every status an application can have can be filtered on", () => {
  for (const name of ["career", "internship"]) {
    const src = read(`app/admin/(authenticated)/${name}-submissions/page.js`);
    const filter = src.slice(src.indexOf("const STATUS_OPTIONS"), src.indexOf("];", src.indexOf("const STATUS_OPTIONS")));
    for (const status of ["new", "reviewed", "shortlisted", "rejected", "archived"]) {
      assert.ok(filter.includes(`value: "${status}"`), `${name}: ${status}`);
    }
  }
});

test("12. Search lists a notice once and mends words the PDF split", () => {
  const src = read("lib/search/unifiedSearch.js");
  const pick = (from, to) => src.slice(src.indexOf(from), src.indexOf(to, src.indexOf(from)));
  const { titleKey, joinSplitWords } = new Function(
    `${pick("const titleKey", "// PDF text")}${pick("function joinSplitWords", "function extractStringsFromProps")}return { titleKey, joinSplitWords };`,
  )();
  assert.strictEqual(titleKey("Selected Students \u2014 School 2026-27"), titleKey("Selected Students \u2013 School 2026-27"));
  assert.notStrictEqual(titleKey("School Scholarship 2025-26"), titleKey("School Scholarship 2026-27"));
  assert.strictEqual(joinSplitWords("E ducational Aid, Hi gh Cost. educational, high"), "Educational Aid, High Cost. educational, high");
  assert.strictEqual(joinSplitWords("Class X students. A nice day"), "Class X students. A nice day");
});

test("13. Clearing a header button's label falls back to its name, and a popup without a picture shows its words", () => {
  const header = read("components/appearance/AppearanceHeader.js");
  assert.match(header, /const donateName = String\(donateLabel \|\| ""\)\.trim\(\) \|\| "Donate Now";/);
  assert.match(header, /appearance-btn-label">\{donateName\}</);
  assert.match(header, /appearance-btn-label">\{volunteerName\}</);
  const popup = read("components/layout/RoutePopupHost.js");
  assert.match(popup, /if \(!hasSomethingToShow\(props\)\) return false;/);
  assert.match(popup, /const showPopupHeader = hasPopupText && \(isModalFormPopup \|\| isTextOnly\);/);
  assert.match(read("components/site/FormEmbed/FormEmbed.js"), /event\.key === "Enter" && event\.target\.closest\?\.\("\.ant-picker"\)/);
});

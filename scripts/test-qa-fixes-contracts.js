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
  const { titleKey, joinSplitWords, wordsOf, readText } = new Function(
    `${pick("function stripHtml", "// Template pages")}${pick("/** True for strings", "/**\n * ")}return { titleKey, joinSplitWords, wordsOf, readText: extractStringsFromProps };`,
  )();
  assert.strictEqual(titleKey("Selected Students \u2014 School 2026-27"), titleKey("Selected Students \u2013 School 2026-27"));
  assert.notStrictEqual(titleKey("School Scholarship 2025-26"), titleKey("School Scholarship 2026-27"));
  assert.strictEqual(joinSplitWords("E ducational Aid, Hi gh Cost. educational, high"), "Educational Aid, High Cost. educational, high");
  assert.strictEqual(joinSplitWords("Class X students. A nice day"), "Class X students. A nice day");
  assert.strictEqual(joinSplitWords("S hort Term. A long day", wordsOf("short along long")), "Short Term. A long day");
  // Settings, sample headings and switched-off titles aren't on the page, so search doesn't show them.
  assert.deepStrictEqual(
    readText({ mainTitle: "Section Title", subTitle: "Subtitle", heading: "What is Lorem Ipsum?", revealStart: "top 86%", errorNameRequired: "Full name is required", fieldConfig: { zakat: { label: "Donation Category" } }, xTitle: "Hidden", xTitleEnabled: false, text: "Free clinics" }),
    ["Free clinics"],
  );
  const pdf = read("lib/pdf/extractor.js");
  const extractSnippet = new Function(`${pdf.slice(pdf.indexOf("function extractSnippet"), pdf.indexOf("/**", pdf.indexOf("function extractSnippet")))}return extractSnippet;`)();
  const text = "MESCO opened a second dispensary to better serve the community in every ward of the city, and join the professionals who turn donations into scholarships, treatment and second chances. Alumni have studied with support since 1968 and return to mentor students coming up behind them.";
  const whole = text.split(" ");
  for (const word of new Set(text.match(/[A-Za-z]{4,}/g))) {
    for (const size of [40, 60, 90, 170]) {
      const first = extractSnippet(text, word, size).replace(/^\.\.\. /, "").split(" ")[0];
      assert.ok(whole.includes(first), `searching "${word}": an excerpt starts with a whole word, not "${first}"`);
    }
  }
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

test("15. The blog post, blog list, events list and teams are in the first HTML, not only after a browser fetch", async () => {
  const { blogListingQuery, blogListingPageSize } = await loadEsm("lib/blogs/listingQuery.js");
  assert.deepStrictEqual(blogListingQuery({}), { page: "1", limit: "6" });
  assert.deepStrictEqual([null, "", 0, "x", 4, "12", 500].map((size) => blogListingPageSize({ blogListingPageSize: size })), [6, 6, 6, 6, 4, 12, 50]);
  const { eventsListingQuery, eventsListingPageSize } = await loadEsm("lib/events/listingQuery.js");
  assert.deepStrictEqual(eventsListingQuery({}), { visibility: "all", page: "1", limit: "9", sort: "grouped" });
  assert.deepStrictEqual([null, 3, 100].map((size) => eventsListingPageSize({ eventsListingActivePageSize: size })), [9, 3, 24]);

  const server = read("lib/serverBlockData.js");
  assert.match(server, /_initialBlogs: list/);
  assert.match(server, /_initialEvents: list/);
  assert.match(server, /_shortcodeTeam: team/);
  assert.match(read("components/site/ShortCode/ShortCode.js"), /useState\(serverTeam\)/);

  // What the server sent is shown from the first render, not after an effect.
  const post = read("components/site/BlogDetails/BlogDetails.js");
  assert.match(post, /useState\(initialPost\)/);
  assert.match(post, /useState\(!initialPost\)/);
  for (const file of ["components/site/BlogListing/BlogListing.js", "components/site/EventsListing/EventsListing.js"]) {
    const list = read(file);
    assert.match(list, /useState\(initialList \? toList\(initialList\) : EMPTY_LIST\)/, file);
    assert.match(list, /useState\(!initialList\)/, file);
    // The address is read before the first render, so /events?view=past never
    // shows every event for a moment first.
    assert.match(list, /const \[query, setQuery\] = useState\(\(\) => queryFrom/, file);
  }
});

test("16. A page is only sent the settings of sections it shows, not every section's", () => {
  // The public shell runs in the browser, so its props are in the page source.
  // Handing it the merged theme sent 1,400 settings (and sample text) with every page.
  const layout = read("app/(site)/layout.js");
  assert.doesNotMatch(layout, /=\{theme\}/);
  assert.match(layout, /globalComponentProps=\{data\?\.globalComponentProps \|\| \{\}\}/);
  assert.match(read("components/layout/PublicShell.js"), /<Comp key=\{key \?\? id\} \{\.\.\.globalComponentProps\[id\]\} \/>/);
  const data = read("lib/layoutData.js");
  const pick = data.slice(data.indexOf("function getGlobalComponentProps"), data.indexOf("function menuItemsToNavItems"));
  assert.match(pick, /if \(!sections\.length\) return \{\};/);
  assert.match(pick, /!key\.startsWith\("admin"\)/);

  // The public theme address leaves them out too, before they're even loaded.
  const route = read("app/api/theme/route.js");
  const get = route.slice(route.indexOf("export async function GET"), route.indexOf("export async function PUT"));
  const stop = get.indexOf("if (!signedIn) return");
  assert.ok(stop > 0 && stop < get.indexOf("Component.find("));
});

test("17. A draft gallery, team or testimonial group isn't on the public site, and leaves no error box", () => {
  const hidden = /doc\.status === "draft" \|\| doc\.status === "archived"/;
  for (const file of ["lib/galleries/publicGallery.js", "lib/teams/publicTeams.js", "lib/testimonials/publicTestimonials.js"]) assert.match(read(file), hidden, file);
  assert.match(read("lib/galleries/latestImages.js"), /status: \{ \$nin: \["draft", "archived"\] \}/);
  assert.match(read("lib/shortcodeServerProps.js"), /live\(item\) \? item\[0\] : "hidden"/);
  const block = read("components/site/ShortCode/ShortCode.js");
  assert.match(block, /if \(isHidden \|\| resolvingDynamic\) return null;/);
  // No other public route or loader lets drafts through.
  const files = (folder) => fs.readdirSync(path.join(__dirname, "..", folder), { recursive: true }).filter((name) => /\.js$/.test(name)).map((name) => `${folder}/${name}`);
  for (const file of [...files("app/api/public"), ...files("lib")]) assert.doesNotMatch(read(file), /\$in: \["published", "draft"\]|\$ne: "archived"/, file);
  assert.doesNotMatch(read("lib/documentation/adminGuidesData.js"), /neither hides it|Draft doesn.t hide/);
});

test("18. The home page's photos and the galleries' titles are in the first HTML", () => {
  assert.match(read("lib/serverBlockData.js"), /_shortcodeGallery: gallery/);
  assert.match(read("components/site/ShortCode/ShortCode.js"), /useState\(serverGallery\)/);
  assert.match(read("app/(site)/events/[slug]/page.js"), /initialRelated: newestEvents/);
  assert.match(read("lib/serverBlockData.js"), /_initialImages: photos/);
  const section = read("components/site/LatestImageGallery/LatestImageGallery.js");
  assert.match(section, /useState\(initialImages \|\| \[\]\)/);
  assert.match(section, /useState\(!initialImages\)/);
});

test("19. Floating buttons and bars stay under the header, so menus, viewers and pop-ups cover them", () => {
  const header = Number(read("components/appearance/AppearanceHeader.js").match(/\.appearance-header \{[^}]*?z-index: ?(\d+)/)?.[1] || 100);
  const donate = read("components/site/DonateNow/DonateNow.js");
  const layer = (source, from) => Number(source.slice(source.indexOf(from)).match(/z-index: ?(\d+)/)[1]);
  const layers = {
    "chat button": layer(read("components/site/ChatbotWidget.js"), "const LauncherButton"),
    "back to top": layer(read("components/site/ScrollToTop.js"), ".scroll-to-top-btn {"),
    "notifications card": layer(read("components/site/PushNotification/PushNotificationWidget.js"), "        .mesco-push-root {"),
    "Donate bar": layer(donate, "const MobileStickyCartBar"),
    "chat button on Donate": layer(donate, "      [data-chatbot-launcher] {"),
    "back to top on Donate": layer(donate, "      .scroll-to-top-btn {"),
    "notifications card on Donate": layer(donate, "      .mesco-push-root {"),
  };
  for (const [name, z] of Object.entries(layers)) assert.ok(z > 0 && z < header, `${name} is at ${z}, the header at ${header}`);
});

test("20. Every admin window with a form asks before it closes with something typed in it", () => {
  // One name or choice, or nothing to lose.
  const fine = [
    "blogs/page.js", "events/page.js", "career-submissions/page.js", "internship-submissions/page.js", "contacts/page.js",
    "volunteer-form/page.js", "volunteers-feedback/page.js", "donations/page.js", "event-registrations/page.js", "blog-comments/page.js",
    "form-builder/page.js", "gallery/page.js", "submissions/page.js", "(authenticated)/components/page.js", "Popups/PopupCreateModal.js",
    "AdminExportDropdown.js", "alumniAdminShared.js", "AdminMediaLibrary.js", "AlbumImagesUploader.js", "MediaPickerInput.js",
    "RasterCropConfirmModal.js", "AdminGlobalSearch.js",
    // Asks in its own words, or belongs to an editor that warns when the page is left.
    "PageBuilder.js", "pages/[id]/page.js", "pages/new/page.js", "[formId]/edit/page.js", "components/[id]/edit/page.js",
  ];
  const files = ["components/admin", "app/admin"].flatMap((folder) =>
    fs.readdirSync(path.join(__dirname, "..", folder), { recursive: true }).filter((f) => f.endsWith(".js")).map((f) => `${folder}/${f}`),
  );
  const silent = files.filter((file) => {
    const source = read(file);
    return /<(Modal|Drawer)\b/.test(source) && /<Form\b|<Input|<Select/.test(source) && !/useAskBeforeClose/.test(source) && !fine.some((f) => file.endsWith(f));
  });
  assert.deepStrictEqual(silent, []);
});

test("21. PDF text can be read in a production build, and an event link is checked by the server too", () => {
  assert.match(read("lib/pdf/extractor.js"), /globalThis\.pdfjsWorker = await import\("pdfjs-dist\/legacy\/build\/pdf\.worker\.mjs"\)/);
  for (const route of ["app/api/admin/events/route.js", "app/api/admin/events/[id]/route.js"]) assert.match(read(route), /EVENT_LINK_PATTERN\.test/);
});

test("22. Next.js is at least 14.2.25, where the middleware can no longer be skipped with a header", () => {
  const [major, minor, patch] = JSON.parse(read("package.json")).dependencies.next.split(".").map(Number);
  assert.ok(major > 14 || (major === 14 && minor === 2 && patch >= 35), `next ${major}.${minor}.${patch}`);
});

test("23. CVs and form files are kept out of public/ and open only for signed-in staff", () => {
  // Whatever writes files itself: the site's own code, fonts, the theme file, and the two storage helpers.
  const mayWrite = [/^app\/api\/admin\/(site-components|fonts)\//, /^app\/api\/theme\//, /^lib\/(storage\/localStorage|privateUploads)\.js$/];
  const files = ["app", "lib"].flatMap((folder) =>
    fs.readdirSync(path.join(__dirname, "..", folder), { recursive: true }).filter((f) => f.endsWith(".js")).map((f) => `${folder}/${f}`),
  );
  const writers = files.filter((file) => /writeFile(Sync)?\(|createWriteStream\(/.test(read(file)) && !mayWrite.some((ok) => ok.test(file)));
  assert.deepStrictEqual(writers, []);
  for (const route of ["careers-upload", "internship-upload", "forms/[formId]/upload"]) assert.match(read(`app/api/public/${route}/route.js`), /await savePrivateUpload\(/);

  // One left in public/ still opens when its address is written another way (/uploads/%63areers/...).
  for (const folder of ["careers", "internships", "forms"]) {
    assert.ok(!fs.existsSync(path.join(__dirname, "../public/uploads", folder)), `move public/uploads/${folder} to private-uploads/`);
  }

  const { rewrites } = require("../next.config.js");
  return rewrites().then(({ beforeFiles }) => {
    assert.strictEqual(beforeFiles[0].destination, "/api/admin/submission-files/:folder/:path*");
    for (const folder of ["careers", "internships", "forms"]) assert.match(beforeFiles[0].source, new RegExp(folder));
    assert.match(read("app/api/admin/submission-files/[...path]/route.js"), /await requirePermission\(req, permission\)/);
    assert.match(read("app/uploads/[...path]/route.js"), /isPrivateUpload\(address\)/);
    assert.match(read("app/api/public/notices/pdf/route.js"), /!isPrivateUpload\(pathname\)/);
  });
});

test("24. Emails after a form: no broken pictures, the office can call and reply, the event reply has the time", () => {
  const { renderEventRegistrationEmail, renderOfficeMessage, renderVisitorReply } = require("../lib/emailTemplates/formMessages.js");
  const { renderEventRsvpEmail } = require("../lib/emailTemplates/eventRsvp.js");
  const payload = { name: "Asha <b>Khan</b>\r\nBcc: x@example.com", email: "asha@example.com", phone: "9876543210", subject: "Scholarship", message: "First line\nSecond line" };
  const contact = renderOfficeMessage({ payload });
  assert.match(contact.text, /Phone: 9876543210/);
  assert.match(contact.text, /Subject: Scholarship/);
  assert.match(contact.text, /First line\nSecond line/);
  assert.match(renderOfficeMessage({ kind: "volunteer", payload }).subject, /^Volunteer application: Asha/);
  const all = [contact, renderVisitorReply({ name: payload.name }), renderEventRegistrationEmail({ payload, eventTitle: "Gala" }), renderEventRegistrationEmail({ payload, eventTitle: "Gala", forOffice: true })];
  for (const { subject, html } of all) {
    assert.doesNotMatch(subject, /[\r\n]/);
    assert.doesNotMatch(html, /<img|<b>Khan/);
  }
  assert.match(renderEventRsvpEmail({ attendance: "yes", eventTitle: "Gala", eventDate: "16 January 2027", eventTime: "14:00 - 17:00" }).text, /Time: 14:00 - 17:00/);
  const email = read("lib/email.js");
  assert.match(email, /replyTo: payload\.email/);
  assert.match(email, /timeZone: "Asia\/Kolkata"/);
  const { isVolunteerSubmission } = require("../lib/contacts/submissionType.js");
  assert.strictEqual(isVolunteerSubmission({ page: "/about-us/volunteer", source: "footer-feedback" }), false);
  assert.strictEqual(isVolunteerSubmission({ page: "Volunteer" }), true);
});

test("25. The server doesn't fetch or open pictures from other addresses, and the picture library has its fixes", () => {
  const config = require("../next.config.js");
  assert.equal(config.images?.unoptimized, true, "/_next/image must stay off: it opened any picture on the internet for anyone");
  assert.equal(config.images?.remotePatterns, undefined);

  const lock = JSON.parse(read("package-lock.json")).packages;
  const atLeast = (version, minimum) => {
    const [a, b] = [version, minimum].map((text) => text.split(".").map(Number));
    for (let i = 0; i < 3; i += 1) if (a[i] !== b[i]) return a[i] > b[i];
    return true;
  };
  assert.ok(atLeast(lock["node_modules/sharp"].version, "0.35.5"), "sharp before 0.35.5: GHSA-rgj7-g3m4-5g8c, GHSA-wq5f-xc86-pv6w");
  assert.ok(atLeast(lock["node_modules/next"].version, "14.2.35"));
  // A Mac install must not drop the files the Linux server and a Windows server need.
  for (const os of ["linux-x64", "win32-x64"]) assert.ok(lock[`node_modules/@img/sharp-${os}`], `package-lock.json lacks sharp for ${os}`);
});

test("26. The first key typed in a section panel isn't thrown away, and Tab leaves the text editor", async () => {
  // Marking the panel as changed during the key press redrew it before the field had taken the key.
  const source = read("components/admin/forms/useUnsavedChangesGuard.js").match(/export function dirtyOnInteraction[\s\S]*?\n}\n/)[0].replace("export ", "");
  const dirtyOnInteraction = new Function("DIRTY_CLICK_SELECTOR", `${source}; return dirtyOnInteraction;`)(".ant-switch");
  let marked = 0;
  const props = dirtyOnInteraction(() => { marked += 1; });
  props.onInputCapture();
  props.onClickCapture({ target: { closest: () => true } });
  await Promise.resolve();
  assert.equal(marked, 0, "marked during the event");
  await new Promise((done) => setTimeout(done, 5));
  assert.equal(marked, 2);
  assert.match(read("components/admin/RichTextEditor.js"), /keyboard: \{ bindings: \{ tab: false \} \}/);
});

test("27. Posts and events: no '/' in the address, and an old address leads to the new one", () => {
  const { normalizeSlug } = require("../lib/slug.js");
  const one = (text) => normalizeSlug(text, { folders: false }).slug;
  assert.equal(one("Test Post!!!! /../x"), "test-post-x");
  assert.equal(one("Events"), "events");
  assert.equal(normalizeSlug("about-us/At Glance").slug, "about-us/at-glance");
  assert.equal(normalizeSlug("events").valid, false);
  for (const [folder, address] of [["blogs", "blog"], ["events", "events"]]) {
    for (const file of [`app/api/admin/${folder}/route.js`, `app/api/admin/${folder}/[id]/route.js`]) assert.match(read(file), /normalizeSlug\([^;]*\{ folders: false \}\)/);
    for (const file of [`app/api/admin/${folder}/[id]/route.js`, `app/api/admin/${folder}/[id]/workflow/route.js`]) assert.match(read(file), new RegExp(`await keepOldAddress\\("${address}", oldSlug, `));
    assert.match(read(`app/(site)/${address}/[slug]/page.js`), new RegExp(`await movedAddress\\("${address}", params\\.slug\\)`));
  }
});

test("28. Posts carry the Indian date, and someone who asks can be taken off the newsletter list", () => {
  const { formatPostDate } = require("../components/blog/blogDisplay.js");
  assert.equal(formatPostDate("2026-12-30T19:46:00Z"), "December 31, 2026");
  assert.equal(formatPostDate("2026-12-31T18:00:00Z"), "December 31, 2026");
  assert.equal(formatPostDate(""), "");
  for (const file of ["components/blog/BlogSidebar.js", "components/blog/BlogArchives.js", "components/site/BlogListing/BlogListing.js", "components/site/BlogDetails/BlogDetails.js"]) assert.doesNotMatch(read(file), /getUTC/);
  assert.match(read("lib/rbac/catalog.js"), /subscribers: "submissions"/);
  assert.match(read("app/api/admin/subscribers/[id]/route.js"), /await requireAuth\(req\)/);
});

test("29. An annual report is found under its card's title, year and cover, not its file name", async () => {
  // Stand-ins for the database: a scanned report (no text), one uploaded before it had a card, one without a card.
  const folder = fs.mkdtempSync(path.join(require("os").tmpdir(), "reports-"));
  fs.mkdirSync(path.join(folder, "uploads"));
  fs.writeFileSync(path.join(folder, "uploads/scan.pdf"), "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF");
  const kept = { env: process.env.MEDIA_PUBLIC_DIR, db: global.mongoose };
  process.env.MEDIA_PUBLIC_DIR = folder;
  global.mongoose = { conn: {}, promise: null };
  const Page = require("../models/Page");
  const Media = require("../models/Media");
  const PdfSearchIndex = require("../models/PdfSearchIndex");
  const originals = [[Page, "findOne"], [Media, "find"], [PdfSearchIndex, "find"], [PdfSearchIndex, "findOne"], [PdfSearchIndex, "findOneAndUpdate"]].map(([model, name]) => [model, name, model[name]]);
  const lean = (value) => () => ({ lean: async () => value });
  try {
    const cards = [
      { name: "52nd Annual Report 2019-20", tag: "Annual Report", pdfUrl: "/uploads/scan.pdf", image: "/cover-52.jpg" },
      { name: "59th Annual Report 2026-27", tag: "Annual Report", pdfUrl: "/media/new", image: "/cover-59.jpg" },
      { name: "51st Annual Report 2018-19", tag: "Annual Report", pdfUrl: "/uploads/not-read.pdf" },
    ];
    Page.findOne = lean({ slug: "media/annual-reports", status: "published", layout: [{ baseComponent: "Reports", props: { reportsItems: cards } }] });
    Media.find = lean([{ originalName: "AnnualReport 19-20_compressed.pdf", publicUrl: "/uploads/scan.pdf" }]);
    const saved = [];
    PdfSearchIndex.findOne = async () => saved.at(-1) || null;
    PdfSearchIndex.findOneAndUpdate = async (_, record) => (saved.push(record), record);
    const warn = console.warn;
    console.warn = () => {};
    await require("../lib/pdf/extractor").indexAllAnnualReports().finally(() => { console.warn = warn; });
    assert.deepEqual(saved.map((r) => [r.title, r.year, r.coverImage, r.status]), [["52nd Annual Report 2019-20", "2019-20", "/cover-52.jpg", "no_text"]]);

    PdfSearchIndex.find = lean([
      { _id: "a", url: "/uploads/scan.pdf", title: "AnnualReport 19-20_compressed.pdf", category: "annual-report" },
      { _id: "b", url: "/media/new", title: "59th-final_v2.pdf", year: "Annual Report", category: "annual-report", extractedText: "Zakat was given to 200 families" },
      { _id: "c", url: "/uploads/other.pdf", title: "Annual Report 2010-11", year: "Annual Report", category: "annual-report" },
    ]);
    const search = (query) => require("../lib/search/unifiedSearch").searchAnnualReports({ query, tokens: query.toLowerCase().split(" "), regex: new RegExp(query, "i") });
    const all = await search("annual");
    assert.deepEqual(all.map((r) => [r.title, r.year, r.image]), [
      ["52nd Annual Report 2019-20", "2019-20", "/cover-52.jpg"],
      ["59th Annual Report 2026-27", "2026-27", "/cover-59.jpg"],
      ["Annual Report 2010-11", "2010-11", ""],
      ["51st Annual Report 2018-19", "2018-19", ""],
    ]);
    for (const result of all) assert.equal(result.excerpt, `MESCO Annual Report for the financial year ${result.year}. Document available in PDF.`);
    assert.deepEqual((await search("zakat")).map((r) => [r.title, r.excerpt]), [["59th Annual Report 2026-27", "Zakat was given to 200 families"]]);
    assert.deepEqual(await search("compressed"), []);
  } finally {
    for (const [model, name, original] of originals) model[name] = original;
    global.mongoose = kept.db;
    if (kept.env === undefined) delete process.env.MEDIA_PUBLIC_DIR;
    else process.env.MEDIA_PUBLIC_DIR = kept.env;
    fs.rmSync(folder, { recursive: true, force: true });
  }
});

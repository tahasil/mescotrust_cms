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
    readText({ mainTitle: "Section Title", subTitle: "Subtitle", subTitle2: "Subtitle 2", heading: "What is Lorem Ipsum?", revealStart: "top 86%", errorNameRequired: "Full name is required", fieldConfig: { zakat: { label: "Donation Category" } }, xTitle: "Hidden", xTitleEnabled: false, text: "Free clinics" }),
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

test("30. Send Now in the edit window of a saved notification really sends it", () => {
  const save = read("components/admin/push-notifications/PushNotificationsModule.js").match(/const handleSubmitDrawer[\s\S]*?\n  };\n/)[0];
  const sends = save.indexOf("fetch(`${url}/send`, { method: \"POST\" })");
  assert.ok(sends > save.indexOf("body: JSON.stringify(values)"), "saved first, then sent");
  assert.ok(sends < save.indexOf("Notification broadcast complete!"), "the message comes after sending");
  assert.match(save, /if \(isEditing && values\.sendImmediately\)/, "a new one is sent by the route that creates it, not twice");
});

test("31. No page a visitor can call fetches an address that came with the request", async () => {
  // The picture resizer and the PDF viewer both showed anyone's file under MESCO's address.
  const reviewed = [
    "app/api/media/[id]/route.js", // address from the media library
    "app/media/[id]/route.js",
    "app/api/public/recaptcha/script/route.js", // one fixed address
    "app/api/public/social-wall/media/[id]/route.js", // address from an approved post, on a list of hosts
  ];
  const root = path.join(__dirname, "..");
  const fetching = fs
    .readdirSync(path.join(root, "app"), { recursive: true })
    .map((file) => `app/${file.split(path.sep).join("/")}`)
    .filter((file) => file.endsWith("/route.js") && !file.startsWith("app/api/admin/"))
    .filter((file) => /\bfetch\(|https?\.(get|request)\(/.test(read(file)));
  assert.deepStrictEqual(fetching.filter((file) => !reviewed.includes(file)), []);

  // Next's "@/" alias and "next/server", which plain Node can't find by itself.
  const hooks = require("node:module").registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === "next/server") return nextResolve("next/server.js", context);
      if (!specifier.startsWith("@/")) return nextResolve(specifier, context);
      return nextResolve(require("url").pathToFileURL(path.join(root, `${specifier.slice(2)}.js`)).href, context);
    },
  });
  const { GET } = await loadEsm("app/api/public/notices/pdf/route.js");
  hooks.deregister();
  const { NextRequest } = require("next/server");
  const open = (src) => GET(new NextRequest(`https://mesco.test/api/public/pdf-viewer?src=${encodeURIComponent(src)}`, { headers: { host: "mesco.test" } }));
  const kept = { env: process.env.MEDIA_PUBLIC_DIR, fetch: global.fetch };
  // The app remembers its first upload folder, which may be the one test 29 made. Never the real one.
  const tmp = require("os").tmpdir();
  process.env.MEDIA_PUBLIC_DIR = path.join(tmp, `mesco-pdf-${process.pid}`);
  const folder = require("../lib/storage/localStorage").resolvePublicRoot();
  assert.ok(folder.startsWith(tmp + path.sep) || folder.startsWith(path.resolve(tmp) + path.sep), folder);
  fs.mkdirSync(path.join(folder, "uploads/careers"), { recursive: true });
  for (const name of ["Annual Report.pdf", "careers/cv.pdf"]) fs.writeFileSync(path.join(folder, "uploads", name), "%PDF-1.4");
  global.fetch = () => assert.fail("nothing is fetched");
  try {
    // 415 tells the viewer to open the address itself.
    for (const src of ["https://example.com/a.pdf", "//example.com/uploads/a.pdf", "http://169.254.169.254/a.pdf"]) assert.equal((await open(src)).status, 415, src);
    const own = await open("/uploads/Annual%20Report.pdf");
    assert.equal(own.status, 200);
    assert.equal(await own.text(), "%PDF-1.4");
    assert.equal((await open("https://mesco.test/uploads/Annual%20Report.pdf")).status, 200);
    assert.equal((await open("/uploads/gone.pdf")).status, 404);
    for (const src of ["/uploads/careers/cv.pdf", "/uploads/%63areers/cv.pdf", "/uploads/%2563areers/cv.pdf", "/uploads/x/../careers/cv.pdf", "/etc/a.pdf"]) assert.ok([400, 404].includes((await open(src)).status), src);
  } finally {
    global.fetch = kept.fetch;
    if (kept.env === undefined) delete process.env.MEDIA_PUBLIC_DIR;
    else process.env.MEDIA_PUBLIC_DIR = kept.env;
    fs.rmSync(folder, { recursive: true, force: true });
  }
});

test("32. A page in the search results shows a real picture of it or none, never its faded banner background", async () => {
  const Page = require("../models/Page");
  const { searchPages } = require("../lib/search/unifiedSearch");
  const original = Page.find;
  const banner = { props: { title: "Scholarship", bgImage: "/faded.webp" } };
  const pages = [
    { _id: 1, slug: "a", title: "Careers", layout: [banner] },
    { _id: 2, slug: "b", title: "Milestones", layout: [banner, { props: { title: "Our story", imageDesktop: "/school.jpg" } }] },
    { _id: 3, slug: "c", title: "Zakat", meta: { metaImage: "/share.jpg" }, layout: [banner, { props: { image: "/other.jpg" } }] },
  ];
  Page.find = () => ({ lean: async () => pages });
  try {
    const found = await searchPages({ query: "scholarship", tokens: ["scholarship"], regex: /scholarship/i });
    assert.deepEqual(found.map((r) => [r.title, r.image]), [["Careers", ""], ["Milestones", "/school.jpg"], ["Zakat", "/share.jpg"]]);
  } finally {
    Page.find = original;
  }
});

test("33. A photo's rounded frame isn't put on a padded column, and the breadcrumb is readable when no colour is chosen", () => {
  const root = path.join(__dirname, "..");
  const files = fs.readdirSync(path.join(root, "components"), { recursive: true }).filter((f) => f.endsWith(".js"));
  for (const file of files) {
    const code = fs.readFileSync(path.join(root, "components", file), "utf8");
    assert.doesNotMatch(code, /<Col\b[^>]*className="[^"]*fable-media/, file);
  }
  const css = fs.readFileSync(path.join(root, "app/globals.css"), "utf8");
  const crumb = css.match(/\.fable-page-hero \.fable-page-hero__crumb \{([^}]*)\}/)[1];
  assert.match(crumb, /\n\s*color: var\(--theme-cream, #fbfaf7\);/);
});

test("34. Small text on the site isn't drawn in the brand red or a light grey", () => {
  const site = path.join(__dirname, "..");
  const read = (file) => fs.readFileSync(path.join(site, file), "utf8");
  // Section labels, names and dates go through the readable red, button fills through the darker one.
  const slider = read("components/site/StoriesSlider/StoriesSlider.js");
  for (const name of ["subtitle", "index", "name", "role"]) assert.match(slider, new RegExp(`"--story-${name}": textColor\\(`), name);
  const news = read("components/site/LatestNews/LatestNews.js");
  for (const name of ["sub-title", "tag"]) assert.match(news, new RegExp(`"--news-${name}": textColor\\(`), name);
  const quotes = read("components/site/Testimonials/Testimonials.js");
  for (const name of ["subtitle", "name", "role"]) assert.match(quotes, new RegExp(`"--q-${name}": textColor\\(`), name);
  assert.match(read("components/site/CTABanner/CTABanner.js"), /button--primary \{\s*background: var\(--cta-banner-button\);/);
  assert.match(read("components/site/Subscribe/Subscribe.js"), /"--finale-primary-bg":getSmallButtonFill\(/);
  // A button's fill is behind small white text, so every section takes it from getSmallButtonFill.
  const fills = [];
  for (const folder of ["components/site", "components/blog", "components/events", "components/forms"]) {
    for (const file of fs.readdirSync(path.join(site, folder), { recursive: true })) {
      if (!file.endsWith(".js") || /EditForm|defaults|HomeHero2|StoriesSlider/.test(file)) continue;
      for (const [line] of read(path.join(folder, file)).matchAll(/^.*(?:\b(?:color|getColor|resolveColor|themeColor|themedColor|componentColor|colorFromKey|colorValue)\([^)\n]*(?:Button|Btn|button|btn)(?:Bg|Background)ColorKey|(?:button|btn)-bg, var\(--primary-color).*$/gim)) {
        if (!/hover|nav|remove|download|qr|secondary|slug|getSmallButtonFill/i.test(line)) fills.push(`${file}: ${line.trim()}`);
      }
    }
  }
  assert.deepEqual(fills, []);
  // Everywhere else: a plain rule with small type and one of these colours, outside hover, icons and placeholders.
  const faint = /color:\s*(var\(--primary-color\b[^;]*|#e03c33|\$\{getColor\("primary"\)\}|rgba\(0, ?0, ?0, ?0?\.[1-4]\d*\)|#9[49]a3[ab][f8])\s*;/i;
  const known = new Set(["cart-qty", "faq-clear-icon", "comment-avatar"]); // grey on the dark Donate bar (6 to 1), and two icons
  const found = [];
  for (const folder of ["components/site", "components/blog", "components/events", "components/forms", "components/alumni", "components/search", "components/donations"]) {
    for (const file of fs.readdirSync(path.join(site, folder), { recursive: true })) {
      if (!file.endsWith(".js") || file.includes("EditForm")) continue;
      for (const [, name, body] of read(path.join(folder, file)).matchAll(/([^{}`;]*)\{([^{}]*(?:\$\{[^}]*\}[^{}]*)*)\}/g)) {
        const size = body.match(/font-size:\s*(\d+(?:\.\d+)?)px/);
        if (!size || Number(size[1]) >= 18 || !faint.test(body) || /hover|placeholder|::|icon|svg/i.test(name)) continue;
        if (![...known].some((k) => name.includes(k))) found.push(`${file}: ${name.trim().split("\n").pop()}`);
      }
    }
  }
  assert.deepEqual(found, []);
});

test("35. Search reads whole questions, matches words from their beginning, and puts the page about it first", async () => {
  const { markedParts, queryMatcher, searchWords } = require("../lib/search/searchWords");
  assert.deepEqual(searchWords("how can I get scholarship for college?"), ["scholarship", "college"]);
  assert.deepEqual(searchWords("where is the clinic"), ["clinic"]);
  assert.ok(queryMatcher("scholarship college").test("College fees and a scholarship"));
  assert.ok(!queryMatcher("ration").test("Registration and collaboration"));
  assert.ok(queryMatcher("clinics").test("Our clinic in Mumbra"));
  assert.deepEqual(markedParts("Where ration kits and registration", "where is the ration").filter((p) => p.found).map((p) => p.text), ["ration"]);
  // The results page runs in the visitor's browser: Safari before 16.4 can't read a lookbehind.
  assert.doesNotMatch(fs.readFileSync(path.join(__dirname, "../components/search/SearchResultsClient.js"), "utf8"), /wordRegex|queryMatcher|\(\?<[!=]/);

  const { performUnifiedSearch } = require("../lib/search/unifiedSearch");
  const models = ["Page", "Event", "Blog", "BlogCategory", "PdfSearchIndex"].map((name) => require(`../models/${name}`));
  const kept = models.map((model) => model.find);
  const keptOne = models[0].findOne;
  const keptDb = global.mongoose;
  const list = (rows) => ({ lean: async () => rows, sort: () => list(rows), limit: () => list(rows), select: () => list(rows), populate: () => list(rows) });
  const page = (title, text) => ({ _id: title, slug: title.toLowerCase().replace(/ /g, "-"), title, layout: [{ props: { paragraph: text } }] });
  const pages = [
    page("Alumni", "Did a scholarship help you?"),
    page("Contact Us", "Scholarships, dialysis and more"),
    page("Educational Support", "Scholarship for college. A scholarship covers fees. Each scholarship is renewed. Scholarship rules"),
    page("Medical Aid", "Dialysis support. Dialysis for six months. Dialysis centres. Dialysis lottery"),
  ];
  const report = { _id: "r", url: "/r.pdf", title: "Annual Report 2024-25", year: "2024-25", category: "annual-report", extractedText: "dialysis scholarship ".repeat(60) };
  global.mongoose = { conn: {}, promise: null };
  models.forEach((model) => { model.find = (query) => list(model.modelName === "Page" && !query?.$or ? pages : model.modelName === "PdfSearchIndex" ? [report] : []); });
  models[0].findOne = () => list(null);
  try {
    const titles = async (query) => (await performUnifiedSearch({ query })).items.map((item) => item.title);
    assert.deepEqual((await titles("dialysis")).slice(0, 2), ["Medical Aid", "Annual Report 2024-25"]);
    assert.equal((await titles("scholarship"))[0], "Educational Support");
    assert.equal((await titles("my grandmother needs dialysis"))[0], "Medical Aid");
    assert.equal((await titles("how can i get scholarship for college"))[0], "Educational Support");
    assert.deepEqual(await titles("zzzz qqqq"), []);
  } finally {
    models.forEach((model, i) => { model.find = kept[i]; });
    models[0].findOne = keptOne;
    global.mongoose = keptDb;
  }
  const chat = fs.readFileSync(path.join(__dirname, "../lib/chatbot/service.js"), "utf8");
  assert.doesNotMatch(chat, /\b(question|answer|value)\.includes\(query/);
  assert.match(chat, /if \(!ranked\.length\) \{[^]{0,200}searchWords\(query\)/);
});


test("36. keyboard: no loading screen on a jump within the page, sliders wait, copies and the cookie banner in order", () => {
  const loader = read("components/site/PageTransitionLoader.js");
  const onPopState = loader.slice(loader.indexOf("const onPopState = () => {"), loader.indexOf("const onPageShow"));
  let started = 0;
  const window = { location: { pathname: "/faq", search: "" } };
  const pop = new Function("window", "placeRef", "startNavigationLoader", `${onPopState}; return onPopState;`)(window, { current: "/faq" }, () => { started += 1; });
  pop();
  assert.strictEqual(started, 0, "Skip to main content stays on the page");
  window.location.pathname = "/blog";
  pop();
  assert.strictEqual(started, 1, "Back to another page still shows it");

  // The Carousel's own pauseOnFocus never hears about a link in a slide (31 Dec: it moved on after 4 seconds).
  for (const file of ["components/site/EventsSlider/EventsSlider.js", "components/site/HomeHero/HomeHero.js"]) {
    const source = read(file);
    assert.match(source, /\{\.\.\.waitForKeyboard\(carouselRef\)\}/, file);
    assert.match(source, /<Carousel\s+ref=\{carouselRef\}/, file);
  }
  const helper = read("components/common/useSlideTabOrder.js");
  const calls = [];
  const inner = { onSlideFocus: () => calls.push("wait"), onSlideBlur: () => calls.push("go on") };
  const keyboard = new Function(`${helper.slice(helper.indexOf("export const waitForKeyboard"), helper.indexOf("});") + 3).replace("export const waitForKeyboard =", "return")}`)()({ current: { innerSlider: inner } });
  const frame = { contains: (e) => e === "next link" };
  keyboard.onFocus({ target: { matches: () => false } });
  keyboard.onFocus({ target: { matches: (s) => s === ":focus-visible" } });
  keyboard.onBlur({ currentTarget: frame, relatedTarget: "next link" });
  keyboard.onBlur({ currentTarget: frame, relatedTarget: null });
  assert.deepStrictEqual(calls, ["wait", "go on"], "not for a mouse, and not between two links in it");
  assert.match(read("components/site/Testimonials/Testimonials.js"), /if \(!autoplay \|\| tipIndex !== null/, "an open quote stays open");
  assert.match(read("components/site/HomeSlider/HomeSlider.js"), /querySelector\(":focus-visible"\)\) goTo/);
  // The bars are thin lines with an invisible edge: "background" would paint the edge as well.
  for (const file of ["HomeSlider.js", "Style2.js"]) {
    const rules = [...read(`components/site/HomeSlider/${file}`).matchAll(/\.home-slider-rail button(?:\.is-active)? \{([^}]*)\}/g)].map((m) => m[1]);
    for (const rule of rules.filter((r) => /!important/.test(r) && !/background-clip/.test(r))) assert.doesNotMatch(rule, /[\s;]background:/, file);
    // With 10px of invisible edge on both sides, anything under 24px leaves no line to see (phones, 31 Dec).
    const widths = rules.flatMap((r) => [...r.matchAll(/(?:^|[\s;])width: ([\d.]+)px/g)].map((m) => Number(m[1])));
    assert.ok(widths.length >= 2, `${file}: found the widths`);
    for (const width of widths) assert.ok(width >= 24, `${file}: a slide button is ${width}px wide`);
  }
  assert.match(read("components/layout/PublicShell.js"), /^ {2}useSlideTabOrder\(\);/m);
  const layout = read("app/(site)/layout.js");
  assert.ok(layout.indexOf("<CookieConsent />") < layout.indexOf("<PublicShell\n"), "the cookie banner comes before the menu");
  assert.match(read("app/globals.css"), /html:has\(\.public-site\) \{\s*scroll-padding-top: 100px;/);
  assert.match(read("app/globals.css"), /\.public-site a:focus-visible \{\s*outline: revert;/);
});

test("37. the impact numbers are in the page itself, not 0", () => {
  const source = read("components/site/OurImpact/OurImpact.js");
  const cell = source.slice(source.indexOf('className="impactNumber"'), source.indexOf('className="impactLabel"'));
  assert.doesNotMatch(cell, /"0"/);
  assert.match(cell, /aria-label=\{number\(item\?\.number, 0\)\.toLocaleString\(locale\)\}/);
});

test("38. whatever opens over the page takes the keyboard along and gives it back when it closes", async () => {
  const { JSDOM } = require("jsdom");
  const { window } = new JSDOM(`<button id="opener">Open</button><div id="panel" tabindex="-1"><button id="first">A</button><a id="last" href="/b">B</a></div>`);
  const { document } = window;
  const el = (id) => document.getElementById(id);
  for (const id of ["first", "last"]) el(id).getClientRects = () => [1];
  const source = read("components/common/useDialogFocus.js").replace(/^import .*\n/m, "").replace("export function useDialogFocus", "return function useDialogFocus");
  let close;
  const useDialogFocus = new Function("useEffect", "document", "window", source)((effect) => { close = effect(); }, document, { setTimeout: (run) => run() });
  const tab = (shiftKey = false) => {
    const event = new window.KeyboardEvent("keydown", { key: "Tab", shiftKey, bubbles: true, cancelable: true });
    document.dispatchEvent(event);
    return document.activeElement.id;
  };
  el("opener").focus();
  useDialogFocus(true, { current: el("panel") });
  assert.strictEqual(document.activeElement.id, "panel");
  assert.strictEqual(tab(true), "last", "Shift+Tab from the start goes round to the end");
  assert.strictEqual(tab(), "first", "and Tab from the end to the start");
  close();
  assert.strictEqual(document.activeElement.id, "opener");

  const menu = read("components/appearance/ResponsiveHeaderStyle.js").split("export const MobileMenu = styled.div`")[1].split("`;")[0];
  assert.match(menu, /visibility: \$\{\(props\) => \(props\.\$open \? "visible" : "hidden"\)\}/, "the closed phone menu is out of the Tab order");

  // These look after the keyboard themselves: <dialog> does it, or they open without being asked.
  const own = ["appearance/FooterFeedback.js", "layout/RoutePopupHost.js", "site/CookieConsent/CookieConsent.js", "site/PushNotification/PushNotificationWidget.js", "site/Videogallery/Videogallery.js"];
  const dialogs = fs.readdirSync(path.join(__dirname, "..", "components"), { recursive: true })
    .filter((file) => file.endsWith(".js") && !file.startsWith("admin") && !file.endsWith("EditForm.js") && /role="dialog"|<dialog/.test(read(`components/${file}`)));
  assert.ok(dialogs.length > 8, "the search still finds them");
  assert.deepStrictEqual(dialogs.filter((file) => !own.includes(file) && !/useDialogFocus\(/.test(read(`components/${file}`))), []);
});

test("39. Donate keeps the cursor while it looks a donor up, says the new total, and Esc closes a main menu", () => {
  const donate = read("components/site/DonateNow/DonateNow.js");
  assert.match(donate, /readOnly=\{key === "lookup" && lookupState\.loading\}\s*disabled=\{key !== "lookup" && disabled\}/);
  assert.match(donate, /role="status">\{spokenTotal\}</);
  assert.strictEqual(donate.split("giveBack();").length - 1, 2, "after a refusal and after a lost connection");
  const header = read("components/appearance/AppearanceHeader.js");
  const [hover, closed] = [".appearance-nav-item:hover .appearance-dropdown,", ".appearance-nav-item.is-closed .appearance-dropdown {"].map((rule) => header.indexOf(rule));
  assert.ok(hover > 0 && closed > hover, "the closed rule comes last, or the open one wins");
});

test("40. nothing on the site takes the ring away from a button the keyboard is on, and every slider waits", () => {
  const files = ["components", "app"].flatMap((folder) => fs.readdirSync(path.join(__dirname, "..", folder), { recursive: true }).map((file) => `${folder}/${file}`))
    .filter((file) => /\.(js|tsx|css)$/.test(file) && !/\/admin\/|EditForm/.test(file));
  assert.ok(files.length > 200, "the search still finds them");
  const bare = files.flatMap((file) => {
    const source = read(file);
    return [...source.matchAll(/([^{};]*:focus-visible)\s*\{([^{}]*)\}/g)]
      .filter(([, selector, body]) => /outline: (?:none|0)\b/.test(body) && !/box-shadow: (?!none)/.test(body) && !/cms-header-nav-custom-trigger/.test(selector))
      .map(([, selector]) => `${file}: ${selector.trim().split("\n").pop().trim()}`);
  });
  assert.deepStrictEqual(bare, []);
  for (const file of ["components/blog/BlogComments.js", "components/site/VolunteersFeedback/VolunteersFeedback.js", "components/site/Volunteer/Volunteer.js"]) {
    assert.match(read(file), /&?:focus \{[^}]*(?:border-color|box-shadow): [^;]*--primary-text-color/, file);
  }
  for (const file of ["components/site/StoriesSlider/StoriesSlider.js", "components/cms/blocks/Slider.js"]) {
    assert.match(read(file), /onFocus=\{\(event\) => event\.target\.matches\(":focus-visible"\) && setPaused\(true\)\}\s*onBlur=\{\(\) => setPaused\(false\)\}/, file);
  }
});

test("41. the notifications card leaves room for what Tab reaches", () => {
  const widget = read("components/site/PushNotification/PushNotificationWidget.js");
  assert.match(widget, /setProperty\("--mesco-push-space", `\$\{Math\.round\(window\.innerHeight - card\.getBoundingClientRect\(\)\.top/);
  assert.match(widget, /html:has\(body \.mesco-push-card\)\) \{\s*scroll-padding-bottom: min\(var\(--mesco-push-space/);
  assert.match(widget, /body:has\(\.mesco-push-card\)\) \{\s*padding-bottom: var\(--mesco-push-space/);
  assert.match(widget, /window\.innerHeight >= 500 &&/, "not by itself on a phone held sideways");
  assert.match(widget, /ref=\{setCard\}\s*className="mesco-push-card"/);
  assert.match(widget, /\}, \[card\]\);/);
});

test("42. Update and Save do nothing before the content is there, or when it couldn't be fetched", async () => {
  const { JSDOM } = require("jsdom");
  const { document } = new JSDOM(`<div class="ant-drawer"><button>Update</button><div class="ant-drawer-body"><div class="ant-spin"></div></div></div>`).window;
  const source = read("components/admin/forms/updateLoadedForm.js").replace(/^"use client";|^import .*$/gm, "").replace("export async function updateLoadedForm", "return async function updateLoadedForm");
  const told = [];
  let shown = 0;
  const updateLoadedForm = new Function("message", "showFirstError", source)({ info: (text) => told.push(text) }, () => { shown += 1; });
  let updates = 0;
  const form = { current: { update: () => { updates += 1; return "saved"; } } };
  const event = { currentTarget: document.querySelector("button") };
  assert.strictEqual(await updateLoadedForm(event, form), false, "only a spinner in the panel: nothing is saved");
  assert.deepStrictEqual([updates, told.length], [0, 1]);
  document.querySelector(".ant-drawer-body").innerHTML = '<form class="ant-form"><div class="ant-form-item"><input></div></form>';
  assert.strictEqual(await updateLoadedForm(event, form), "saved");
  assert.strictEqual(updates, 1);
  // A refused field is named, not only in a closed group nobody sees.
  form.current.update = () => Promise.reject(new Error("refused"));
  await assert.rejects(updateLoadedForm(event, form));
  assert.strictEqual(shown, 2, "looked for a refused field after both");

  // Every panel goes through it. Popups, Appearance, the page editor, Components and Gallery each had their own.
  const files = ["components/admin", "app/admin"].flatMap((folder) => fs.readdirSync(path.join(__dirname, "..", folder), { recursive: true }).filter((f) => f.endsWith(".js")).map((f) => `${folder}/${f}`));
  assert.deepStrictEqual(files.filter((f) => !f.endsWith("updateLoadedForm.js") && /\.current\??\.update\b/.test(read(f))), []);
  assert.strictEqual(files.filter((f) => /updateLoadedForm\(event, /.test(read(f)) && !f.endsWith("updateLoadedForm.js")).length, 5);

  // A failed fetch of the theme is a failure, not an empty theme.
  assert.match(read("components/admin/theme/shared.js"), /const res = await fetch\("\/api\/theme"\);\s*if \(!res\.ok\) throw/);
  const screens = ["components/admin/theme/AdminThemeSettings.js", "components/admin/theme/FrontendThemeSettings.js", "components/admin/AppearanceEditor.js", ...["media/settings", "chatbot", "pages/[id]", "blogs/[id]", "events/[id]"].map((s) => `app/admin/(authenticated)/${s}/page.js`)];
  for (const screen of screens) assert.match(read(screen), /<LoadFailed \/>/, screen);
  // The section forms fall back to their sample text when their own fetch fails, so Components asks first.
  assert.match(read("app/admin/(authenticated)/components/[id]/edit/page.js"), /<SectionContentGate componentId=\{record\.componentId\}>\s*<div [^>]*>\s*<EditFormComp/);
  assert.match(read("components/admin/forms/SectionContentGate.js"), /if \(state === "failed"\) return <LoadFailed \/>/);
});

test("43. Update keeps what's in the groups of fields nobody opened", () => {
  // validateFields() answers only with the fields that are on the page, and a closed group isn't until it's opened.
  // From 20 October to 31 December "Welcome to MESCO" and "Our Impact" lost all their other text this way.
  const forms = ["components/site", "components/appearance", "components/admin"].flatMap((folder) => fs.readdirSync(path.join(__dirname, "..", folder), { recursive: true }).filter((f) => f.endsWith("Form.js")).map((f) => `${folder}/${f}`));
  const grouped = forms.filter((f) => /<Collapse|<Tabs/.test(read(f)));
  assert.ok(grouped.length > 70, "the search still finds the section forms");
  const partial = grouped.filter((f) => !read(f).includes("getFieldsValue(true)") && !/\.map\(\(item\) => \(\{ \.\.\.item, forceRender: true \}\)\)/.test(read(f)));
  assert.deepStrictEqual(partial, []);
  for (const f of grouped.filter((x) => read(x).includes("getFieldsValue(true)"))) assert.doesNotMatch(read(f), /\bvalues = await form\.validateFields\(\)/, f);
  // Form.useWatch() has no value either while the group is closed. An effect that writes to the form asks the form.
  const guessing = forms.flatMap((f) => {
    const src = read(f);
    const watched = [...src.matchAll(/const (\w+) = Form\.useWatch\("(\w+)", form\)/g)];
    const effects = src.split(/\n  useEffect\(/).slice(1).map((part) => part.slice(0, part.search(/\n  \}, \[|\n  \}\);/))).filter((body) => /form\.setFields?Values?\(/.test(body));
    return watched.filter(([, name, field]) => effects.some((body) => new RegExp(`\\b${name}\\b`).test(body) && !body.includes(`form.getFieldValue("${field}")`))).map(([, , field]) => `${f}: ${field}`);
  });
  assert.deepStrictEqual(guessing, []);
  const role = read("app/api/admin/rbac/roles/[key]/route.js");
  assert.match(role, /const users = sameRights \? \[\] : await/, "saving a role as it is signs nobody out");
});

test("44. every section in the editor is also on the public site", () => {
  // Modal was missing from the public list: visitors would have got a grey box "Unavailable block: LeaveusamessageModal".
  const { SITE_COMPONENT_IDS } = new Function(`${read("lib/siteComponentRegistry.js").replace(/export /g, "")}; return { SITE_COMPONENT_IDS };`)();
  const publicList = read("components/site/publicComponents.js");
  assert.ok(SITE_COMPONENT_IDS.length > 60);
  assert.deepStrictEqual(SITE_COMPONENT_IDS.filter((id) => !publicList.includes(`export { default as ${id} } from "./${id}/${id}";`)), []);
  assert.match(read("app/api/admin/site-components/route.js"), /writeFileSync\(publicListPath/, "a new section is added to it");
  assert.match(read("components/cms/ComponentRenderer.js"), /return showHidden \? <UnavailableBlock/, "the grey box is for the page editor only");
});

test("45. saved robots.txt and sitemap follow the site to a new address, and each admin screen has its own tab title", () => {
  const source = read("lib/siteFiles.js");
  const withOwnAddress = new Function(`return ${source.slice(source.indexOf("export function withOwnAddress") + 7, source.indexOf("\nfunction siteFileMode"))}`)();
  assert.strictEqual(
    withOwnAddress("robots", "User-agent: *\nDisallow: /admin\n\nSitemap: https://demo.example.org/sitemap.xml\n", "https://mesco.example"),
    "User-agent: *\nDisallow: /admin\n\nSitemap: https://mesco.example/sitemap.xml\n",
  );
  assert.strictEqual(withOwnAddress("robots", "Sitemap: https://news.example.org/news-sitemap.xml", "https://mesco.example"), "Sitemap: https://news.example.org/news-sitemap.xml", "another file is left alone");
  assert.strictEqual(withOwnAddress("sitemap", "<url><loc>https://demo.example.org/about-us</loc></url>", "https://mesco.example"), "<url><loc>https://mesco.example/about-us</loc></url>");
  assert.match(source, /content: withOwnAddress\(normalizedType, saved\.content,/);

  const { adminScreenTitle } = new Function(`${read("components/admin/search/adminSearchScreens.js").replace(/^export /gm, "")}; return { adminScreenTitle };`)();
  assert.strictEqual(adminScreenTitle("/admin"), "Dashboard | MESCO admin");
  assert.strictEqual(adminScreenTitle("/admin/pages"), "Pages | MESCO admin");
  assert.strictEqual(adminScreenTitle("/admin/pages/new"), "Add page | MESCO admin");
  assert.strictEqual(adminScreenTitle("/admin/pages/6a1b"), "Pages | MESCO admin");
  assert.strictEqual(adminScreenTitle("/admin/forbidden"), "Access denied | MESCO admin");
  assert.strictEqual(adminScreenTitle("/admin/something-else"), "MESCO admin");
  assert.match(read("components/admin/AdminLayoutClient.js"), /const title = adminScreenTitle\(fromSliders \? "\/admin\/sliders" : pathname\);/);
});

test("46. an address or shortcode can be typed with its hyphens, and Publish names sections with sample text", () => {
  const { addressWhileTyping } = require("../lib/admin/addressWhileTyping.js");
  const type = (text) => [...text].reduce((value, key) => addressWhileTyping(value + key), "");
  assert.strictEqual(type("about-us"), "about-us", "typed key by key (it became aboutus)");
  assert.strictEqual(type("About us 2027"), "about-us-2027");
  assert.strictEqual(type(" - about"), "about");

  // No field may cut off its own last hyphen on every key. Filling the address from the title is fine.
  const wrong = [];
  const files = ["app/admin", "components/admin"].flatMap((folder) =>
    fs.readdirSync(path.join(__dirname, "..", folder), { recursive: true }).filter((f) => f.endsWith(".js")).map((f) => `${folder}/${f}`));
  for (const file of files) {
    const source = read(file);
    for (const [, name, field] of source.matchAll(/name="(slug|shortcode)"([\s\S]*?)<\/Form\.Item>/g)) {
      if (/onChange=\{[^}]*?(?:slugify|toUrlSlug)\(e\.target\.value\)/.test(field)) wrong.push(`${file}: ${name}`);
    }
    for (const [, value, change] of source.matchAll(/value=\{(\w*[sS]hortcode)\}([\s\S]{0,600}?)\/>/g)) {
      if (/onChange=\{\(e\) => \w+\((?:slugify|toUrlSlug)\(/.test(change)) wrong.push(`${file}: ${value}`);
    }
  }
  assert.deepStrictEqual(wrong, []);

  const { sectionsWithSampleText, publishQuestion } = require("../lib/admin/sampleText.js");
  const layout = [
    { baseComponent: "InMedia", props: { items: [{ text: "<p>Lorem&nbsp;<b>ipsum</b> dolor</p>" }] } },
    { baseComponent: "TextBlock", hidden: true, props: { text: "Lorem ipsum" } },
    { baseComponent: "Mission", props: { text: "Education for all", image: null } },
  ];
  assert.deepStrictEqual(sectionsWithSampleText(layout), ["In Media"]);
  assert.strictEqual(publishQuestion("/a", layout.slice(2)), "It will be visible to everyone at /a.");
  assert.match(publishQuestion("/a", layout), /sample text \("Lorem ipsum"\) in: In Media\./);
  for (const page of ["new", "[id]"]) {
    assert.match(read(`app/admin/(authenticated)/pages/${page}/page.js`), /content: publishQuestion\(path, layoutRef\.current\)/);
  }
  assert.match(read("lib/validateLayout.js"), /it's the sample the section came with/);
});

test("47. the box over an editor loses each mistake as it's put right, and says a taken address at its field", () => {
  const source = read("components/admin/forms/saveFeedback.js");
  const from = source.indexOf("function notSavedYet(");
  const { notSavedYet, stillWrong, refusedField } = new Function(
    `${source.slice(from, source.indexOf("export function useSaveFeedback("))}; return { notSavedYet, stillWrong, refusedField };`,
  )();
  const form = (errors, checking = []) => ({
    getFieldsError: () => Object.entries(errors).map(([name, list]) => ({ name: name.split("."), errors: list })),
    isFieldValidating: (name) => checking.includes([].concat(name).join(".")),
  });
  const fields = [{ name: ["title"], text: "Enter a title" }, { name: ["slug"], text: "Enter an address" }];
  assert.deepStrictEqual(stillWrong(form({ title: [], slug: ["x"] }), fields).map((f) => f.name[0]), ["slug"]);
  assert.strictEqual(stillWrong(form({ title: [], slug: [] }), fields).length, 0);
  assert.strictEqual(stillWrong(form({ title: [], slug: [] }, ["slug"]), fields).length, 1, "still being checked");
  assert.strictEqual(stillWrong(form({ title: [] }), fields).length, 1, "a field in a closed group stays on the list");
  assert.match(notSavedYet(fields.slice(1)).detail, /^1 field needs/);
  assert.strictEqual(refusedField(form({ slug: [] }), "A page with this slug already exists"), "slug");
  assert.strictEqual(refusedField(form({ title: [] }), "A page with this slug already exists"), null);
  assert.strictEqual(refusedField(form({ slug: [] }), "Server error"), null);

  const rsvp = read("components/admin/events/EventRsvpFields.js");
  assert.doesNotMatch(rsvp, /min=\{1\}/, "-5 became 1 without a word");
  assert.match(rsvp, /Capacity must be 1 or more/);
  assert.match(read("app/admin/(authenticated)/events/new/page.js"), /name="featuredImageMobile"/);
  assert.doesNotMatch(read("app/admin/(authenticated)/users/page.js"), /roleOptions\.find\(\(role\) => role\.value === "editor"\)/);
});

test("48. a link field in the admin refuses what isn't a link", async () => {
  const { isLink } = await loadEsm("lib/admin/linkRule.js");
  for (const good of ["", "/get-involved/notices", "https://example.org/a?b=1", "#top", "mailto:a@example.org", "tel:+912224441442", "javascript:void(0)"]) assert.ok(isLink(good), good);
  for (const bad of ["!!!!", "get-involved/notices", "www.example.org", "https://", "https://nothing", "two words"]) assert.ok(!isLink(bad), bad);

  // Every such field has this rule or one of its own. The map's address is an embed code, checked by its own code.
  const without = [];
  const files = ["app/admin", "components"].flatMap((folder) =>
    fs.readdirSync(path.join(__dirname, "..", folder), { recursive: true }).filter((f) => f.endsWith(".js")).map((f) => `${folder}/${f}`));
  let seen = 0;
  for (const file of files) {
    for (const [tag] of read(file).matchAll(/<Form\.Item\b(?:=>|[^>])*>/g)) {
      const name = /name=(?:"([^"]+)"|\{[^}]*"([A-Za-z]+)"\]\})/.exec(tag);
      const field = name && (name[1] || name[2]);
      if (!field || !/(Url|Link|Href|^url|^link|^href)$/.test(field) || /image|photo|video|pdf|map|youtube|poster|linkedin|icon|logo\w*Url$/i.test(field)) continue;
      seen += 1;
      if (!/linkRule|pattern|validator|LINK|type: "url"|rules=\{(?!\[)/.test(tag)) without.push(`${file}: ${field}`);
    }
  }
  assert.ok(seen > 30, `only ${seen} link fields found`);
  assert.deepStrictEqual(without, []);
  assert.match(read("app/admin/(authenticated)/menus/page.js"), /const badLink = flatItems\.find/);
});

test("49. Form Builder: boxes can be emptied, a form needs a name, answers need words, and an opened answer is read", async () => {
  const editor = read("app/admin/(authenticated)/form-builder/[formId]/edit/page.js");
  const normalize = editor.slice(editor.indexOf("function normalizeSchema("), editor.indexOf("function ensureUniqueFieldName("));
  assert.doesNotMatch(normalize, /\?\.(label|title) \|\| `(Question|Option|Section) /, "an emptied box filled itself again: \"Question 1Your full name\"");
  assert.doesNotMatch(editor, /"Section 1"/, "visitors saw it as a heading");
  assert.doesNotMatch(editor, /\|\| "Untitled Form";\s*if|formName \|\| ""\)\.trim\(\) \|\|/, "Save doesn't make up a name");
  assert.match(editor, /Enter a form title before saving/);
  assert.match(read("app/admin/(authenticated)/form-builder/page.js"), /if \(!createName\.trim\(\)\) \{\s*setCreateRefused\(true\)/);
  assert.match(read("app/admin/(authenticated)/form-builder/[formId]/submissions/page.js"), /setDetailItem\(\{ \.\.\.data, isRead: true \}\)/);
  const { textAnswerError } = await loadEsm("lib/formValidation.js");
  for (const [label, value] of [["Your comments", "!!!!"], ["Your full name", "123"], ["Name of student", "00000"]]) assert.ok(textAnswerError(label, value), `${label}: ${value}`);
  for (const [label, value] of [["How many people?", "123"], ["Your full name", "Fatima D’Souza"], ["Name", "फ़ातिमा"], ["School name", "School No. 2"], ["Name", ""]]) assert.strictEqual(textAnswerError(label, value), "", `${label}: ${value}`);
  const embed = read("components/site/FormEmbed/FormEmbed.js");
  assert.match(embed, /type === "paragraph"\) \{\s*rules\.push\(\{\s*validator: \(_, value\) => \{\s*const problem = textAnswerError\(fieldLabel, value\)/);
  assert.match(read("lib/forms/runtimeValidation.js"), /textAnswerError\(question\?\.label, value\)/);
  assert.match(embed, /getSmallButtonFill\(runtimeStyleSettings\.buttonBgColor \|\| "Primary"\)/, "a form without a colour of its own had the faint button");
});

test("50. an emptied text editor counts as empty, and \"unread\" on the dashboard opens the unread ones", () => {
  const source = read("components/admin/RichTextEditor.js");
  const pattern = new Function(`return ${/typeof sanitized === "string" && (\/.*?\/i?)\.test\(sanitized\)/.exec(source)[1]}`)();
  for (const empty of ["", "<p><br></p>", "<p> </p>", "<p></p>"]) assert.ok(pattern.test(empty), empty);
  for (const kept of ["<p>a</p>", "<p><br></p><p><br></p>", '<p class="ql-align-center"><br></p>', '<p><img src="/a.jpg"></p>']) assert.ok(!pattern.test(kept), kept);

  const dashboard = read("lib/admin/dashboardData.js");
  for (const [, href, load] of dashboard.matchAll(/href: "([^"]+)",\s*load: \(\) => count\((.*)\),/g)) {
    if (!/isRead: false|UNREAD_CONTACTS/.test(load) || href === "/admin/form-builder") continue;
    assert.match(href, /\?status=unread$/, href);
    const page = read(`app/admin/(authenticated)${href.replace("/admin", "").split("?")[0]}/page.js`);
    assert.match(page, /\.get\("status"\)/, `${href} reads it`);
    assert.match(page, /value: "unread"/, `${href} offers it`);
  }
  // The admin's own colours painted over the red of a refused box and of error text.
  const shell = read("components/admin/AdminLayoutClient.js");
  assert.match(shell, /\.ant-typography-danger:not\(#_\) \{\s*color: #C0322A !important/);
  assert.match(shell, /\.ant-input-status-error[^{]*\.ant-select-status-error \.ant-select-selector\):not\(#_\) \{\s*border-color: #C0322A !important/);
  assert.match(read("components/site/CookieConsent/CookieConsent.js"), /\.ant-notification-bottomRight[\s\S]{0,120}bottom: var\(--mesco-cookie-space/);
});

/**
 * Contract tests for the alumni portal (UAT3 T3-14, BRD-21). Fully offline:
 * no database, no server, no email. See docs/ALUMNI_PORTAL_PLAN.md.
 *
 * Run with: npm run test:alumni
 */

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { pathToFileURL } = require("url");
const { registerHooks } = require("node:module");
const { test } = require("node:test");

const root = path.join(__dirname, "..");
const source = (file) => fs.readFileSync(path.join(root, file), "utf8");

// The permission catalog imports with the Next.js "@/" alias; resolve it here.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("@/")) {
      let file = path.join(root, specifier.slice(2));
      if (!/\.[cm]?js$/.test(file)) file += ".js";
      return nextResolve(pathToFileURL(file).href, context);
    }
    return nextResolve(specifier, context);
  },
});

const rules = require("../lib/alumni/alumniRules.js");
const auth = require("../lib/alumni/alumniAuth.js");
const donorAuth = require("../lib/donations/donorHistoryAuth.js");
const { signToken } = require("../lib/donations/signedToken.js");
const { renderAlumniEmail } = require("../lib/emailTemplates/alumni.js");
const catalog = require("../lib/rbac/catalog.js");

const NOW = new Date("2027-03-10T06:00:00.000Z");

const SETTINGS = rules.normalizeSettings({});
const GOOD_PROFILE = {
  fullName: "Fatima Khan",
  institution: "MESCO Grammar School",
  batchYear: 2012,
  country: "india",
  city: "Hyderabad",
  profession: "Healthcare and medicine",
  jobTitle: "Doctor",
  organisation: "City Hospital",
  bio: "Line one.\n\n\n\nLine two.",
  linkedinUrl: "linkedin.com/in/fatima",
  phone: "+91 98480 22338",
  consent: true,
};

const listedDoc = (extra = {}) => ({
  _id: "65f000000000000000000001",
  slug: "fatima-khan-3f9a1c",
  email: "Fatima@Example.com",
  phone: "+91 98480 22338",
  adminNotes: "met at 2019 reunion",
  rejectionReason: "",
  consentAt: NOW,
  status: "approved",
  showInDirectory: true,
  showEmailToMembers: false,
  fullName: "Fatima Khan",
  batchYear: 2012,
  photo: { url: "/uploads/alumni/profiles/a.webp", storageKey: "uploads/alumni/profiles/a.webp" },
  linkedinUrl: "https://www.linkedin.com/in/fatima",
  ...extra,
});

test("1. A complete profile is accepted and cleaned", () => {
  const { value, errors } = rules.normalizeProfileInput(GOOD_PROFILE, SETTINGS, NOW);
  assert.deepStrictEqual(errors, {});
  assert.strictEqual(value.country, "India", "country is matched to the list spelling");
  assert.strictEqual(value.linkedinUrl, "https://linkedin.com/in/fatima");
  assert.strictEqual(value.bio, "Line one.\n\nLine two.", "runs of blank lines collapse to one");
  assert.strictEqual(value.showInDirectory, true);
  assert.strictEqual(value.showEmailToMembers, false, "email sharing is opt-in");
});

test("2. Missing or bad profile fields come back as field errors", () => {
  const { errors } = rules.normalizeProfileInput(
    {
      fullName: " ",
      institution: "",
      batchYear: 1800,
      country: "Atlantis",
      profession: "Astronaut",
      phone: "call me",
      linkedinUrl: "https://evil.example/linkedin.com/in/x",
      consent: false,
    },
    SETTINGS,
    NOW,
  );
  for (const field of ["fullName", "institution", "batchYear", "country", "profession", "phone", "linkedinUrl", "consent"]) {
    assert.ok(errors[field], `expected an error for ${field}`);
  }
  assert.ok(rules.normalizeProfileInput({ ...GOOD_PROFILE, batchYear: NOW.getFullYear() + 7 }, SETTINGS, NOW).errors.batchYear);
  assert.ok(!rules.normalizeProfileInput({ ...GOOD_PROFILE, batchYear: NOW.getFullYear() + 6 }, SETTINGS, NOW).errors.batchYear);
});

test("3. Text is stripped of tags and capped; institution follows the admin list when set", () => {
  const { value } = rules.normalizeProfileInput(
    { ...GOOD_PROFILE, fullName: "<img src=x onerror=alert(1)>Ayesha <b>Begum</b>", bio: "x".repeat(900) },
    SETTINGS,
    NOW,
  );
  assert.strictEqual(value.fullName, "Ayesha Begum");
  assert.strictEqual(value.bio.length, rules.LIMITS.bio);

  const listed = rules.normalizeSettings({ institutions: ["MESCO Grammar School", "MESCO Junior College"] });
  assert.strictEqual(rules.normalizeProfileInput({ ...GOOD_PROFILE, institution: "mesco grammar school" }, listed, NOW).value.institution, "MESCO Grammar School");
  assert.ok(rules.normalizeProfileInput({ ...GOOD_PROFILE, institution: "Some Other School" }, listed, NOW).errors.institution);
});

test("4. Public profile never carries phone, notes, reasons or consent; email only when shared with members", () => {
  const doc = listedDoc({ showEmailToMembers: true, rejectionReason: "secret" });
  const publicView = rules.toPublicProfile(doc);
  for (const key of ["email", "phone", "adminNotes", "rejectionReason", "consentAt", "status", "_id"]) {
    assert.ok(!(key in publicView), `${key} must not be public`);
  }
  assert.strictEqual(rules.toPublicProfile(doc, { includeEmail: true }).email, "fatima@example.com");
  assert.ok(!("email" in rules.toPublicProfile(listedDoc(), { includeEmail: true })), "not shared -> no email even for members");
  assert.ok(!JSON.stringify(rules.toPublicProfile(doc, { includeEmail: true })).includes("98480"));
  assert.ok(!("bio" in rules.toPublicProfile(doc, { includeBio: false })));
  assert.strictEqual(rules.toPublicProfile(listedDoc({ featuredQuote: "hi" })).featuredQuote, "", "quote only for featured members");
});

test("5. Own profile shows the member their private fields; the reason only when not approved", () => {
  const own = rules.toOwnProfile(listedDoc({ rejectionReason: "old reason" }));
  assert.strictEqual(own.email, "fatima@example.com");
  assert.strictEqual(own.phone, "+91 98480 22338");
  assert.strictEqual(own.rejectionReason, "");
  assert.strictEqual(rules.toOwnProfile(listedDoc({ status: "rejected", rejectionReason: "Add your batch" })).rejectionReason, "Add your batch");
  assert.ok(!("adminNotes" in own));
});

test("6. Visibility: directory and board follow the settings, stories are always public", () => {
  const visitor = { signedIn: false, member: false };
  const pending = { signedIn: true, member: false };
  const member = { signedIn: true, member: true };
  const open = rules.normalizeSettings({ directoryVisibility: "public", boardVisibility: "public" });
  const closed = rules.normalizeSettings({ directoryVisibility: "members", boardVisibility: "members" });

  assert.strictEqual(rules.canViewDirectory(open, visitor), true);
  assert.strictEqual(rules.canViewDirectory(closed, visitor), false);
  assert.strictEqual(rules.canViewDirectory(closed, pending), false, "a pending member is not a member yet");
  assert.strictEqual(rules.canViewDirectory(closed, member), true);
  for (const type of ["job", "community", "meetup"]) {
    assert.strictEqual(rules.canViewPostType(type, closed, visitor), false, type);
    assert.strictEqual(rules.canViewPostType(type, closed, member), true, type);
    assert.strictEqual(rules.canViewPostType(type, open, visitor), true, type);
  }
  assert.strictEqual(rules.canViewPostType("story", closed, visitor), true);
  assert.strictEqual(rules.DEFAULT_ALUMNI_SETTINGS.boardVisibility, "members", "job posts are internal by default");
  assert.strictEqual(rules.isIndexablePostType("story"), true);
  assert.strictEqual(rules.isIndexablePostType("job"), false);
});

test("7. Settings are normalised: unsafe portal paths, unknown post types and bad emails are dropped", () => {
  const s = rules.normalizeSettings({
    portalPath: "//evil.example/alumni",
    memberPostTypes: ["job", "spam", "job", "story"],
    notifyEmail: "not-an-email",
    directoryVisibility: "everyone",
    professions: [],
    meetupEventTag: "  Alumni ",
  });
  assert.strictEqual(s.portalPath, "/alumni");
  assert.deepStrictEqual(s.memberPostTypes, ["job", "story"]);
  assert.strictEqual(s.notifyEmail, "");
  assert.strictEqual(s.directoryVisibility, "public");
  assert.deepStrictEqual(s.professions, [...rules.DEFAULT_PROFESSIONS]);
  assert.strictEqual(s.meetupEventTag, "alumni");
  assert.strictEqual(rules.normalizeSettings({ portalPath: "/get-involved/alumni?x=1" }).portalPath, "/get-involved/alumni");
  assert.strictEqual(rules.normalizeSettings({ portalPath: "javascript:alert(1)" }).portalPath, "/alumni");
  assert.ok(!("notifyEmail" in rules.toPublicSettings(s)), "the alumni contact email isn't sent to browsers");
});

test("8. Job posts need an organisation and a safe way to apply", () => {
  const base = { type: "job", title: "Staff nurse", body: "We are hiring two staff nurses for our new clinic." };
  assert.ok(rules.normalizePostInput({ ...base, job: {} }).errors["job.organisation"]);
  assert.ok(rules.normalizePostInput({ ...base, job: { organisation: "Clinic" } }).errors["job.applyUrl"]);
  assert.ok(rules.normalizePostInput({ ...base, job: { organisation: "Clinic", applyUrl: "javascript:alert(1)" } }).errors["job.applyUrl"]);
  const ok = rules.normalizePostInput({ ...base, job: { organisation: "Clinic", applyEmail: "HR@Clinic.org", workType: "weird" } });
  assert.deepStrictEqual(ok.errors, {});
  assert.strictEqual(ok.value.job.applyEmail, "hr@clinic.org");
  assert.strictEqual(ok.value.job.workType, "full_time");
  assert.ok(rules.normalizePostInput({ ...base, type: "spam" }).errors.type);
  assert.ok(rules.normalizePostInput(base, { allowedTypes: ["story"] }).errors.type, "members only get the allowed types");
});

test("9. Meetups need a future date and a city unless online", () => {
  const base = { type: "meetup", title: "Dubai alumni dinner", body: "Let's meet for dinner and catch up with everyone." };
  const past = rules.normalizePostInput({ ...base, meetup: { startsAt: "2027-03-01T10:00:00Z", city: "Dubai" } }, { now: NOW });
  assert.ok(past.errors["meetup.startsAt"]);
  const noCity = rules.normalizePostInput({ ...base, meetup: { startsAt: "2027-04-01T15:00:00Z" } }, { now: NOW });
  assert.ok(noCity.errors["meetup.city"]);
  const online = rules.normalizePostInput({ ...base, meetup: { startsAt: "2027-04-01T15:00:00Z", isOnline: true, joinUrl: "https://meet.example.org/x" } }, { now: NOW });
  assert.deepStrictEqual(online.errors, {});
});

test("10. Public posts hide the author's email and only link listed authors; closed jobs are marked", () => {
  const author = listedDoc({ email: "fatima@example.com" });
  const post = {
    _id: "65f0000000000000000000aa",
    type: "job",
    title: "Nurse",
    body: "Body text for the job post.",
    authorType: "alumni",
    authorProfile: author,
    status: "published",
    publishedAt: NOW,
    job: { organisation: "Clinic", applyUrl: "https://clinic.example.org/jobs", closesAt: new Date("2027-03-09T00:00:00Z") },
  };
  const view = rules.toPublicPost(post, { now: NOW });
  assert.ok(!JSON.stringify(view).includes("fatima@example.com"));
  assert.strictEqual(view.authorSlug, "fatima-khan-3f9a1c");
  assert.strictEqual(view.job.closed, true);
  assert.strictEqual(rules.toPublicPost({ ...post, authorProfile: listedDoc({ showInDirectory: false }) }).authorSlug, "");
  assert.strictEqual(rules.toPublicPost({ ...post, authorType: "admin", authorName: "MESCO Trust" }).authorName, "MESCO Trust");
  const reply = rules.toPublicReply({ _id: "x", body: "hi", authorProfile: listedDoc({ status: "archived" }), status: "published" });
  assert.strictEqual(reply.authorSlug, "", "archived authors aren't linked");
});

test("11. Directory query only lists approved, visible members and escapes search text", () => {
  const filter = rules.buildDirectoryQuery({ q: "a.*(", batch: "2012", country: "uae", profession: "Law" });
  assert.strictEqual(filter.status, "approved");
  assert.deepStrictEqual(filter.showInDirectory, { $ne: false });
  assert.strictEqual(filter.batchYear, 2012);
  assert.strictEqual(filter.country, undefined, "unknown countries are ignored");
  assert.strictEqual(filter.$or[0].fullName.source, "a\\.\\*\\(");
  assert.strictEqual(rules.buildDirectoryQuery({ batch: "1800" }).batchYear, undefined);
});

test("12. Alumni sessions use their own key: donor history tokens don't open the portal", () => {
  const env = { NEXTAUTH_SECRET: "test-secret" };
  const key = auth.getAlumniKey(env);
  assert.ok(key && key !== donorAuth.getHistoryKey(env));
  const token = auth.issueAlumniSession("Member@Example.com", key, NOW.getTime());
  assert.deepStrictEqual(auth.readAlumniSession(token, key, NOW.getTime()), {
    email: "member@example.com",
    exp: NOW.getTime() + auth.SESSION_TTL_MS,
  });
  assert.strictEqual(auth.readAlumniSession(token, key, NOW.getTime() + auth.SESSION_TTL_MS + 1), null);
  const donorToken = donorAuth.issueHistorySession("member@example.com", donorAuth.getHistoryKey(env), NOW.getTime());
  assert.strictEqual(auth.readAlumniSession(donorToken, key, NOW.getTime()), null);
  const wrongPurpose = signToken({ purpose: "donor-history", email: "member@example.com", exp: NOW.getTime() + 1000 }, key);
  assert.strictEqual(auth.readAlumniSession(wrongPurpose, key, NOW.getTime()), null);
  assert.strictEqual(auth.getAlumniKey({}), "", "no secret -> fail closed");
  const cookie = auth.getAlumniCookieOptions({ secure: true });
  assert.strictEqual(cookie.httpOnly, true);
  assert.strictEqual(cookie.sameSite, "lax");
  assert.strictEqual(cookie.secure, true);
  assert.deepStrictEqual(auth.toViewer({ email: "a@b.co" }, { _id: "1", status: "pending" }), { signedIn: true, member: false, profileId: "1" });
});

test("13. Links: LinkedIn only, web links only http(s), slugs are unguessable", () => {
  assert.strictEqual(rules.cleanLinkedInUrl("https://in.linkedin.com/in/x"), "https://in.linkedin.com/in/x");
  assert.strictEqual(rules.cleanLinkedInUrl("https://linkedin.com.evil.example/in/x"), "");
  assert.strictEqual(rules.cleanLinkedInUrl("javascript:alert(1)"), "");
  assert.strictEqual(rules.cleanWebLink("data:text/html,hi"), "");
  assert.strictEqual(rules.cleanWebLink("https://user:pw@example.org"), "");
  assert.strictEqual(rules.buildProfileSlug("Zoë  O'Brien!", "A1b2C3"), "zoe-o-brien-a1b2c3");
  assert.strictEqual(rules.buildProfileSlug("", "abc"), "member-abc");
  assert.ok(rules.isValidSlug("zoe-o-brien-a1b2c3"));
  assert.ok(!rules.isValidSlug("../etc"));
  assert.strictEqual(rules.exportCell("=HYPERLINK(1)"), "'=HYPERLINK(1)");
  assert.strictEqual(rules.exportCell("Fatima"), "Fatima");
});

test("14. Emails escape what members type", () => {
  const { html, subject, text } = renderAlumniEmail({ kind: "member_rejected", name: '<script>x</script>"', reason: "Batch & <b>year</b>" });
  assert.ok(!html.includes("<script>x"));
  assert.ok(html.includes("&lt;script&gt;"));
  assert.ok(html.includes("Batch &amp; &lt;b&gt;year"));
  assert.ok(!/\n/.test(subject));
  assert.ok(text.includes("Reason: Batch & <b>year</b>"), "plain text keeps the words");
  const code = renderAlumniEmail({ kind: "code", code: "123456" });
  assert.ok(code.subject.startsWith("123456"));
  assert.throws(() => renderAlumniEmail({ kind: "nope" }));
});

test("15. Permissions: Alumni is the last catalog module and maps every screen and API", () => {
  const keys = catalog.buildPermissionDefinitions().map((item) => item.key);
  const alumniKeys = keys.filter((key) => key.startsWith("alumni."));
  assert.deepStrictEqual(keys.slice(-alumniKeys.length), alumniKeys, "appended last so existing bitmask positions don't move");
  assert.strictEqual(catalog.getPermissionForAdminPage("/admin/alumni"), "alumni.view");
  assert.strictEqual(catalog.getPermissionForMenuKey("/admin/alumni"), "alumni.view");
  const api = (p, m) => catalog.getRequiredPermissionsForAdminApi(p, m);
  assert.strictEqual(api("/api/admin/alumni/profiles", "GET"), "alumni.view");
  assert.strictEqual(api("/api/admin/alumni/profiles/65f000000000000000000001", "PUT"), "alumni.edit");
  assert.strictEqual(api("/api/admin/alumni/profiles/65f000000000000000000001", "DELETE"), "alumni.delete");
  assert.strictEqual(api("/api/admin/alumni/profiles/export", "POST"), "alumni.export_data");
  assert.strictEqual(api("/api/admin/alumni/posts", "POST"), "alumni.create");
  assert.strictEqual(api("/api/admin/alumni/settings", "GET"), "alumni.settings_access");
  assert.strictEqual(api("/api/admin/alumni/settings", "PUT"), "alumni.settings_access");
});

test("16. One-time grant: Admin gets everything, Editor no export or settings, Author nothing, applied once", () => {
  const roles = ["super_admin", "admin", "editor", "author"].map((key) => ({ key, appliedPermissionGrants: [] }));
  const plan = Object.fromEntries(catalog.planAdditivePermissionGrants(roles).map((item) => [item.roleKey, item.keys.sort()]));
  const all = catalog.buildPermissionDefinitions().filter((item) => item.module === "alumni").map((item) => item.key).sort();
  assert.deepStrictEqual(plan.admin, all);
  assert.deepStrictEqual(plan.super_admin, all);
  assert.deepStrictEqual(plan.editor, all.filter((key) => key !== "alumni.export_data" && key !== "alumni.settings_access"));
  assert.deepStrictEqual(plan.author, []);
  const done = roles.map((role) => ({ ...role, appliedPermissionGrants: catalog.ADDITIVE_PERMISSION_GRANTS.map((g) => g.id) }));
  assert.deepStrictEqual(catalog.planAdditivePermissionGrants(done), [], "a recorded grant is never applied again");

  const bootstrap = source("lib/rbac/bootstrap.js");
  const block = bootstrap.slice(bootstrap.indexOf("planAdditivePermissionGrants(grantRoles)"), bootstrap.indexOf("const users = await User.find"));
  assert.ok(block.includes("$inc: { permissionVersion: 1 }"));
  assert.ok(!block.includes("sessionVersion"), "the grant must not sign anyone out");
});

test("17. Routes: admin routes check sign-in, member writes check membership, public reads use the whitelists", () => {
  const walk = (dir) =>
    fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((entry) =>
      entry.isDirectory() ? walk(path.join(dir, entry.name)) : entry.name === "route.js" ? [path.join(dir, entry.name)] : [],
    );
  const adminRoutes = walk("app/api/admin/alumni");
  assert.ok(adminRoutes.length >= 8);
  for (const file of adminRoutes) {
    const text = source(file);
    const handlers = text.match(/export async function (GET|POST|PUT|DELETE)/g) || [];
    const checks = text.match(/await requireAuth\(req\)/g) || [];
    assert.strictEqual(checks.length, handlers.length, `${file}: every handler calls requireAuth`);
  }
  for (const file of ["app/api/public/alumni/posts/route.js", "app/api/public/alumni/posts/[id]/replies/route.js"]) {
    assert.ok(source(file).includes("requireMember(viewer)"), `${file} must require an approved member`);
  }
  const directory = source("app/api/public/alumni/directory/route.js");
  assert.ok(!/CARD_FIELDS\s*=\s*"[^"]*\b(email|phone|adminNotes)\b/.test(directory), "directory never selects private fields");
  assert.ok(directory.includes("toPublicProfile"));
  assert.ok(!source("app/(site)/alumni/profile/[slug]/page.js").includes("index: true"), "profiles are never indexed");
});

test("18. The three sections are registered everywhere the Page Builder looks", () => {
  const ids = ["AlumniDirectory", "AlumniBoard", "AlumniShowcase"];
  const registry = source("lib/siteComponentRegistry.js");
  const index = source("components/site/index.js");
  const publicComponents = source("components/site/publicComponents.js");
  for (const id of ids) {
    assert.ok(registry.includes(`"${id}"`), `${id} in siteComponentRegistry`);
    assert.ok(new RegExp(`\\b${id}: ${id}EditForm\\b`).test(index), `${id} in EDITABLE_SITE_EDIT_FORMS`);
    assert.ok(publicComponents.includes(`as ${id} }`), `${id} in publicComponents`);
    assert.ok(fs.existsSync(path.join(root, "components/site", id, "EditForm.js")), `${id}/EditForm.js`);
    const component = source(`components/site/${id}/${id}.js`);
    assert.ok(/<FullWidthBackground className=\{sectionBgClassName\}/.test(component), `${id} keeps the section wrapper`);
    assert.ok(/<PageContainer /.test(component), `${id} keeps the page container`);
    assert.ok(!component.includes("dangerouslySetInnerHTML"), `${id} never renders member text as HTML`);
  }
});

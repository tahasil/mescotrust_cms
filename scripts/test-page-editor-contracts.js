/**
 * Offline contract tests for the page editor (admin simplification, phase 1).
 * No database, no .env, no dev server.
 *
 * Run with: npm run test:page-editor
 *
 *   1. withoutHiddenBlocks drops hidden blocks, nested ones too.
 *   2. The careers openings list ignores hidden Careers and form blocks.
 *   3. Social share image: http(s) links and site paths only.
 *   4. Publishing and unpublishing are told apart from ordinary saves.
 *   5. The Page schema stores `hidden` on the block and `meta.metaImage`.
 *   6. Every public reader of Page.layout skips hidden blocks.
 *   7. The Page Builder canvas still shows hidden blocks; the site doesn't.
 *   8. Layers rows have Move up / Move down / Show-hide with labels.
 *   9. The save routes check pages.publish and validate the share image.
 *  10. The editors use Save draft / Publish / Update live page and Ctrl+S.
 *  11. Hidden FAQ questions and hidden Annual Reports stay out of Google and search.
 *  12. The Pages list: menu order follows the header's menu, bulk actions only
 *      touch pages on screen, publish controls need edit too.
 *  13. Admin screens render without hydration errors or a broken layout:
 *      InlineStyle never gets a `css` prop, the always-mounted settings modals
 *      wait for hydration, and a new admin screen opens at the top.
 *  14. Picture sizes and required text are checked when a page goes live, never
 *      on a draft, and closing a section with changes asks first.
 *  15. Posts and events: edits are saved before a status change, the status
 *      list only offers Draft and Published, and unpublishing asks first.
 *  16. Admin lists that filter in the browser load every record, not the first 50.
 *  17. Nothing half-finished goes live unnoticed: undated events ask, the footer
 *      email is checked, and Indent in the menu moves one level.
 *  18. Pop-ups with a form ask before they're closed with something typed in
 *      them, and the menu editor asks before it's left.
 */

const fs = require("fs");
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");

const root = path.resolve(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

const { withoutHiddenBlocks, isHiddenBlock } = require("../lib/visibleBlocks");
const { getPageOpeningContext } = require("../lib/careers/openings");
const { validateMetaImage, changesPublishedState } = require("../lib/pageMeta");

test("1. withoutHiddenBlocks drops hidden blocks, nested ones too", () => {
  const visibleChild = { instanceId: "c1", baseComponent: "Paragraph", props: {} };
  const layout = [
    { instanceId: "a", baseComponent: "HeroBanner", props: {} },
    { instanceId: "b", baseComponent: "CTABanner", props: {}, hidden: true },
    {
      instanceId: "s",
      baseComponent: "Section",
      props: { layout: [visibleChild, { instanceId: "c2", baseComponent: "Image", hidden: true }] },
    },
  ];
  const out = withoutHiddenBlocks(layout);
  assert.deepEqual(out.map((b) => b.instanceId), ["a", "s"]);
  assert.deepEqual(out[1].props.layout.map((b) => b.instanceId), ["c1"]);
  assert.equal(layout[2].props.layout.length, 2, "the saved layout isn't changed");
  assert.equal(out[0], layout[0], "untouched blocks keep their identity");
  assert.deepEqual(withoutHiddenBlocks(undefined), []);
  assert.equal(isHiddenBlock({ hidden: "true" }), false, "only a real true hides a block");
  assert.equal(isHiddenBlock({ props: { hidden: true } }), false, "the flag lives on the block, not in props");
});

test("2. the careers openings list ignores hidden blocks", () => {
  const layout = [
    { baseComponent: "Careers", hidden: true, props: { careersItems: [{ title: "Teacher" }] } },
    { baseComponent: "Careers", props: { careersItems: [{ title: "Accountant" }] } },
    { baseComponent: "CareersUpload", hidden: true, props: {} },
  ];
  const context = getPageOpeningContext(layout);
  assert.deepEqual(context.jobs, ["Accountant"]);
  assert.equal(context.hasCareersForm, false);
});

test("3. social share image accepts http(s) links and site paths only", () => {
  for (const ok of [
    "",
    "/media/6a5f69859579fedf145ba239?size=original&format=auto",
    "/uploads/share.png",
    "https://mescotrust.org/share.jpg",
    "http://example.com/a.png",
  ]) {
    assert.equal(validateMetaImage(ok).error, undefined, ok);
  }
  assert.equal(validateMetaImage("  /a.png  ").value, "/a.png");
  assert.equal(validateMetaImage(undefined).value, "");
  for (const bad of [
    "javascript:alert(1)",
    "data:image/png;base64,AAAA",
    "//evil.example/a.png",
    "/\\evil.example/a.png",
    "ftp://example.com/a.png",
    "share.png",
    "/a.png\" onerror=\"x",
    "https://exa mple.com/a.png",
    `/${"a".repeat(1000)}`,
    { url: "/a.png" },
  ]) {
    assert.ok(validateMetaImage(bad).error, `rejects ${String(bad).slice(0, 40)}`);
  }
});

test("4. publishing and unpublishing are told apart from ordinary saves", () => {
  assert.equal(changesPublishedState("draft", "published"), true);
  assert.equal(changesPublishedState("published", "draft"), true);
  assert.equal(changesPublishedState("published", "published"), false);
  assert.equal(changesPublishedState("draft", "draft"), false);
  assert.equal(changesPublishedState("published", undefined), false, "no status in the request");
});

test("5. the Page schema stores hidden on the block and meta.metaImage", () => {
  const source = read("models/Page.js");
  const blockSchema = source.slice(source.indexOf("const blockSchema"), source.indexOf("const pageSchema"));
  assert.match(blockSchema, /hidden:\s*\{\s*type:\s*Boolean,\s*default:\s*false\s*\}/);
  assert.match(source, /metaImage:\s*\{\s*type:\s*String/);
});

test("6. every public reader of Page.layout skips hidden blocks", () => {
  const readers = [
    "app/(site)/page.js",
    "app/(site)/[...slug]/page.js",
    "app/(site)/_resolved/[...slug]/page.js",
    "app/(site)/resolved-pages/[...slug]/page.js",
    "app/(site)/preview/[id]/page.js",
    "components/cms/PageBuilderPage.js",
    "app/api/public/pages/[slug]/route.js",
    "app/api/public/careers-upload/route.js",
    "app/api/public/internship-upload/openings/route.js",
    "lib/search/unifiedSearch.js",
    "lib/pdf/extractor.js",
  ];
  for (const file of readers) {
    assert.match(read(file), /withoutHiddenBlocks\(/, file);
  }
  const search = read("lib/search/unifiedSearch.js");
  assert.doesNotMatch(search, /for \(const block of (?:page|arPage)\.layout/, "search walks visible blocks only");
  assert.doesNotMatch(read("lib/media/usageTracker.js"), /withoutHiddenBlocks/, "media usage still counts hidden blocks");
});

test("7. the canvas shows hidden blocks, the site doesn't", () => {
  const renderer = read("components/cms/ComponentRenderer.js");
  assert.match(renderer, /showHidden = false/);
  assert.match(renderer, /isHiddenBlock\(block\)/);
  const builder = read("components/admin/PageBuilder.js");
  assert.match(builder, /<ComponentRenderer\s+showHidden/);
  assert.match(builder, />\s*Hidden\s*</, "hidden blocks carry a Hidden label on the canvas");
});

test("8. layers rows have Move up / Move down / Show-hide with labels", () => {
  const builder = read("components/admin/PageBuilder.js");
  assert.match(builder, /const \[layersPanelOpen, setLayersPanelOpen\] = useState\(true\)/, "Layers open by default");
  assert.match(builder, /onMoveUp=\{handleMoveUp\}/);
  assert.match(builder, /onMoveDown=\{handleMoveDown\}/);
  assert.match(builder, /onToggleHidden=\{handleToggleHidden\}/);
  assert.match(builder, /aria-label=\{`Move \$\{blockName\} up`\}/);
  assert.match(builder, /aria-label=\{`Move \$\{blockName\} down`\}/);
  assert.match(builder, /"Show on page" : "Hide from page"/);
});

test("9. the save routes check pages.publish and validate the share image", () => {
  const put = read("app/api/admin/pages/[id]/route.js");
  assert.match(put, /changesPublishedState\(page\.status, status\)/);
  assert.match(put, /hasPermissionKey\(session\.permissionKeys, "pages\.publish"\)/);
  assert.match(put, /status: 403/);
  assert.match(put, /validateMetaImage\(meta\.metaImage\)/);
  const post = read("app/api/admin/pages/route.js");
  assert.match(post, /status === "published" && !hasPermissionKey\(session\.permissionKeys, "pages\.publish"\)/);
  assert.match(post, /validateMetaImage\(meta\.metaImage\)/);
});

test("10. the editors use Save draft / Publish / Update live page and Ctrl+S", () => {
  const edit = read("app/admin/(authenticated)/pages/[id]/page.js");
  for (const text of ["Save draft", "Publish", "Update live page", "Unpublish", "Draft saved", "Page published", "Live page updated", "Publish this page?"]) {
    assert.ok(edit.includes(text), `edit page: ${text}`);
  }
  assert.match(edit, /useAdminPermission\("pages\.publish"\)/);
  assert.match(edit, /usePageSaveShortcut\(/);
  assert.doesNotMatch(edit, /name="status"/, "no second status control in Page Settings");
  assert.match(edit, /showSocialImage/);

  const created = read("app/admin/(authenticated)/pages/new/page.js");
  for (const text of ["Save draft", "Publish", "Draft saved", "Page published", "Publish this page?"]) {
    assert.ok(created.includes(text), `new page: ${text}`);
  }
  assert.doesNotMatch(created, /name="status"/);

  const seo = read("components/admin/forms/SeoFields.js");
  assert.match(seo, /Shown when the page is shared on WhatsApp, Facebook or LinkedIn\. Best size 1200 × 630 px\./);
  assert.match(seo, /showSocialImage = false/, "the share image is opt-in, so blogs and events don't get it");
  assert.doesNotMatch(seo, /dangerouslySetInnerHTML/, "the Google preview is plain text");
});

test("11. Hidden FAQ questions and hidden Annual Reports stay out of Google and search", () => {
  assert.match(read("app/layout.js"), /extractFaqSchemaFromLayout\(withoutHiddenBlocks\(faqPage\.layout\)/);
  const extractor = read("lib/pdf/extractor.js");
  assert.match(extractor, /PdfSearchIndex\.deleteMany\(\{ url: \{ \$in: hiddenUrls \} \}\)/);
  assert.match(extractor, /!hiddenSet\.has\(String\(url\)\.trim\(\)\)/, "the media library scan doesn't add them back");
  assert.match(extractor, /arPage\?\.status === "published" \? withoutHiddenBlocks\(pageLayout\) : \[\]/);
  assert.match(read("lib/careers/openings.js"), /!isHiddenBlock\(block\)/);
});

test("12. The Pages list: menu order follows the header's menu, bulk actions only touch pages on screen", async () => {
  const { pickHeaderMenu, pageAddress } = await import("../lib/admin/pagesList.js");
  const menus = [
    { name: "Footer", items: [], updatedAt: "2026-11-01" },
    { name: "Primary Menu", items: [], updatedAt: "2026-01-01" },
    { name: "Main Nav 2026", items: [], updatedAt: "2026-02-01" },
  ];
  assert.strictEqual(pickHeaderMenu(menus, "Main Nav 2026").name, "Main Nav 2026", "Appearance's choice wins");
  assert.strictEqual(pickHeaderMenu(menus, "").name, "Primary Menu");
  assert.strictEqual(pickHeaderMenu(menus, "footer").name, "Primary Menu", "reserved names are ignored, like the site");
  assert.strictEqual(pickHeaderMenu([{ name: "Footer", items: [], updatedAt: "2026-11-01" }, { name: "Other", items: [], updatedAt: "2026-01-01" }]).name, "Other");
  assert.strictEqual(pageAddress("home"), "/");
  assert.strictEqual(pageAddress(""), "/");
  assert.strictEqual(pageAddress("/media/news/"), "/media/news");

  const list = read("app/admin/(authenticated)/pages/page.js");
  assert.match(list, /fetch\("\/api\/admin\/menus\?withHeader=1"\)/);
  assert.match(list, /const canPublish = useAdminPermission\("pages\.publish"\) && canEdit;/);
  assert.match(list, /const ids = new Set\(rows\.map/, "selections hidden by a filter are dropped");
  assert.match(read("app/api/admin/menus/route.js"), /headerMenuName: String\(header\?\.defaultProps\?\.menuName \|\| ""\)\.trim\(\)/);
  // The public pages API doesn't say who wrote or edited a page.
  assert.match(read("app/api/public/pages/[slug]/route.js"), /createdBy: _createdBy, updatedBy: _updatedBy, \.\.\.publicPage/);
});

test("13. Admin layout CSS reaches the page; settings modals don't break hydration", () => {
  // next.config.js enables the styled-components compiler, which rewrites any
  // JSX `css` prop. On InlineStyle that emptied the admin shell's <style>.
  assert.match(read("next.config.js"), /styledComponents: true/);
  assert.match(read("components/common/InlineStyle.js"), /export default function InlineStyle\(\{ cssText \}\)/);
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === "node_modules" || e.name.startsWith(".") ? [] : walk(full);
    return /\.(js|jsx|tsx)$/.test(e.name) ? [full] : [];
  });
  const files = ["app", "components", "lib"].flatMap((d) => walk(path.join(root, d)));
  const offenders = files.filter((f) => /<InlineStyle\s+css=/.test(fs.readFileSync(f, "utf8")));
  assert.deepStrictEqual(offenders.map((f) => path.relative(root, f)), [], "InlineStyle takes cssText, never css");
  const users = files.filter((f) => /<InlineStyle\s+cssText=/.test(fs.readFileSync(f, "utf8")));
  assert.ok(users.some((f) => f.endsWith(path.join("components", "admin", "AdminLayoutClient.js"))), "the admin shell CSS goes through InlineStyle");

  // A plain forceRender renders the hidden dialog during hydration only.
  for (const rel of ["app/admin/(authenticated)/pages/new/page.js", "app/admin/(authenticated)/faqs/page.js", "app/admin/(authenticated)/chatbot/page.js"]) {
    const src = read(rel);
    assert.match(src, /const hydrated = useHydrated\(\);/, rel);
    assert.match(src, /forceRender=\{hydrated\}/, rel);
    assert.doesNotMatch(src, /\n\s+forceRender\n/, rel);
  }

  // Next.js skips a fixed-only loader when it scrolls a new screen to the top.
  const shell = read("components/admin/AdminLayoutClient.js");
  assert.match(shell, /if \(isRecentAdminPopState\(\) \|\| window\.location\.hash\) return;\s+window\.scrollTo\(0, 0\);/);
  for (const rel of ["app/admin/(authenticated)/pages/[id]/page.js", "app/admin/(authenticated)/components/[id]/edit/page.js"]) {
    assert.match(read(rel), /if \(loading\) \{\s+return <AdminPageSkeleton/, rel);
  }
});

test("14. a draft always saves; publishing checks the sections, from the Pages list too", () => {
  const create = read("app/api/admin/pages/route.js");
  assert.match(create, /status === "published" \? await getPublishProblem\(safeLayout\) : ""/);
  const update = read("app/api/admin/pages/[id]/route.js");
  assert.match(update, /page\.status === "published" && \(Array\.isArray\(layout\) \|\| !wasPublished\)/);
  assert.ok(update.indexOf("await getPublishProblem(page.layout)") < update.indexOf("await page.save()"), "before saving");
  assert.match(read("components/admin/PageBuilder.js"), /if \(!drawerEdited\) return close\(\);/);
});

test("15. a status change never throws away edits", () => {
  for (const rel of ["app/admin/(authenticated)/blogs/[id]/page.js", "app/admin/(authenticated)/events/[id]/page.js"]) {
    const src = read(rel);
    const action = src.slice(src.indexOf("const handleWorkflowAction"), src.indexOf("const confirmUnpublish"));
    assert.ok(action.includes("if (dirty)") && action.indexOf("saveEdits(values)") < action.indexOf("/workflow`"), `${rel}: saves first`);
    assert.match(src, /options=\{statusSwitchOptions\(/, rel);
    assert.doesNotMatch(src, /onClick=\{\(\) => handleWorkflowAction\("unpublish"\)\}/, `${rel}: unpublish asks first`);
  }
});

test("16. lists filtered in the browser ask for every page of records", () => {
  for (const name of ["contacts", "volunteer-form", "blogs", "events"]) {
    assert.match(read(`app/admin/(authenticated)/${name}/page.js`), /fetchAllPages\("\/api\/admin\//, name);
  }
});

test("17. undated events ask, the footer email is checked, Indent moves one level", () => {
  for (const rel of ["app/admin/(authenticated)/events/[id]/page.js", "app/admin/(authenticated)/events/new/page.js"]) {
    assert.match(read(rel), /title: "Publish without a date\?"/, rel);
  }
  assert.match(read("app/api/admin/appearance/[module]/route.js"), /footerEmail && !isValidEmail\(incomingProps\.footerEmail\)/);
  const menus = read("app/admin/(authenticated)/menus/page.js");
  assert.match(menus, /shiftDepth\(item, 1\)/);
  assert.match(menus, /shiftDepth\(item, -1\)/);
  assert.doesNotMatch(menus, /itemAbove\.depth \+ 1/);
});

test("18. closing a pop-up or leaving the menu editor with changes asks first", () => {
  for (const rel of [
    "app/admin/(authenticated)/faqs/page.js",
    "app/admin/(authenticated)/users/page.js",
    "app/admin/(authenticated)/blog-categories/page.js",
    "app/admin/(authenticated)/team/[id]/edit/page.js",
    "app/admin/(authenticated)/testimonials/page.js",
    "app/admin/(authenticated)/chatbot/page.js",
    "components/admin/AppearanceEditor.js",
    "components/admin/Popups/PopupEditorPage.js",
    "components/admin/rbac/RolesModule.js",
    "components/admin/testimonials/TestimonialEntriesTable.js",
    "components/admin/push-notifications/PushNotificationDrawer.js",
    "components/admin/alumni/AlumniPostModals.js",
    "components/admin/alumni/AlumniMemberModals.js",
  ]) {
    const src = read(rel);
    assert.match(src, /(onCancel|onClose)=\{ask\.before\(/, rel);
    assert.match(src, /<div [^<>]*\{\.\.\.ask\.watch\}[^<>]*>/, rel);
  }
  const menus = read("app/admin/(authenticated)/menus/page.js");
  assert.match(menus, /useUnsavedChangesGuard\(dirty\)/);
  assert.match(menus, /if \(!\(await guard\.confirmLeave\(\)\)\) return;/);
});

#!/usr/bin/env node
/**
 * Form Builder and public form contract tests. Offline: reads source files
 * only, no database, no server.
 *
 *   npm run test:form-builder
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

const EDITOR = read("app/admin/(authenticated)/form-builder/[formId]/edit/page.js");
const LIST = read("app/admin/(authenticated)/form-builder/page.js");
const PARTS = read("components/admin/form-builder/FormBuilderParts.js");
const LINKS = read("lib/forms/formLinks.js");
const LIFECYCLE = read("lib/forms/lifecycle.js");
const SAVE_BAR = read("components/admin/pages/pageEditorBar.js");
const FORM_PAGE = read("app/(site)/forms/[formId]/page.js");
const EMBED = read("components/site/FormEmbed/FormEmbed.js");
const GUIDES = read("lib/documentation/adminGuidesData.js");

function body(source, startMarker) {
  const start = source.indexOf(startMarker);
  assert.ok(start >= 0, `missing ${startMarker}`);
  const next = source.indexOf("\n  const ", start + startMarker.length);
  return source.slice(start, next > 0 ? next : undefined);
}

test("1. Move up / Move down renumber order, so normalizeSchema can't undo the swap", () => {
  for (const name of ["const moveSection", "const moveQuestion"]) {
    const fn = body(EDITOR, name);
    assert.match(fn, /arrayMove\(/, `${name} uses arrayMove`);
    assert.match(fn, /order: idx/, `${name} renumbers order`);
  }
  assert.match(body(EDITOR, "const moveQuestion"), /sectionId !== questions\[index\]\.sectionId\) return prev/);
});

test("2. Publish, Unpublish, Archive and Restore keep unsaved edits (status only, no reload)", () => {
  const fn = body(EDITOR, "const runLifecycleAction");
  assert.doesNotMatch(fn, /loadForm\(/);
  assert.match(fn, /setFormMeta\(\(prev\) => \(\{[\s\S]*status:/);
  assert.match(fn, /Form restored to draft/);
});

test("3. Publish waits for a save; archived forms can be restored to draft", () => {
  assert.match(EDITOR, /statusValue === "draft"[\s\S]{0,400}disabled=\{isDirty \|\| Boolean\(actionLoading\)\}/);
  assert.match(EDITOR, /statusValue === "archived"[\s\S]{0,300}runLifecycleAction\("unpublish"\)[\s\S]{0,200}Restore to draft/);
  assert.match(LIFECYCLE, /unpublish:\s*\{\s*allowedFrom: \[FORM_STATUSES\.PUBLISHED, FORM_STATUSES\.ARCHIVED\]/);
});

test("4. Unpublish and Archive ask first and say what happens", () => {
  const fn = body(EDITOR, "const handleLifecycleDropdownAction");
  assert.match(fn, /action === "archive"[\s\S]*content:/);
  assert.match(fn, /action === "unpublish"[\s\S]*Take this form off the website\?/);
});

test("5. Leaving with unsaved changes asks, including More > Submissions", () => {
  assert.match(EDITOR, /useUnsavedChangesGuard\(isDirty\)/);
  assert.match(EDITOR, /await guard\.confirmLeave\(\)\)[\s\S]{0,80}guard\.leave\(`\/admin\/form-builder\/\$\{encodeURIComponent\(formMeta\.formId\)\}\/submissions`\)/);
});

test("6. Ctrl/Cmd+S reuses the page editor shortcut; the Settings drawer doesn't block it", () => {
  assert.match(EDITOR, /usePageSaveShortcut\(saveChanges, \{ disabled: !isDirty \|\| saving, drawerBlocks: false \}\)/);
  assert.match(SAVE_BAR, /drawerBlocks = true/);
  assert.match(SAVE_BAR, /drawerBlocksRef\.current && blockEditorOpen\(\)/);
  assert.doesNotMatch(EDITOR, /addEventListener\("keydown"/);
});

test("7. Settings panel button says Done and doesn't pretend to save", () => {
  assert.match(EDITOR, /onClick=\{\(\) => setEditDrawerOpen\(false\)\}>\s*Done/);
  assert.doesNotMatch(EDITOR, /Settings updated\. Click Save/);
});

test("8. Add question picks the type first and opens the new question in its own section", () => {
  assert.match(PARTS, /export const ADD_QUESTION_MENU_ITEMS = QUESTION_TYPES\.map/);
  const fn = body(EDITOR, "const addQuestion");
  assert.match(fn, /\(sectionId, type = "short_text"\)/);
  assert.match(fn, /lastInSection/);
  assert.match(fn, /setOpenQuestionKey\(fieldKey\)/);
});

test("9. One question open at a time; field name, section and answer keys under Advanced", () => {
  assert.match(PARTS, /aria-expanded=\{open\}/);
  assert.match(PARTS, /\{open \? \(\s*<div className=\{styles\.questionBody\}/);
  const advanced = PARTS.slice(PARTS.indexOf("{advancedOpen ? ("));
  assert.match(advanced, /Field name/);
  assert.match(advanced, /sections\.length > 1/);
  assert.match(advanced, /Answer keys/);
});

test("10. Headings don't take a question number", () => {
  assert.match(EDITOR, /\.filter\(\(question\) => question\.type !== "divider"\)\s*\.forEach\(\(question, idx\) => questionNumbers\.set/);
  assert.match(PARTS, /\{number \? <>/);
});

test("11. Link and shortcode helpers and the status pill live in one place", () => {
  assert.match(LINKS, /export function getPublicFormUrl/);
  assert.match(LINKS, /export function getShortcodeSnippet/);
  for (const [name, source] of [["list", LIST], ["editor", EDITOR]]) {
    assert.doesNotMatch(source, /function getPublicFormUrl|function getShortcodeSnippet/, `${name} has its own copy`);
    assert.match(source, /from "@\/lib\/forms\/formLinks"/);
  }
  assert.match(LIST, /<FormStatusPill status=\{status\} \/>/);
  assert.doesNotMatch(LIST, /STATUS_COLORS/);
});

test("12. Public form page: below the header, name as the only h1, one lookup per request", () => {
  assert.match(FORM_PAGE, /var\(--appearance-header-offset/);
  assert.match(FORM_PAGE, /formEmbedHeadingTag: "h1"/);
  assert.match(FORM_PAGE, /const loadPublishedForm = cache\(/);
  assert.match(EMBED, /const HeadingTag = props\.formEmbedHeadingTag === "h1" \? "h1" : "h2"/);
});

test("13. FormEmbed: starting values via initialValues, placeholder while loading, captcha with the fields", () => {
  assert.match(EMBED, /initialValues=\{initialFormValues\}/);
  assert.doesNotMatch(EMBED, /form\.setFieldsValue\(initialValues\)/);
  assert.match(EMBED, /if \(runtimeLoading\) \{[\s\S]{0,200}<Skeleton/);
  const submitBlock = EMBED.slice(EMBED.indexOf('className="form-submit-actions"'));
  assert.doesNotMatch(submitBlock.slice(0, 600), /renderCaptchaControl\(\)/);
  assert.match(EMBED, /htmlFor=\{captchaInputId\}/);
});

test("14. Site forms tie labels to inputs and hide bot traps", () => {
  for (const rel of [
    "components/site/Volunteer/Volunteer.js",
    "components/site/VolunteersFeedback/VolunteersFeedback.js",
    "components/site/EventRegistrationForm/EventRegistrationForm.js",
  ]) {
    const src = read(rel);
    assert.match(src, /useId\(\)/, rel);
    assert.match(src, /htmlFor=\{`\$\{fieldId\}-/, rel);
  }
  assert.match(read("components/site/Volunteer/Volunteer.js"), /role="group"\s*aria-labelledby=\{`\$\{fieldId\}-interest`\}/);
  for (const rel of ["components/site/CareersUpload/CareersUpload.js", "components/site/InternshipUpload/InternshipUpload.js"]) {
    assert.match(read(rel), /<Honeypot tabIndex=\{-1\} autoComplete="off" aria-hidden="true" \/>/, rel);
  }
});

test("15. The in-app guide matches the editor", () => {
  const guide = GUIDES.slice(GUIDES.indexOf('id: "form-builder"'), GUIDES.indexOf('id: "popups"'));
  for (const phrase of ["Add question", "Restore to draft", "**Done**", "Reordering, copying and deleting questions", "**Advanced**"]) {
    assert.ok(guide.includes(phrase), `guide mentions ${phrase}`);
  }
  for (const stale of ["Status Action", "**Update** to close", "Add Question**"]) {
    assert.ok(!guide.includes(stale), `guide still says ${stale}`);
  }
});

test("16. a form still called Untitled, or with an unnamed question, can't go live", () => {
  assert.match(read("app/api/admin/forms/[formId]/publish/route.js"), /const problem = getFormPublishProblem\(form\);\s+if \(problem\) return/);
  assert.match(LIFECYCLE, /"untitled form"/);
  assert.match(LIFECYCLE, /"untitled question"/);
});

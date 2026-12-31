/**
 * Contract tests for what the public APIs leave out: staff emails, who edited
 * or approved something, review notes and unapproved edits. Offline: reads
 * source files, the Mongoose schema and pure helpers only.
 *
 * Run with: npm run test:public-fields
 */

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { test } = require("node:test");

const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const loadEsm = (file) => import(path.join(__dirname, "..", file));

test("1. Blog fields: only the ones the site needs, nothing about staff or reviews", async () => {
  const { PUBLIC_BLOG_FIELDS, PUBLIC_BLOG_SELECT } = await loadEsm("lib/blogs/publicBlogFields.js");
  const isPublic = new Set(PUBLIC_BLOG_FIELDS);
  for (const field of ["_id", "slug", "title", "excerpt", "content", "featuredImage", "featuredImageMobile", "author", "category", "tags", "meta", "publishedAt"]) {
    assert.ok(isPublic.has(field), `${field} is sent`);
  }
  assert.strictEqual(PUBLIC_BLOG_SELECT, PUBLIC_BLOG_FIELDS.join(" "));

  // Every other field on the model is private. A new one fails here until
  // someone decides which side it belongs on.
  const Blog = require("../models/Blog");
  const topLevel = [...new Set(Object.keys(Blog.schema.paths).map((name) => name.split(".")[0]))];
  assert.deepStrictEqual(
    topLevel.filter((field) => !isPublic.has(field)).sort(),
    [
      "__v",
      "createdBy",
      "creatorId",
      "pendingRevision",
      "publishedBy",
      "rejectionReason",
      "reviewComments",
      "reviewedAt",
      "reviewedBy",
      "submittedAt",
      "updatedBy",
      "workflowHistory",
    ],
  );
});

test("2. Both public blog routes read only those fields", () => {
  assert.match(read("app/api/public/blogs/route.js"), /queryPublicBlogs\(searchParams\)/);
  const list = read("lib/blogs/publicBlogs.js");
  assert.match(list, /findQuery\.select\(select \|\| PUBLIC_BLOG_SELECT\)/);
  const detail = read("app/api/public/blogs/[slug]/route.js");
  assert.match(detail, /Blog\.findOne\(\{ slug, status: "published" \}\)\s*\.select\(PUBLIC_BLOG_SELECT\)/);
});

test("3. Social wall: no staff email in the settings, no moderation details on posts", () => {
  const service = read("lib/socialWallModule/publicService.js");
  assert.match(service, /const \{ updatedBy: _updatedBy, \.\.\.settings \} = await getSocialWallSettings\(\);/);
  assert.strictEqual((service.match(/getSocialWallSettings\(\)/g) || []).length, 1, "only read through getPublicSettings");
  assert.strictEqual((service.match(/^\s+getPublicSettings\(\),$/gm) || []).length, 2, "platforms and feed");

  const posts = read("lib/socialWallModule/postsService.js");
  const publicItem = posts.slice(posts.indexOf("function toPublicItem"), posts.indexOf("export async function upsertSocialWallPosts"));
  for (const field of ["moderationNote", "moderatedBy", "moderatedAt", "moderationHistory"]) {
    assert.ok(publicItem.includes(`${field}: _${field}`), `${field} is dropped`);
  }
  const feed = posts.slice(posts.indexOf("export async function listSocialWallPublicFeed"));
  assert.match(feed, /items: sliced\.map\(toPublicItem\)/);
  assert.doesNotMatch(feed, /toResponseItem/);
});

test("4. Pages, teams, testimonials and events leave out who created or edited them", () => {
  const dropped = /createdBy: _createdBy, updatedBy: _updatedBy, \.\.\./;
  assert.match(read("app/api/public/pages/[slug]/route.js"), dropped);
  assert.match(read("lib/testimonials/publicTestimonials.js"), dropped);
  const team = read("lib/teams/publicTeams.js");
  assert.match(team, dropped);
  assert.doesNotMatch(team, /\.\.\.doc,/);
  assert.match(read("app/api/public/teams/[shortcode]/route.js"), /await loadPublicTeam\(shortcodeParam\)/);
  const events = read("lib/events/publicEventsQuery.js");
  for (const field of ["pendingRevision", "workflowHistory", "createdBy", "updatedBy", "publishedBy", "reviewedBy"]) {
    assert.ok(events.includes(`"${field}"`), `events leave out ${field}`);
  }
});

test("5. A blog post handed to the page carries only the public fields", async () => {
  const { toPublicBlog, PUBLIC_BLOG_FIELDS } = await loadEsm("lib/blogs/publicBlogFields.js");
  const post = {
    _id: { toJSON: () => "abc" },
    slug: "a-post",
    title: "A post",
    content: "<p>Text</p>",
    publishedAt: new Date("2026-12-01T00:00:00Z"),
    category: { name: "News" },
    createdBy: "staff@example.com",
    updatedBy: "staff@example.com",
    reviewComments: "Needs work",
    workflowHistory: [{ by: "staff@example.com" }],
    pendingRevision: { title: "Not approved yet" },
  };
  const sent = toPublicBlog(post);
  assert.deepStrictEqual(sent, {
    _id: "abc",
    slug: "a-post",
    title: "A post",
    content: "<p>Text</p>",
    category: { name: "News" },
    publishedAt: "2026-12-01T00:00:00.000Z",
  });
  assert.ok(Object.keys(sent).every((field) => PUBLIC_BLOG_FIELDS.includes(field)));

  // The page loads the whole record for its title and share data, so it must
  // never hand that record over as it is.
  const page = read("app/(site)/blog/[slug]/page.js");
  assert.match(page, /initialPost: toPublicBlog\(post\)/);
  assert.doesNotMatch(page, /initialPost: post\b/);
});

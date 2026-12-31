/**
 * The only blog fields the public blog API sends. It's a list of what's
 * allowed, so a new admin field stays private until it's added here. Left out
 * on purpose: staff emails (createdBy, updatedBy, publishedBy, reviewedBy),
 * review notes, workflowHistory and pendingRevision, which holds an author's
 * edits before anyone has approved them.
 *
 * featuredImageDesktop isn't in the schema, but older posts can carry it and
 * getBlogImageSources() reads it first.
 */
export const PUBLIC_BLOG_FIELDS = [
  "_id",
  "slug",
  "title",
  "excerpt",
  "content",
  "featuredImage",
  "featuredImageMobile",
  "featuredImageDesktop",
  "author",
  "category",
  "tags",
  "meta",
  "locale",
  "status",
  "publishedAt",
  "createdAt",
  "updatedAt",
];

export const PUBLIC_BLOG_SELECT = PUBLIC_BLOG_FIELDS.join(" ");

/**
 * A loaded post as the public API would send it: only the fields above, as
 * plain JSON. For handing a post to a client component, since everything in
 * its props can be read in the page source.
 */
export function toPublicBlog(post) {
  return JSON.parse(JSON.stringify(Object.fromEntries(
    PUBLIC_BLOG_FIELDS.filter((field) => post?.[field] !== undefined).map((field) => [field, post[field]]),
  )));
}

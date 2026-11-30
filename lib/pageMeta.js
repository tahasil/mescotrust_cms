// Checks for the page SEO fields saved by POST /api/admin/pages and
// PUT /api/admin/pages/[id].
//
// The social share image (`meta.metaImage`) ends up in og:image and
// twitter:image (lib/seo.js). urlScrub doesn't look at it because the key
// doesn't contain url/link/src, so it is checked here: a full http(s) link or
// a path on this site, nothing else.
//
// Pure, no imports, CommonJS so the offline tests can require it.

const META_IMAGE_MAX = 1000;
const META_IMAGE_ERROR =
  "Social share image must be an image from the media library or a link starting with https://.";

/**
 * Returns `{ value }` with the cleaned image address ("" when empty), or
 * `{ error }` when it can't be used.
 */
function validateMetaImage(input) {
  if (input === undefined || input === null) return { value: "" };
  if (typeof input !== "string") return { error: META_IMAGE_ERROR };
  const value = input.trim();
  if (!value) return { value: "" };
  if (value.length > META_IMAGE_MAX) {
    return { error: `Social share image link is too long (${value.length} characters, ${META_IMAGE_MAX} at most).` };
  }
  // Spaces, quotes, angle brackets, backslashes and control characters never
  // belong in an image address. A backslash after "/" also reads as "//" in
  // browsers, which would point at another site.
  if (/[\s"'<>\\\u0000-\u001f\u007f]/.test(value)) return { error: META_IMAGE_ERROR };

  if (value.startsWith("/")) {
    if (value.startsWith("//")) return { error: META_IMAGE_ERROR };
    return { value };
  }

  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    return { error: META_IMAGE_ERROR };
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return { error: META_IMAGE_ERROR };
  if (!parsed.hostname) return { error: META_IMAGE_ERROR };
  return { value };
}

const PAGE_STATUSES = ["draft", "published"];

/**
 * Does saving `nextStatus` over `currentStatus` publish or unpublish the page?
 * Both need the `pages.publish` permission. `nextStatus` undefined means the
 * request doesn't touch the status.
 */
function changesPublishedState(currentStatus, nextStatus) {
  if (nextStatus === undefined) return false;
  const before = currentStatus === "published";
  const after = nextStatus === "published";
  return before !== after;
}

module.exports = {
  META_IMAGE_MAX,
  META_IMAGE_ERROR,
  PAGE_STATUSES,
  validateMetaImage,
  changesPublishedState,
};

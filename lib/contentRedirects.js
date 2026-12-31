/**
 * Old addresses of blog posts and events. Pages have had this for a while (lib/menuPageSync.js); a post
 * whose address was changed simply stopped opening, for everyone who had the link and for Google.
 */
import { recordRedirects, resolveRedirect } from "@/lib/menuPageSync";

/** Call after saving. `folder` is "blog" or "events". Only an address that was public is worth keeping. */
export async function keepOldAddress(folder, oldSlug, doc) {
  if (!oldSlug || !doc?.publishedAt || oldSlug === doc.slug) return;
  await recordRedirects([{ from: `${folder}/${oldSlug}`, to: `${folder}/${doc.slug}` }], "page_rename");
}

/** Where a post or event that isn't found has gone ("/blog/new-address"), or "". */
export async function movedAddress(folder, slug) {
  const target = await resolveRedirect(`${folder}/${slug}`).catch(() => null);
  return target ? `/${target}` : "";
}

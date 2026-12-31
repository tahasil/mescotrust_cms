/** The pages and screens every check goes through, so the list and the checks can't disagree. */
const fs = require("fs");
const path = require("path");

// Pages a sitemap leaves out.
const EXTRA_PAGES = ["/", "/donate-now", "/my-donations", "/alumni/account", "/search?q=scholarship"];

/** EXTRA_PAGES and every page in the sitemap, but only two of each long list (posts, events). */
async function publicPages(base) {
  const xml = await (await fetch(`${base}/sitemap.xml`)).text();
  const paths = [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => new URL(m[1]).pathname);
  if (!paths.length) throw new Error(`No pages in ${base}/sitemap.xml`);
  const perList = {};
  const listed = paths.filter((p) => {
    const list = /^\/(blog|events|alumni\/posts)\/./.exec(p)?.[1];
    if (!list) return true;
    perList[list] = (perList[list] || 0) + 1;
    return perList[list] <= 2;
  });
  return [...new Set([...EXTRA_PAGES, ...listed])];
}

// These only send you on to another screen, or say you may not open one.
const NOT_SCREENS = ["/admin/forbidden", "/admin/theme", "/admin/components/new"];

/** Admin screens straight from the code, so a new one is on the list without anyone adding it. */
function adminScreens() {
  const root = path.join(__dirname, "../../../app/admin/(authenticated)");
  return fs
    .readdirSync(root, { recursive: true })
    .filter((file) => path.basename(file) === "page.js")
    .map((file) => `/admin/${path.dirname(file)}`.replace(/\/\.$/, ""))
    .filter((screen) => !NOT_SCREENS.includes(screen))
    .sort();
}

const pathOf = (address) => address.split(/[?#]/)[0].replace(/(.)\/$/, "$1");

/** The entry an address belongs to: /admin/blogs/65f... is /admin/blogs/[id], /admin/blogs/new is itself. */
function matching(entries, address) {
  const wanted = pathOf(address);
  if (entries.includes(wanted)) return wanted;
  const parts = wanted.split("/");
  return entries.find((entry) => {
    const own = entry.split("/");
    return own.length === parts.length && own.every((part, i) => part === parts[i] || (/^\[.+\]$/.test(part) && parts[i]));
  });
}

module.exports = { EXTRA_PAGES, adminScreens, matching, pathOf, publicPages };

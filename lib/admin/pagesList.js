// Helpers for the admin Pages list (app/admin/(authenticated)/pages/page.js).
// Pure functions (the only import, lib/pagePreviewUrl.mjs, is pure too), so
// they are safe in client components and easy to check from a script.

import { getPublicPagePath } from "../pagePreviewUrl.mjs";

/** Section key for pages that sit at the top level, like /donate-now. */
export const ROOT_SECTION = "__root";

/** Top-level folder of a slug ("about-us/our-team" -> "about-us"), or ROOT_SECTION. */
export function pageSection(slug) {
  const clean = String(slug || "").replace(/^\/+|\/+$/g, "");
  const at = clean.indexOf("/");
  return at > 0 ? clean.slice(0, at) : ROOT_SECTION;
}

/** "get-involved" -> "Get involved". */
export function sectionLabel(section) {
  if (!section || section === ROOT_SECTION) return "Root level";
  const words = String(section).replace(/[-_]+/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "Root level";
}

/** Address shown under the title: the home page (or no slug) is "/", everything else "/slug". */
export function pageAddress(slug) {
  return getPublicPagePath(slug) || "/";
}

const RESERVED_MENU_NAMES = new Set(["header", "footer"]);
const isReserved = (name) => RESERVED_MENU_NAMES.has(String(name || "").trim().toLowerCase());
const newestFirst = (a, b) => (Date.parse(b.updatedAt || "") || 0) - (Date.parse(a.updatedAt || "") || 0);

/**
 * The menu the site header shows, picked the same way as lib/layoutData.js:
 * the menu named in Appearance > Header, else "Primary Menu", else "Header
 * Menu", else the most recently edited menu that isn't a reserved name, else
 * the most recently edited menu.
 */
export function pickHeaderMenu(menus, requestedName = "") {
  const list = Array.isArray(menus) ? menus.filter((menu) => menu && Array.isArray(menu.items)) : [];
  if (list.length === 0) return null;
  const requested = String(requestedName || "").trim();
  const wanted = requested && !isReserved(requested) ? requested : "Primary Menu";
  const byName = (name) => list.find((menu) => menu.name === name);
  return (
    byName(wanted) ||
    byName("Header Menu") ||
    [...list].filter((menu) => !isReserved(menu.name)).sort(newestFirst)[0] ||
    [...list].sort(newestFirst)[0]
  );
}

function slugFromMenuItem(item) {
  if (!item || typeof item !== "object") return "";
  if (item.type === "page" && item.pageSlug) {
    return String(item.pageSlug).replace(/^\/+|\/+$/g, "").toLowerCase();
  }
  const url = typeof item.url === "string" ? item.url.trim() : "";
  if (!url.startsWith("/") || url.startsWith("//")) return "";
  const path = url.split(/[?#]/)[0].replace(/^\/+|\/+$/g, "").toLowerCase();
  return path || "home";
}

/**
 * Walks the header menu top to bottom (parents before their children, in the
 * order the header shows them) and returns Map<slug, position>. The home page
 * always comes first, since the header logo links to it rather than a menu item.
 */
export function buildMenuOrder(menus, headerMenuName = "") {
  const order = new Map([["home", 0]]);
  const menu = pickHeaderMenu(menus, headerMenuName);
  if (!menu) return order;
  const walk = (items) => {
    (Array.isArray(items) ? items : []).forEach((item) => {
      const slug = slugFromMenuItem(item);
      if (slug && !order.has(slug)) order.set(slug, order.size);
      walk(item?.children);
    });
  };
  walk(menu.items);
  return order;
}

const byTitle = (a, b) =>
  String(a.title || "").localeCompare(String(b.title || ""), undefined, { sensitivity: "base", numeric: true });

const byEdited = (a, b) => {
  const at = Date.parse(a.updatedAt || "") || 0;
  const bt = Date.parse(b.updatedAt || "") || 0;
  return bt - at;
};

/**
 * Filters and sorts the pages for the list.
 * sort: "menu" (needs menuOrder; pages not in the menu go last, A-Z),
 * "az", "za" or "edited" (newest first).
 */
export function filterAndSortPages(pages, { tab = "all", search = "", section = "all", sort = "edited", menuOrder = null } = {}) {
  const needle = String(search || "").trim().toLowerCase();
  const rows = (Array.isArray(pages) ? pages : []).filter((page) => {
    if (tab !== "all" && page.status !== tab) return false;
    if (section !== "all" && pageSection(page.slug) !== section) return false;
    if (!needle) return true;
    const haystack = `${page.title || ""} ${pageAddress(page.slug)} ${page.slug || ""}`.toLowerCase();
    return haystack.includes(needle);
  });

  if (sort === "az") return rows.sort(byTitle);
  if (sort === "za") return rows.sort((a, b) => byTitle(b, a));
  if (sort === "menu" && menuOrder instanceof Map) {
    const position = (page) => {
      const at = menuOrder.get(String(page.slug || "").toLowerCase());
      return at === undefined ? Number.POSITIVE_INFINITY : at;
    };
    return rows.sort((a, b) => {
      const pa = position(a);
      const pb = position(b);
      if (pa !== pb) return pa < pb ? -1 : 1;
      return byTitle(a, b);
    });
  }
  return rows.sort(byEdited);
}

/** Sections present in the list, A-Z, with "Root level" last. */
export function listSections(pages) {
  const set = new Set((Array.isArray(pages) ? pages : []).map((page) => pageSection(page.slug)));
  const sections = [...set].filter((key) => key !== ROOT_SECTION).sort();
  if (set.has(ROOT_SECTION)) sections.push(ROOT_SECTION);
  return sections;
}

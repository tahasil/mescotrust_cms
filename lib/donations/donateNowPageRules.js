import { connectDB } from "@/lib/db";
import Page from "@/models/Page";
import {
  isSchemeNonZakatOnly,
  normalizeDonateNowConfig,
  PURPOSE_ID_ALIASES,
} from "@/lib/donateNowConfig";

// The payment route charges built-in prices, but which schemes are Non-Zakat
// only is the admin's call ("Non-Zakat only" switch on each scheme in the
// Donate Now section). So the route reads that switch from the published
// Donate Now section the donor paid from, the same one the page rendered.

function slugFromPagePath(pagePath) {
  const path = String(pagePath || "").split(/[?#]/)[0];
  const slug = path.replace(/^\/+|\/+$/g, "").toLowerCase();
  return slug || "home";
}

function findDonateNowBlock(page) {
  const layout = Array.isArray(page?.layout) ? page.layout : [];
  return layout.find((block) => block?.baseComponent === "DonateNow" && !block?.hidden) || null;
}

/**
 * Map of scheme id -> Non-Zakat only, from the Donate Now section on the page
 * at pagePath, or on the first published page with one when pagePath has none.
 * Null when no published Donate Now section is found.
 */
export async function loadNonZakatRulesForPage(pagePath) {
  await connectDB();
  const select = { layout: 1 };
  let page = await Page.findOne({ slug: slugFromPagePath(pagePath), status: "published" })
    .select(select)
    .lean();
  let block = findDonateNowBlock(page);
  if (!block) {
    page = await Page.findOne({ status: "published", "layout.baseComponent": "DonateNow" })
      .select(select)
      .lean();
    block = findDonateNowBlock(page);
  }
  if (!block) return null;

  const { purposes } = normalizeDonateNowConfig(block.props || {});
  return new Map(purposes.map((purpose) => [purpose.id, isSchemeNonZakatOnly(purpose)]));
}

/**
 * Whether the page's section marks this scheme Non-Zakat only. A scheme the
 * section doesn't list falls back to the built-in rule.
 */
export function isNonZakatOnlyOnPage(rules, scheme) {
  if (!scheme) return false;
  const id = PURPOSE_ID_ALIASES[scheme.id] || scheme.id;
  if (rules && rules.has(id)) return rules.get(id);
  return isSchemeNonZakatOnly(scheme);
}

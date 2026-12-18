// Which donation type (Zakat, Non-Zakat, Interest Money, Other) each part of a
// donation belongs to. One payment can hold schemes under more than one type,
// so every scheme line carries its own `category`; the donation's
// `donationCategory` is then "Zakat + Non-Zakat". Older donations have one
// type for the whole donation and no category on the lines.
//
// No imports on purpose: the admin screens, the receipt PDF, exports, the
// donation history and node scripts all use this.

export const DONATION_CATEGORY_ORDER = ["Zakat", "Non-Zakat", "Interest Money", "Other"];

const SEPARATOR = " + ";

function text(value) {
  return String(value ?? "").trim();
}

/** Types in the fixed order, each once, joined: "Zakat + Non-Zakat". */
export function joinCategories(categories = []) {
  const wanted = new Set(categories.map(text).filter(Boolean));
  const known = DONATION_CATEGORY_ORDER.filter((value) => wanted.has(value));
  const unknown = [...wanted].filter((value) => !DONATION_CATEGORY_ORDER.includes(value));
  return [...known, ...unknown].join(SEPARATOR);
}

/** The donation's type as shown to people, from older donations' flags too. */
export function donationCategoryLabel(donation) {
  const stored = text(donation?.donationCategory);
  if (stored) return stored;
  if (text(donation?.zakat).toLowerCase() === "yes") return "Zakat";
  if (text(donation?.interestMoney).toLowerCase() === "yes") return "Interest Money";
  return "Non-Zakat";
}

/** The type of one scheme line: its own, else the donation's single type. */
export function lineCategory(line, donation) {
  const own = text(line?.category);
  if (own) return own;
  const whole = donationCategoryLabel(donation);
  return whole.includes(SEPARATOR) ? "" : whole;
}

/** Whether the donation's schemes are split across more than one type. */
export function hasMixedCategories(donation) {
  return donationCategoryLabel(donation).includes(SEPARATOR);
}

/**
 * The donation's schemes grouped by type, in the fixed type order:
 * [{ category, total, schemes: [{ ...line, category, subtotal }] }].
 * Empty when the donation has no scheme lines (very old donations).
 */
export function categoryBreakdown(donation) {
  const lines = Array.isArray(donation?.schemes) ? donation.schemes : [];
  const groups = new Map();
  lines
    .filter((line) => line && (line.schemeName || line.schemeId || line.name))
    .forEach((line) => {
      const category = lineCategory(line, donation) || "Not recorded";
      const quantity = Number(line.quantity) || 1;
      const subtotal = Number(line.subtotal) || (Number(line.amount) || 0) * quantity;
      if (!groups.has(category)) groups.set(category, { category, total: 0, schemes: [] });
      const group = groups.get(category);
      group.total += subtotal;
      group.schemes.push({ ...line, category, quantity, subtotal });
    });
  const rank = (category) => {
    const index = DONATION_CATEGORY_ORDER.indexOf(category);
    return index === -1 ? DONATION_CATEGORY_ORDER.length : index;
  };
  return [...groups.values()].sort((a, b) => rank(a.category) - rank(b.category));
}

/** "Zakat ₹10,000; Non-Zakat ₹60,000", or "" for a single-type donation. */
export function categoryTotalsText(donation) {
  const groups = categoryBreakdown(donation);
  if (groups.length < 2) return "";
  return groups
    .map((group) => `${group.category} Rs. ${group.total.toLocaleString("en-IN")}`)
    .join("; ");
}

import {
  canChangeQuantity,
  isSchemeShownForType,
  MAX_SCHEME_QUANTITY,
  PURPOSE_ID_ALIASES,
} from "../donateNowConfig.js";

// The cart is a map of line key -> quantity. A line is one scheme under one
// donation type ("Zakat|ration-kit"), so the same scheme can be given under
// Zakat and under Non-Zakat in one payment. With the type buttons off the type
// part is empty and the Donation Category field decides at payment.
const CART_KEY_SEPARATOR = "|";

export function cartKey(category, schemeId) {
  return `${category || ""}${CART_KEY_SEPARATOR}${schemeId}`;
}

export function parseCartKey(key) {
  const text = String(key || "");
  const at = text.indexOf(CART_KEY_SEPARATOR);
  return at === -1
    ? { category: "", schemeId: text }
    : { category: text.slice(0, at), schemeId: text.slice(at + 1) };
}

/** The previous donation's single type, or "" for a mixed or unknown one. */
function previousWholeCategory(lastDonation) {
  const stored = String(lastDonation?.donationCategory || "").trim();
  if (stored.includes("+")) return "";
  if (stored) return stored;
  if (lastDonation?.zakat === "Yes") return "Zakat";
  if (lastDonation?.interestMoney === "Yes") return "Interest Money";
  return "Non-Zakat";
}

/**
 * A returning donor's previous schemes as cart lines. Each keeps its previous
 * type when this page offers that type and shows the scheme under it;
 * otherwise it goes under Non-Zakat (which shows every scheme), then Other.
 * A line is never moved to Zakat. Returns { cart, leftOut }.
 */
export function restorePreviousSchemes(lastDonation, selectablePurposes = [], typeRules = {}) {
  const empty = { cart: {}, leftOut: [] };
  if (!lastDonation || typeof lastDonation !== "object") return empty;
  const { typeSelectorOn = false, options = [] } = typeRules;

  // schemeId -> { qty, category } per previous line.
  const restored = {};
  const addLine = (purposeId, qty, category) => {
    const key = `${category}${CART_KEY_SEPARATOR}${purposeId}`;
    const current = restored[key];
    restored[key] = {
      id: purposeId,
      category,
      qty: (current?.qty || 0) + qty,
    };
  };
  const wholeCategory = previousWholeCategory(lastDonation);

  if (Array.isArray(lastDonation.schemes) && lastDonation.schemes.length > 0) {
    lastDonation.schemes.forEach((item) => {
      const rawId = String(item.schemeId || item.id || "").trim();
      const rawName = String(item.schemeName || item.name || "").trim().toLowerCase();
      const qty = Math.max(1, Number(item.quantity) || 1);

      const matched = selectablePurposes.find(
        (p) =>
          p.id === rawId ||
          PURPOSE_ID_ALIASES[rawId] === p.id ||
          p.name.toLowerCase() === rawName ||
          (p.cardTitle && p.cardTitle.toLowerCase() === rawName),
      );
      if (matched) {
        addLine(matched.id, qty, String(item.category || "").trim() || wholeCategory);
      }
    });
  }

  if (Object.keys(restored).length === 0 && lastDonation.purpose) {
    const rawPurpose = String(lastDonation.purpose).trim();
    const defaultQty = Math.max(1, Number(lastDonation.studentsCount) || 1);

    if (rawPurpose.includes(",")) {
      const parts = rawPurpose.split(",");
      parts.forEach((part) => {
        const trimmed = part.trim();
        const matchWithQty = trimmed.match(/^(.*?)\s*\((?:Qty:\s*)?(\d+)\)$/i);
        const namePart = matchWithQty ? matchWithQty[1].trim() : trimmed;
        const partQty = matchWithQty ? Number(matchWithQty[2]) || 1 : 1;
        const matched = selectablePurposes.find(
          (p) =>
            p.name.toLowerCase() === namePart.toLowerCase() ||
            (p.cardTitle && p.cardTitle.toLowerCase() === namePart.toLowerCase()) ||
            p.id === namePart.toLowerCase() ||
            PURPOSE_ID_ALIASES[namePart] === p.id,
        );
        if (matched) {
          addLine(matched.id, partQty, wholeCategory);
        }
      });
    }

    if (Object.keys(restored).length === 0) {
      const matched = selectablePurposes.find(
        (p) =>
          p.name.toLowerCase() === rawPurpose.toLowerCase() ||
          (p.cardTitle && p.cardTitle.toLowerCase() === rawPurpose.toLowerCase()) ||
          p.id === rawPurpose.toLowerCase() ||
          PURPOSE_ID_ALIASES[rawPurpose] === p.id,
      );
      if (matched) {
        addLine(matched.id, defaultQty, wholeCategory);
      }
    }
  }

  // Quantities go back within today's limits: 1 for a scheme whose quantity
  // can't change, otherwise at most MAX_SCHEME_QUANTITY.
  const cart = {};
  const leftOut = [];
  Object.values(restored).forEach((line) => {
    const purpose = selectablePurposes.find((p) => p.id === line.id);
    if (!purpose) return;
    const qty = canChangeQuantity(purpose)
      ? Math.min(MAX_SCHEME_QUANTITY, Math.max(1, line.qty))
      : 1;
    let category = "";
    if (typeSelectorOn) {
      category = [line.category, "Non-Zakat", "Other"].find(
        (type) => type && options.includes(type) && isSchemeShownForType(purpose, type),
      );
      if (!category) {
        leftOut.push(purpose.name);
        return;
      }
    }
    const key = cartKey(category, purpose.id);
    cart[key] = Math.min(
      canChangeQuantity(purpose) ? MAX_SCHEME_QUANTITY : 1,
      (cart[key] || 0) + qty,
    );
  });
  return { cart, leftOut };
}

/** Whether two carts hold the same lines with the same quantities. */
export function sameCart(a = {}, b = {}) {
  const left = Object.entries(a || {}).filter(([, qty]) => Number(qty) > 0);
  const right = Object.entries(b || {}).filter(([, qty]) => Number(qty) > 0);
  if (left.length !== right.length) return false;
  return left.every(([key, qty]) => Number(b[key]) === Number(qty));
}

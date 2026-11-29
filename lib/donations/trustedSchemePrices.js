import {
  DONATE_NOW_OTHER_PURPOSE_ID,
  PURPOSE_ID_ALIASES,
  getDefaultDonateNowPurposes,
} from "@/lib/donateNowConfig";

// UAT OWN-02 stopgap: app/api/payment/initiate charges the built-in scheme
// prices (getDefaultDonateNowPurposes), whatever the Donate Now section says.
// So the page must show those same prices, and a scheme the payment route
// doesn't know can't be offered, or the donor sees one amount and is charged
// another (or is rejected at payment). Admin-managed prices come with the new
// Donate Now design; until then prices are fixed here.

let trustedCache = null;
function getTrustedPurposes() {
  if (!trustedCache) trustedCache = getDefaultDonateNowPurposes();
  return trustedCache;
}

/**
 * The built-in scheme the payment route would match for this purpose, using
 * the same rules: id, id alias, name or card title.
 */
export function findTrustedScheme(purpose) {
  if (!purpose) return null;
  const rawId = String(purpose.id || purpose.schemeId || "").trim();
  const rawName = String(purpose.name || purpose.schemeName || "").trim().toLowerCase();
  const rawTitle = String(purpose.cardTitle || "").trim().toLowerCase();
  return (
    getTrustedPurposes().find(
      (trusted) =>
        trusted.id === rawId ||
        PURPOSE_ID_ALIASES[rawId] === trusted.id ||
        (rawName && trusted.name.toLowerCase() === rawName) ||
        (rawTitle && trusted.cardTitle && trusted.cardTitle.toLowerCase() === rawTitle),
    ) || null
  );
}

/**
 * Purposes with the charged price written back over whatever was saved:
 * amount, amount mode, calculation and the price line on the card. Text the
 * admin wrote (title, description, order, on/off) is kept. Schemes the
 * payment route would reject are dropped; "Other Donation" stays.
 */
export function applyTrustedSchemePrices(purposes = []) {
  const list = Array.isArray(purposes) ? purposes : [];
  const out = [];
  for (const purpose of list) {
    if (!purpose) continue;
    if (purpose.id === DONATE_NOW_OTHER_PURPOSE_ID) {
      out.push(purpose);
      continue;
    }
    const trusted = findTrustedScheme(purpose);
    if (!trusted) continue;
    out.push({
      ...purpose,
      defaultAmount: trusted.defaultAmount,
      fixedAmount: trusted.fixedAmount,
      amount: trusted.amount,
      amountMode: trusted.amountMode,
      calculationMode: trusted.calculationMode,
      cardAmountText: trusted.cardAmountText,
    });
  }
  return out;
}

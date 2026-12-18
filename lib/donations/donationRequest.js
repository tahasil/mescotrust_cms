import {
  DONATE_NOW_OTHER_PURPOSE_ID,
  getDefaultDonateNowPurposes,
  isSchemeAllowedForCategory,
  isSchemeNonZakatOnly,
  MAX_ONLINE_DONATION_AMOUNT,
  MAX_SCHEME_QUANTITY,
  normalizeDonationCategory,
  PURPOSE_ID_ALIASES,
} from "../donateNowConfig.js";
import { joinCategories } from "./categoryBreakdown.js";

// The donation checks of /api/payment/initiate, kept free of the database and
// of Next so they can be tested directly (npm run test:donate-type). The
// route loads the page's Non-Zakat rules and passes them in as isNonZakatOnly.

function text(value, maxLength = 500) {
  return String(value ?? "").trim().slice(0, maxLength);
}

const fail = (error) => ({ error });

const formatInr = (value) => `₹${Number(value).toLocaleString("en-IN")}`;

/**
 * The donation type, from donationCategory or (older clients) the zakat /
 * interestMoney flags. An unknown type is refused rather than stored.
 */
export function resolveDonationCategory(body = {}) {
  const raw = text(body?.donationCategory);
  const category = normalizeDonationCategory(raw);
  if (raw && !category) return fail("Please choose a valid donation type");
  if (category) return { category };
  if (text(body?.zakat) === "Yes") return { category: "Zakat" };
  if (text(body?.interestMoney) === "Yes") return { category: "Interest Money" };
  return { category: "Non-Zakat" };
}

function findTrusted(trusted, rawId, rawName) {
  return trusted.find(
    (p) =>
      p.id === rawId ||
      PURPOSE_ID_ALIASES[rawId] === p.id ||
      p.name.toLowerCase() === rawName ||
      (p.cardTitle && p.cardTitle.toLowerCase() === rawName),
  );
}

/**
 * Prices the donation from the built-in scheme prices and checks it.
 * Returns { error } or
 * { schemes, amount, purpose, studentsCount, donationCategory, zakat, interestMoney }.
 *
 * - Each line has its own donation type (`category`); a line without one
 *   (older clients, or the type buttons off) takes the donation's `category`.
 *   One payment can cover several types, e.g. Zakat and Non-Zakat schemes.
 * - Each scheme is charged its fixed price x quantity; amounts sent by the
 *   page are ignored. Quantity is 1 to MAX_SCHEME_QUANTITY.
 * - Other Donation is charged the amount typed for it, once per type.
 * - The same scheme twice under one type is refused.
 * - A scheme that isn't a Zakat scheme (isNonZakatOnly) can't be paid as Zakat
 *   or Interest Money.
 * - The total is above 0 and at most MAX_ONLINE_DONATION_AMOUNT.
 */
export function verifyDonationRequest(
  body = {},
  { category, isNonZakatOnly = isSchemeNonZakatOnly } = {},
) {
  const trusted = getDefaultDonateNowPurposes();
  // The page's switch (passed in by the route) decides, not the built-in one.
  const isRefused = (scheme, type) => {
    const nonZakatOnly = Boolean(isNonZakatOnly(scheme));
    return !isSchemeAllowedForCategory(
      { ...scheme, isZakatScheme: !nonZakatOnly, isNonZakatOnly: nonZakatOnly },
      type,
    );
  };
  const schemes = Array.isArray(body?.schemes) ? body.schemes : [];
  const verified = [];
  const seen = new Set();
  let total = 0;

  for (const item of schemes) {
    const rawId = text(item?.schemeId || item?.id);
    const rawName = text(item?.schemeName || item?.name).toLowerCase();
    const rawCategory = text(item?.category);
    const lineType = rawCategory ? normalizeDonationCategory(rawCategory) : category;
    if (!lineType) return fail("Please choose a valid donation type");

    if (rawId === DONATE_NOW_OTHER_PURPOSE_ID || rawName === "other donation") {
      if (seen.has(`${lineType}|${DONATE_NOW_OTHER_PURPOSE_ID}`)) {
        return fail(`Other Donation is listed twice under ${lineType}`);
      }
      seen.add(`${lineType}|${DONATE_NOW_OTHER_PURPOSE_ID}`);
      // The line's own amount; older clients sent it only as the donation
      // amount, and then Other Donation was the only line.
      const typed =
        Number(item?.amount) > 0
          ? Number(item.amount)
          : schemes.length === 1
            ? Number(body?.amount)
            : 0;
      const otherAmount = Math.round(typed * 100) / 100;
      if (!Number.isFinite(otherAmount) || otherAmount <= 0) {
        return fail("Please enter the amount for Other Donation");
      }
      verified.push({
        schemeId: DONATE_NOW_OTHER_PURPOSE_ID,
        schemeName: "Other Donation",
        category: lineType,
        amount: otherAmount,
        quantity: 1,
        subtotal: otherAmount,
      });
      total += otherAmount;
      continue;
    }

    const matched = findTrusted(trusted, rawId, rawName);
    if (!matched) return fail(`Invalid donation scheme selected: ${rawId || rawName}`);
    if (seen.has(`${lineType}|${matched.id}`)) {
      return fail(`${matched.name} is listed twice under ${lineType}`);
    }
    seen.add(`${lineType}|${matched.id}`);

    // A missing quantity means 1; anything else must be a whole 1 to MAX.
    const rawQuantity = item?.quantity;
    const quantity =
      rawQuantity == null || rawQuantity === "" ? 1 : Math.round(Number(rawQuantity));
    if (!Number.isFinite(quantity) || quantity < 1 || quantity > MAX_SCHEME_QUANTITY) {
      return fail(`${matched.name}: choose a quantity from 1 to ${MAX_SCHEME_QUANTITY}`);
    }
    if (isRefused(matched, lineType)) {
      return fail(`${matched.name} isn't a Zakat scheme, so it can't be paid as ${lineType}.`);
    }
    const unitAmount = Number(matched.fixedAmount || matched.defaultAmount || matched.amount || 0);
    const subtotal = unitAmount * quantity;
    total += subtotal;
    verified.push({
      schemeId: matched.id,
      schemeName: matched.name,
      category: lineType,
      amount: unitAmount,
      quantity,
      subtotal,
    });
  }

  const types = verified.length ? verified.map((line) => line.category) : [category];
  const donationCategory = joinCategories(types);
  const isMixed = new Set(types).size > 1;

  let purpose = text(body?.purpose);
  let studentsCount = text(body?.studentsCount);
  if (verified.length === 1) {
    purpose = verified[0].schemeName;
    studentsCount = String(verified[0].quantity);
  } else if (verified.length > 1) {
    purpose = verified
      .map((s) => `${s.schemeName} (${s.quantity})${isMixed ? ` [${s.category}]` : ""}`)
      .join(", ");
    studentsCount = "";
  }

  // Older clients send only a purpose name and an amount, without schemes.
  if (verified.length === 0) {
    total = Number(body?.amount);
    const matched = purpose
      ? trusted.find(
          (p) =>
            p.id === text(body?.purposeId) ||
            p.name.toLowerCase() === purpose.toLowerCase() ||
            (p.cardTitle && p.cardTitle.toLowerCase() === purpose.toLowerCase()),
        )
      : null;
    if (matched && isRefused(matched, category)) {
      return fail(`${matched.name} isn't a Zakat scheme, so it can't be paid as ${category}.`);
    }
  }

  if (!total || !purpose) return fail("Amount and purpose are required");
  if (!Number.isFinite(total) || total <= 0) return fail("Amount must be greater than 0");
  if (total > MAX_ONLINE_DONATION_AMOUNT) {
    return fail(
      `Online donations are limited to ${formatInr(MAX_ONLINE_DONATION_AMOUNT)}. Please contact MESCO for a larger donation.`,
    );
  }

  return {
    schemes: verified,
    amount: total,
    purpose,
    studentsCount,
    donationCategory,
    zakat: types.includes("Zakat") ? "Yes" : "No",
    interestMoney: types.includes("Interest Money") ? "Yes" : "No",
  };
}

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
 * Returns { error } or { schemes, amount, purpose, studentsCount }.
 *
 * - Each scheme is charged its fixed price x quantity; amounts sent by the
 *   page are ignored. Quantity is 1 to MAX_SCHEME_QUANTITY.
 * - Other Donation is charged the amount sent and can't be mixed with schemes.
 * - A Non-Zakat-only scheme (isNonZakatOnly) can't be paid as Zakat or
 *   Interest Money.
 * - The total is above 0 and at most MAX_ONLINE_DONATION_AMOUNT.
 */
export function verifyDonationRequest(
  body = {},
  { category, isNonZakatOnly = isSchemeNonZakatOnly } = {},
) {
  const trusted = getDefaultDonateNowPurposes();
  const isRefused = (scheme) =>
    !isSchemeAllowedForCategory({ ...scheme, isNonZakatOnly: isNonZakatOnly(scheme) }, category);
  const schemes = Array.isArray(body?.schemes) ? body.schemes : [];
  const verified = [];
  let total = 0;

  for (const item of schemes) {
    const rawId = text(item?.schemeId || item?.id);
    const rawName = text(item?.schemeName || item?.name).toLowerCase();

    if (rawId === DONATE_NOW_OTHER_PURPOSE_ID || rawName === "other donation") {
      if (schemes.length > 1) {
        return fail("Other Donation can't be combined with other schemes");
      }
      const otherAmount = Math.round(Number(body?.amount) * 100) / 100;
      if (!Number.isFinite(otherAmount) || otherAmount <= 0) {
        return fail("Amount must be greater than 0");
      }
      verified.push({
        schemeId: DONATE_NOW_OTHER_PURPOSE_ID,
        schemeName: "Other Donation",
        amount: otherAmount,
        quantity: 1,
        subtotal: otherAmount,
      });
      total = otherAmount;
      continue;
    }

    const matched = findTrusted(trusted, rawId, rawName);
    if (!matched) return fail(`Invalid donation scheme selected: ${rawId || rawName}`);

    // A missing quantity means 1; anything else must be a whole 1 to MAX.
    const rawQuantity = item?.quantity;
    const quantity =
      rawQuantity == null || rawQuantity === "" ? 1 : Math.round(Number(rawQuantity));
    if (!Number.isFinite(quantity) || quantity < 1 || quantity > MAX_SCHEME_QUANTITY) {
      return fail(`${matched.name}: choose a quantity from 1 to ${MAX_SCHEME_QUANTITY}`);
    }
    if (isRefused(matched)) {
      return fail(`${matched.name} accepts Non-Zakat donations only.`);
    }
    const unitAmount = Number(matched.fixedAmount || matched.defaultAmount || matched.amount || 0);
    const subtotal = unitAmount * quantity;
    total += subtotal;
    verified.push({
      schemeId: matched.id,
      schemeName: matched.name,
      amount: unitAmount,
      quantity,
      subtotal,
    });
  }

  let purpose = text(body?.purpose);
  let studentsCount = text(body?.studentsCount);
  if (verified.length === 1) {
    purpose = verified[0].schemeName;
    studentsCount = String(verified[0].quantity);
  } else if (verified.length > 1) {
    purpose = verified.map((s) => `${s.schemeName} (${s.quantity})`).join(", ");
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
    if (matched && isRefused(matched)) {
      return fail(`${matched.name} accepts Non-Zakat donations only.`);
    }
  }

  if (!total || !purpose) return fail("Amount and purpose are required");
  if (!Number.isFinite(total) || total <= 0) return fail("Amount must be greater than 0");
  if (total > MAX_ONLINE_DONATION_AMOUNT) {
    return fail(
      `Online donations are limited to ${formatInr(MAX_ONLINE_DONATION_AMOUNT)}. Please contact MESCO for a larger donation.`,
    );
  }

  return { schemes: verified, amount: total, purpose, studentsCount };
}

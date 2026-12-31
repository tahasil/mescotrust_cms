/**
 * Donor profile rules (BRD 10a: donors update their own contact details).
 * Pure, so the routes, payment initiate and the contract tests share them.
 *
 * - A profile belongs to one email (the email-code sign-in identity) and can't
 *   change it.
 * - It holds contact details only: no PAN (a tax identifier, changed only on a
 *   donation) and no newsletter flag (that lives in the Subscriber record).
 * - Past donations and their receipts keep the details they were made with;
 *   the profile is used for the next donation.
 */
import {
  hasWords,
  isValidCity,
  isValidIndianMobile,
  isValidName,
  isValidPincode,
  isValidRegion,
  toDigits,
  WORDS_ERROR,
} from "../formValidation.js";

export const PROFILE_FIELDS = ["name", "mobile", "address", "city", "state", "country", "pincode"];

/** Saved lengths. The form allows a few more characters for spaces and "+". */
export const PROFILE_LIMITS = Object.freeze({
  name: 120,
  mobile: 15,
  address: 300,
  city: 80,
  state: 80,
  country: 80,
  pincode: 10,
});

const clean = (value, max) =>
  String(value ?? "")
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

const isIndia = (country) => !country || /^india$/i.test(String(country).trim());

/**
 * "+91 98765 43210", "09876543210", "0091 98765 43210" → "9876543210".
 * Numbers from other countries keep their country code: "+971 50 123 4567"
 * → "971501234567".
 */
export function normalizeProfileMobile(value) {
  const digits = toDigits(value).replace(/^00/, "");
  if (/^91\d{10}$/.test(digits) || /^0\d{10}$/.test(digits)) return digits.slice(-10);
  return digits;
}

/** `{ values, errors }`; errors are keyed by field and written for donors. */
export function normalizeProfileInput(body = {}) {
  const country = clean(body.country, PROFILE_LIMITS.country) || "India";
  const values = {
    name: clean(body.name, PROFILE_LIMITS.name),
    mobile: normalizeProfileMobile(body.mobile),
    address: clean(body.address, PROFILE_LIMITS.address),
    city: clean(body.city, PROFILE_LIMITS.city),
    state: clean(body.state, PROFILE_LIMITS.state),
    country,
    // Indian PIN codes are six digits; other postcodes are kept as typed.
    pincode: isIndia(country) ? toDigits(body.pincode) : clean(body.pincode, PROFILE_LIMITS.pincode),
  };
  const errors = {};
  if (values.name.length < 2) errors.name = "Please enter your name.";
  else if (!isValidName(values.name)) errors.name = "Please enter your name without numbers or symbols.";
  if (values.mobile.length < 10 || values.mobile.length > PROFILE_LIMITS.mobile) {
    errors.mobile = "Please enter your mobile number, with the country code if it isn't an Indian number.";
  } else if (values.mobile.length === 10 && !isValidIndianMobile(values.mobile)) {
    // Ten digits is an Indian number (others keep their country code).
    errors.mobile = "Please enter a valid 10-digit mobile number starting with 6, 7, 8 or 9.";
  }
  if (values.address && !hasWords(values.address)) errors.address = WORDS_ERROR;
  if (values.city && !isValidCity(values.city)) {
    errors.city = "Please enter a city name without numbers.";
  }
  for (const field of ["state", "country"]) {
    if (values[field] && !isValidRegion(values[field])) {
      errors[field] = `Please enter a ${field} name without numbers.`;
    }
  }
  if (values.pincode && isIndia(country) && !isValidPincode(values.pincode)) {
    errors.pincode = "Please enter a 6-digit pincode.";
  }
  return { values, errors };
}

const timeOf = (value) => {
  const time = value ? new Date(value).getTime() : NaN;
  return Number.isFinite(time) ? time : 0;
};

/**
 * True when the saved profile is newer than the donation (`donatedAt`), so
 * its details are the donor's current ones. Details typed on a later
 * donation win over an older profile.
 */
export function profileIsCurrent(profile, donatedAt) {
  if (!profile) return false;
  const donated = timeOf(donatedAt);
  return !donated || timeOf(profile.updatedAt) >= donated;
}

/**
 * The donor details for the next donation: the profile's when it is newer
 * than the donation (including fields the donor cleared), otherwise the
 * donation's. Email and PAN always come from the donation.
 */
export function overlayProfile(donor = {}, profile = null, donatedAt = null) {
  if (!profileIsCurrent(profile, donatedAt)) return { ...donor };
  const merged = { ...donor };
  for (const field of PROFILE_FIELDS) merged[field] = String(profile[field] ?? "").trim();
  return merged;
}

/** True when `typed` (any format) is the same number as `stored` (last 10 digits). */
export function sameMobile(typed, stored) {
  const a = toDigits(typed).slice(-10);
  const b = toDigits(stored).slice(-10);
  return a.length === 10 && a === b;
}

/**
 * Whether `typed` still identifies this donor. Once they save a different
 * number in My details (after the donation), the old one no longer counts.
 */
export function mobileStillValid(typed, donationMobile, profile, donatedAt) {
  if (profileIsCurrent(profile, donatedAt) && profile?.mobile) return sameMobile(typed, profile.mobile);
  return sameMobile(typed, donationMobile) || sameMobile(typed, profile?.mobile);
}

/** What the profile screen shows: the newer of the saved profile and the latest donation's details. */
export function profileView(profile, latestDonor = {}, donatedAt = null) {
  const source = profileIsCurrent(profile, donatedAt) ? profile : latestDonor || {};
  return Object.fromEntries(PROFILE_FIELDS.map((field) => [field, String(source?.[field] ?? "")]));
}

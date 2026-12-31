export function normalizeText(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

export function isValidEmail(value) {
  const v = normalizeText(value);
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
}

export function toDigits(value) {
  return String(value ?? "").replace(/\D/g, "");
}

export function isValidPhone(value, min = 10, max = 15) {
  const digits = toDigits(value);
  return digits.length >= min && digits.length <= max;
}

/** English letters, spaces and . ' - only ("D’Souza" as phones type it, "Mohammed K."). */
export function isValidName(value) {
  const v = normalizeText(value);
  return /^[A-Za-z][A-Za-z .'\u2019-]*$/.test(v);
}

export function isValidAge(value, min = 15, max = 100) {
  const v = normalizeText(value);
  if (!/^\d{1,3}$/.test(v)) return false;
  const n = Number(v);
  return n >= min && n <= max;
}

export function isValidPan(value) {
  const v = normalizeText(value).toUpperCase();
  return /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(v);
}

/**
 * Indian PIN code: exactly 6 digits, and never leading zero.
 *
 * The first digit identifies a zone (1-9), so a leading zero can never be a
 * real PIN code. Written as a length-plus-range check rather than a bare
 * digit regex so "400037" passes while "12345", "1234567" and "040037" fail.
 */
export function isValidPincode(value) {
  const digits = toDigits(value);
  if (digits.length !== 6) return false;
  return /^[1-9][0-9]{5}$/.test(digits);
}

export function hasMinText(value, min = 2) {
  return normalizeText(value).length >= min;
}

export const WORDS_ERROR = "Please use words, not only symbols";

/** Something to read, in any script: "Immediately" or "12/01/2027" is, "!!!!" isn't. */
export function hasWords(value) {
  return /[\p{L}\p{N}]/u.test(normalizeText(value));
}

/** The same for an antd form field. Empty is left to the field's own "required". */
export const wordsRule = {
  validator: (_, value) =>
    !normalizeText(value) || hasWords(value) ? Promise.resolve() : Promise.reject(new Error(WORDS_ERROR)),
};

/** What's wrong with an answer to a text question of a Form Builder form, or "". A name needs a letter, in any script. */
export function textAnswerError(label, value) {
  const text = normalizeText(value);
  if (!text) return "";
  if (!hasWords(text)) return WORDS_ERROR;
  return /\bname\b/i.test(String(label || "")) && !/\p{L}/u.test(text) ? "Please enter a name, not only numbers" : "";
}

/**
 * Indian mobile number: 10 digits starting with 6, 7, 8 or 9 (TRAI series).
 * "0000000000" and "1234567890" fail.
 */
export function isValidIndianMobile(value) {
  return /^[6-9]\d{9}$/.test(toDigits(value));
}

/**
 * What a 10-digit mobile field holds while someone types, pastes or lets the
 * phone fill it in: digits only, and the plain 10-digit number once a full one
 * with +91, 0091, 91 or 0 in front is there. Extra digits stay, so the field's
 * own check refuses them. Cutting at 10 digits instead turned "+91 98765 43210"
 * into 9198765432 and "+971 50 123 4567" into 9715012345, which look real.
 */
export function cleanMobileInput(value) {
  const digits = toDigits(value).slice(0, 15);
  return /^(?:0091|91|0)([6-9]\d{9})$/.exec(digits)?.[1] || digits;
}

/**
 * City or town name: letters (any script), spaces and . ' ( ) -; no digits.
 * Empty is left to the caller's required check.
 */
export function isValidCity(value) {
  const v = normalizeText(value);
  return /^\p{L}[\p{L}\p{M} .'()-]*$/u.test(v);
}

export const PHONE_ERROR =
  "Please enter a valid mobile number, with the country code if it's outside India";

/**
 * Phone number on the public forms (not Donate, which takes Indian mobiles only).
 * - Indian mobile, with or without +91, 0091, 91 or 0 in front.
 * - Indian landline, only with its area code: "022 2345 6789", "+91 22 2345 6789".
 * - Other countries, only with "+" or "00" and the country code.
 * "0000000000", "1234567890" and "999999999999" fail.
 */
export function isValidPhoneNumber(value) {
  const raw = normalizeText(value);
  if (!/^\(?\+?[\d\s().-]+$/.test(raw)) return false;
  let digits = toDigits(raw);
  let hasCountryCode = raw.includes("+");
  if (!hasCountryCode && digits.startsWith("00")) {
    hasCountryCode = true;
    digits = digits.slice(2);
  }
  if (isValidIndianMobile(digits) && !hasCountryCode) return true;

  let indian = "";
  if (hasCountryCode && digits.startsWith("91")) indian = digits.slice(2).replace(/^0/, "") || "-";
  else if (!hasCountryCode && /^91\d{10}$/.test(digits)) indian = digits.slice(2);
  else if (!hasCountryCode && /^0\d{10}$/.test(digits)) indian = digits.slice(1);

  const oneDigitRepeated = /^(\d)\1+$/;
  if (indian) {
    if (isValidIndianMobile(indian)) return true;
    return /^[1-8]\d{9}$/.test(indian) && !oneDigitRepeated.test(indian) && indian !== "1234567890";
  }
  return hasCountryCode && /^[1-9]\d{7,14}$/.test(digits) && !oneDigitRepeated.test(digits);
}

/**
 * A person's name in any script: letters, spaces and . ' - (also the curly
 * apostrophe phones type). No digits or other symbols.
 */
export function isValidPersonName(value) {
  return /^\p{L}[\p{L}\p{M}\u200C\u200D .'\u2019-]*$/u.test(normalizeText(value));
}

/**
 * State or country name: like a city, plus & , and / ("Jammu & Kashmir",
 * "Korea, Republic of"). No digits. Empty is left to the caller.
 */
export function isValidRegion(value) {
  return /^\p{L}[\p{L}\p{M}\u200C\u200D .,&/'\u2019()-]*$/u.test(normalizeText(value));
}

/**
 * Town, city or area where the field asks for a location: "Sector 15, Vashi" is
 * fine, "123" and "!!!!" aren't. Empty is left to the caller.
 */
export function isValidLocation(value) {
  const v = normalizeText(value);
  return /\p{L}{2}/u.test(v) && /^[\p{L}\p{M}\p{N}\u200C\u200D .,&/'\u2019()#-]+$/u.test(v);
}

/** An event's link: a full web address, or a page on this site. Empty is fine. Checked in the editor and by the server. */
export const EVENT_LINK_PATTERN = /^\s*(https?:\/\/[^\s/]+\.[^\s]+|\/\S*)?\s*$/i;
export const EVENT_LINK_ERROR = "Enter a full address starting with https://, or a page on this website starting with /.";

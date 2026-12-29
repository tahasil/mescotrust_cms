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

export function isValidName(value) {
  const v = normalizeText(value);
  return /^[A-Za-z]+(?:[A-Za-z .'-]*[A-Za-z])?$/.test(v);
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


/**
 * Indian mobile number: 10 digits starting with 6, 7, 8 or 9 (TRAI series).
 * "0000000000" and "1234567890" fail.
 */
export function isValidIndianMobile(value) {
  return /^[6-9]\d{9}$/.test(toDigits(value));
}

/**
 * City or town name: letters (any script), spaces and . ' ( ) -; no digits.
 * Empty is left to the caller's required check.
 */
export function isValidCity(value) {
  const v = normalizeText(value);
  return /^\p{L}[\p{L}\p{M} .'()-]*$/u.test(v);
}

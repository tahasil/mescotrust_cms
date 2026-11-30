/**
 * Payment mode as donors read it, shared by the receipt email and the PDF so
 * both say the same thing: "net_banking" → "Net banking", "upi" → "UPI".
 * Pure, no imports.
 */
const ACRONYMS = new Set(["upi", "neft", "rtgs", "imps", "emi", "nach"]);

export function humanizePaymentMode(value) {
  const words = String(value || "")
    .replace(/[_-]+/g, " ")
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  return words
    .map((word, index) =>
      ACRONYMS.has(word) ? word.toUpperCase() : index === 0 ? word.charAt(0).toUpperCase() + word.slice(1) : word,
    )
    .join(" ");
}

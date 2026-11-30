/**
 * Receipt number rules. Pure, so the contract tests and the backfill script
 * can use them.
 *
 * A receipt number is the calendar year followed by a 5-digit count that
 * restarts every 1 January: 202600001, 202600002, ... 202700001. The year is
 * counted in India time, so a donation at 00:30 IST on 1 January belongs to
 * the new year even though it is still 31 December in UTC. Past 99999 in a
 * year the count simply gets longer (2026100000); it is never cut short.
 */
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/** "2026" for any date in 2026, India time. Also the receipt counter's _id. */
export function receiptYearOf(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error("receiptYearOf: invalid date");
  return String(new Date(date.getTime() + IST_OFFSET_MS).getUTCFullYear());
}

/** "202600042" for year "2026" and count 42. */
export function formatReceiptNumber(year, sequence) {
  return `${year}${String(sequence).padStart(5, "0")}`;
}

/** Matches the receipt numbers of one year in this format (for MongoDB $regex). */
export function receiptNumberPattern(year) {
  return `^${year}\\d{5,}$`;
}

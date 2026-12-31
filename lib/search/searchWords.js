/**
 * How a search is read: which of the typed words count and what they match. Pure: the results page
 * uses searchWords and markedParts. The patterns below are for the server only, because Safari before
 * 16.4 can't read "(?<!".
 */

// Words people type around the thing they're looking for ("where is the clinic").
const SMALL_WORDS = new Set(
  "a an and any are at be by can could do does for from get got have how i if in is it me mine my need needs of on or our please should that the their there this to want was we what when where which who why will with would you your".split(" "),
);

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const WORD_START = "(?<![\\p{L}\\p{N}])"; // "ration" is not in "registration"

/** The words that count, in lower case. A search of only small words keeps them all. */
function searchWords(query) {
  const typed = String(query || "").toLowerCase().split(/\s+/)
    .map((word) => word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "")).filter((word) => word.length >= 2);
  const counted = typed.filter((word) => !SMALL_WORDS.has(word));
  return [...new Set(counted.length ? counted : typed)];
}

/** Pattern for one word: from its beginning, and "clinics" also finds "clinic". */
function wordPattern(word) {
  if (word.length > 3 && word.endsWith("s") && word !== "news") {
    return `${WORD_START}${escapeRegex(word.slice(0, -1))}(?:s|(?![\\p{L}\\p{N}]))`;
  }
  return WORD_START + escapeRegex(word);
}

/** The text in pieces, those the search found marked: [{ text, found }]. */
function markedParts(text, query) {
  const looked = searchWords(query).flatMap((word) => word.split(/[^\p{L}\p{N}]+/u)).filter((word) => word.length > 1);
  return String(text || "").split(/([\p{L}\p{N}]+)/u).flatMap((part) => {
    const low = part.toLowerCase();
    const word = looked.find((w) => low.startsWith(w)) || looked.map((w) => w.replace(/s$/, "")).find((w) => w.length > 2 && low === w);
    if (!word) return part ? [{ text: part, found: false }] : [];
    return [{ text: part.slice(0, word.length), found: true }, ...(part.length > word.length ? [{ text: part.slice(word.length), found: false }] : [])];
  });
}

const wordRegex = (word, flags = "iu") => new RegExp(wordPattern(word), flags);

/** A test for a text: the words exactly as typed, or all of them in any order (with `any`, one is enough). */
function queryMatcher(query, { any = false } = {}) {
  const phrase = String(query || "").trim().split(/\s+/).map(escapeRegex).join("\\s+");
  const typed = new RegExp(/^[\p{L}\p{N}]/u.test(phrase) ? WORD_START + phrase : phrase, "iu");
  const words = searchWords(query).map((word) => wordRegex(word));
  const has = (text) => (word) => word.test(text);
  return {
    test: (text) => typed.test(text) || (words.length > 0 && (any ? words.some(has(text)) : words.every(has(text)))),
  };
}

module.exports = { markedParts, queryMatcher, searchWords, wordRegex };

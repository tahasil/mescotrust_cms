/**
 * The cards of the Reports sections in a list of page blocks, and the year a report is for.
 * Used by the PDF index and the site search. No imports, so tests can load it.
 */

/** "2019-20" or "2019", from the first text that has one. A card's own tag is often just "Annual Report". */
function reportYear(...texts) {
  for (const text of texts) {
    const match = String(text || "").match(/\b((?:19|20)\d{2}[-–]\d{2,4}|(?:19|20)\d{2})\b/);
    if (match) return match[1];
  }
  return "";
}

function reportCards(blocks) {
  const cards = [];
  for (const block of Array.isArray(blocks) ? blocks : []) {
    if (block?.baseComponent !== "Reports" || !block.props) continue;
    const items = [block.props.reportsItems, block.props.items].find(Array.isArray) || [];
    for (const item of items) {
      const url = String(item?.pdfUrl || item?.link || "").trim();
      if (!url) continue;
      const title = String(item.name || item.title || "").trim();
      const tag = String(item.tag || "").trim();
      cards.push({
        url,
        title,
        tag,
        year: reportYear(title, tag),
        description: String(item.description || "").trim(),
        image: item.imageDesktop || item.image || "",
      });
    }
  }
  return cards;
}

module.exports = { reportCards, reportYear };

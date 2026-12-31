/** Looks shared by the public page check and the admin check. All but searchNoise run inside the page. */

/** Things that open on a click but can't be reached with Tab: a plain box with a click on it. */
function mouseOnly() {
  const KEYS = 'a[href], button, input, select, textarea, label, summary, iframe, video, [contenteditable=true], [tabindex]:not([tabindex="-1"])';
  const out = new Set();
  for (const e of document.querySelectorAll("header *, main *, footer *")) {
    const style = getComputedStyle(e);
    if (style.cursor !== "pointer" || style.visibility === "hidden") continue;
    if (e.parentElement && getComputedStyle(e.parentElement).cursor === "pointer") continue; // only the outermost one
    const box = e.getBoundingClientRect();
    if (box.width < 12 || box.height < 12 || e.closest(KEYS) || e.closest("[aria-hidden=true]") || e.querySelector(KEYS)) continue;
    const text = (e.getAttribute("aria-label") || e.innerText || e.querySelector("img")?.alt || "").replace(/\s+/g, " ").trim();
    out.add(`"${text.slice(0, 50) || String(e.className).slice(0, 50)}"`);
  }
  return [...out];
}

/**
 * What the visitor reads but the server never sent, so search engines and link previews don't get it.
 * `html` is the page as it came from the server.
 */
function onlyInTheBrowser(html) {
  const flat = (root) => {
    const parts = [];
    const walk = (node) => {
      if (node.nodeType === 3) parts.push(node.data);
      else if (!/^(SCRIPT|STYLE|TEMPLATE|NOSCRIPT)$/.test(node.tagName)) node.childNodes.forEach(walk);
    };
    walk(root);
    return parts.join(" ").replace(/\s+/g, " ").trim();
  };
  const plain = (text) => ` ${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
  const main = (doc) => doc.querySelector("#main-content") || doc.querySelector("main") || doc.body;
  const sentPage = new DOMParser().parseFromString(html, "text/html");
  const sent = plain(flat(sentPage.body));
  // A gallery's titles are plain spans and boxes, so any box with words of its own counts,
  // also inside a button that holds a picture: that's a card, not a control.
  const PARTS = "h1,h2,h3,h4,h5,h6,p,li,td,dd,blockquote,figcaption";
  const ownWords = (e) => [...e.childNodes].some((n) => n.nodeType === 3 && /\p{L}{3}/u.test(n.data));
  const texts = [...main(document).querySelectorAll(`${PARTS},span,div,a`)]
    .filter((e) => !e.closest("form,dialog,[role=dialog],[role=alert],[role=status],style,script") && !e.querySelector("p,li,h1,h2,h3,h4,h5,h6"))
    .filter((e) => e.matches(PARTS) || (ownWords(e) && !e.closest("select,label,button:not(:has(img,video,picture))") && !e.parentElement.closest(PARTS)))
    .map(flat)
    .filter((text) => text.split(" ").length > 1 && /\p{L}{3}/u.test(text));
  return {
    loading: (flat(main(sentPage)).match(/\bloading\b[^.!?]{0,30}/i) || [""])[0].trim(),
    total: texts.length,
    missing: [...new Set(texts.filter((text) => !sent.includes(plain(text))))],
  };
}

/** Slips in the text that a script can see: tags shown as text, the same button twice, text that starts mid-sentence. */
function textSlips() {
  const out = [];
  const words = (e) => (e.innerText ?? e.textContent ?? "").replace(/\s+/g, " ").trim();
  const main = document.querySelector("#main-content") || document.querySelector("main") || document.body;
  for (const e of main.querySelectorAll("h1,h2,h3,h4,h5,h6,p,li,td,a,button,span,label")) {
    const own = [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join(" ");
    const tag = own.match(/<\/?(?:em|strong|b|i|u|p|br|span|div|h[1-6]|ul|ol|li|a)\b[^<>]*>|&(?:nbsp|amp|lt|gt|quot|#\d+);/i);
    if (tag) out.push(`HTML shown as text: "${own.replace(/\s+/g, " ").trim().slice(0, 60)}"`);
  }
  for (const row of new Set([...main.querySelectorAll("a,button")].map((e) => e.parentElement))) {
    const names = [...row.children].filter((e) => /^(A|BUTTON)$/.test(e.tagName)).map(words).filter((name) => name.length > 2);
    for (const name of new Set(names.filter((n, i) => names.indexOf(n) !== i))) out.push(`two buttons side by side both say "${name.slice(0, 40)}"`);
  }
  for (const e of main.querySelectorAll("p")) {
    const text = words(e);
    // A real sentence, not a caption or the second half of a line that a picture or link splits.
    if (/^[a-z]{3,}\s/.test(text) && text.split(" ").length > 7 && !e.closest("form,blockquote,li")) out.push(`starts in the middle: "${text.slice(0, 60)}"`);
  }
  return [...new Set(out)];
}

/** Four or more cards in a row with the same icon: nobody chose one. Run it after scrolling, pictures load late. */
function sameIcons() {
  // Only an icon above or before the heading stands for the card. Icons after it mark
  // rows (person, email, phone) and are meant to repeat.
  const icons = new Map();
  for (const h of document.querySelectorAll("h3,h4,h5")) {
    // The card is the biggest box around the heading that has no other heading in it.
    let card = h;
    while (card.parentElement && card.parentElement.querySelectorAll("h1,h2,h3,h4,h5").length === 1) card = card.parentElement;
    if (card === h || card.closest("header,footer,nav")) continue;
    const before = (e) => e && !e.contains(h) && h.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_PRECEDING;
    const first = card.firstElementChild;
    const icon = [...card.querySelectorAll("svg,img")].find(before) || (before(first) && !first.textContent?.trim() ? first : null);
    if (!icon || getComputedStyle(icon).display === "none") continue;
    const key = icon.tagName === "IMG" ? icon.src : (icon.className?.baseVal ?? icon.className) + icon.innerHTML;
    icons.set(key, (icons.get(key) || new Set()).add(h.textContent.trim()));
  }
  return [...icons.values()].filter((s) => s.size >= 4).map((s) => `${s.size} cards (${[...s].slice(0, 2).join(", ")}...)`);
}

/** What a search result shows that a visitor should never see, or "". Runs in Node. */
function searchNoise({ type, title = "", excerpt = "" }) {
  const text = `${title} ${excerpt}`;
  if (/\/(uploads|media)\/|\.(pdf|jpe?g|png|webp|svg)\b/i.test(text)) return "a file address";
  if (/#[0-9a-f]{6}\b|rgba?\(|\b\d+px\b|var\(--/i.test(text)) return "a style setting";
  if (/lorem ipsum|\b(section|main|sub) ?title\b|\bundefined\b|\[object/i.test(text)) return "sample text";
  if (/please (enter|select|choose|provide) (a|an|your|the)\b|something went wrong|try again/i.test(text)) return "a form message";
  // Words a PDF ran together look the same, so reports are left out.
  const setting = type !== "report" && text.match(/\b(?![ie][A-Z])[a-z]{2,}[A-Z][a-z]+\w*/);
  return setting ? `a setting ("${setting[0]}")` : "";
}

/** With a menu, viewer or pop-up open over the whole screen: the small fixed bars and buttons still on top of it. */
function overPopup() {
  const shown = (e) => {
    const c = getComputedStyle(e);
    return e.getClientRects().length && c.visibility !== "hidden" && +c.opacity > 0.05 && c.pointerEvents !== "none";
  };
  const layerOf = (e) => {
    let n = e;
    while (n && n !== document.body && getComputedStyle(n).position !== "fixed") n = n.parentElement;
    return n && n !== document.body ? n : null;
  };
  const share = (e) => {
    const r = e.getBoundingClientRect();
    return (Math.min(r.width, innerWidth) / innerWidth) * (Math.min(r.height, innerHeight) / innerHeight);
  };
  const covers = [...document.querySelectorAll("body *")].filter((e) => getComputedStyle(e).position === "fixed" && shown(e) && share(e) > 0.95);
  if (!covers.length && !document.querySelector("dialog[open]")) return { open: false, over: [] };
  const over = [...document.querySelectorAll("button,a[href],[role=button]")].filter((e) => {
    const layer = shown(e) && layerOf(e);
    if (!layer || share(layer) > 0.4 || covers.some((c) => c.contains(e))) return false;
    const r = e.getBoundingClientRect();
    return e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
  });
  return { open: true, over: [...new Set(over.map((e) => (e.getAttribute("aria-label") || e.innerText || e.className).replace(/\s+/g, " ").trim().slice(0, 40)))] };
}

module.exports = { mouseOnly, onlyInTheBrowser, overPopup, sameIcons, searchNoise, textSlips };

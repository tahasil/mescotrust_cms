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

/** Faded banner backgrounds were shown as pictures in the search results. A real photo or logo spreads well over 20. */
function blankPictures(read = (img) => {
  const canvas = Object.assign(document.createElement("canvas"), { width: 40, height: 40 });
  const pen = canvas.getContext("2d");
  pen.fillStyle = "#fff";
  pen.fillRect(0, 0, 40, 40);
  pen.drawImage(img, 0, 0, 40, 40);
  return pen.getImageData(0, 0, 40, 40).data;
}) {
  const out = {};
  for (const img of document.querySelectorAll("main img[alt]:not([alt=''])")) {
    const box = img.getBoundingClientRect();
    if (!img.complete || !img.naturalWidth || box.width < 150 || box.height < 80) continue;
    let data;
    try {
      data = read(img);
    } catch {
      continue; // from another website: the browser won't let a page read it
    }
    const light = [];
    for (let i = 0; i < data.length; i += 4) light.push(0.3 * data[i] + 0.59 * data[i + 1] + 0.11 * data[i + 2]);
    const mean = light.reduce((sum, x) => sum + x, 0) / light.length;
    const spread = Math.sqrt(light.reduce((sum, x) => sum + (x - mean) ** 2, 0) / light.length);
    if (spread < 12) (out[img.currentSrc || img.src] ||= []).push(img.alt.slice(0, 40));
  }
  return Object.entries(out).map(([src, names]) => `${names.length} with ${src.replace(/^https?:\/\/[^/]+/, "").slice(0, 80)} (${names.slice(0, 3).join(", ")})`);
}

/**
 * Text too faint for its background. axe says nothing (only "can't tell") when the background has a glow or
 * a gradient on top, so a grey breadcrumb on a dark banner passed four rounds. Text over a photo is left out.
 */
function faintText() {
  const colour = (text) => {
    const n = (String(text).match(/-?[\d.]+(e-?\d+)?%?/g) || []).map(parseFloat);
    const unit = String(text).startsWith("color(") ? 255 : 1;
    return n.length < 3 ? [0, 0, 0, 0] : [n[0] * unit, n[1] * unit, n[2] * unit, n[3] ?? 1];
  };
  const over = (top, under) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1);
  const light = (c) => {
    const [r, g, b] = c.map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const out = new Map();
  for (const el of document.querySelectorAll("body *")) {
    const text = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join(" ").replace(/\s+/g, " ").trim();
    if (!/[\p{L}\p{N}]/u.test(text) || /^(SCRIPT|STYLE|NOSCRIPT|OPTION|TITLE)$/.test(el.tagName)) continue;
    if (el.closest('[aria-hidden="true"], :disabled, [aria-disabled="true"]')) continue;
    const css = getComputedStyle(el);
    if (css.visibility === "hidden" || (el.checkVisibility && !el.checkVisibility())) continue;
    const behind = [];
    let strength = 1;
    let known = null; // the element whose solid colour the text stands on
    for (let at = el; at && !known; at = at.parentElement) {
      const own = getComputedStyle(at);
      const back = colour(own.backgroundColor);
      if (/url\(|gradient/.test(own.backgroundImage) && (/url\(/.test(own.backgroundImage) || back[3] < 1)) break;
      if (back[3] > 0) behind.unshift(back);
      if (back[3] >= 1) known = at;
      else strength *= Number(own.opacity || 1);
    }
    // A section still fading in, or something kept hidden with opacity 0.
    if (!known || strength < 0.05) continue;
    const ground = behind.reduce((under, top) => over(top, under), [255, 255, 255, 1]);
    const ink = colour(css.color);
    const [a, b] = [light(over([...ink.slice(0, 3), ink[3] * strength], ground)), light(ground)].sort((x, y) => y - x);
    const contrast = (a + 0.05) / (b + 0.05);
    const size = parseFloat(css.fontSize);
    if (contrast >= (size >= 24 || (size >= 18.66 && Number(css.fontWeight) >= 700) ? 3 : 4.5)) continue;
    if (document.elementsFromPoint) {
      el.scrollIntoView({ block: "center", behavior: "instant" });
      const box = el.getBoundingClientRect();
      if (!box.width || !box.height) continue;
      const stack = document.elementsFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      // Only what lies between the text and that colour counts: a photo behind a red button doesn't change it.
      const between = stack.includes(known) ? stack.slice(0, stack.indexOf(known)) : stack;
      if (!stack.includes(el) || between.some((e) => /^(IMG|VIDEO|CANVAS|IFRAME)$/.test(e.tagName) || /url\(/.test(getComputedStyle(e).backgroundImage))) continue;
    }
    const part = String(el.closest("[class]")?.className?.baseVal ?? el.closest("[class]")?.className ?? "").split(" ").slice(0, 2).join(".");
    const key = `${contrast.toFixed(1)} to 1 in ${part}`;
    out.set(key, [...(out.get(key) || []), text.slice(0, 40)]);
  }
  return [...out].map(([key, texts]) => `${key}: ${[...new Set(texts)].slice(0, 4).map((t) => `"${t}"`).join(", ")}`);
}

/** Where the keyboard is after one press of Tab, and what's wrong with that. Null at the end of the page. */
async function lookAtFocus() {
  const e = document.activeElement;
  if (!e || e === document.body) return null;
  const stops = (window.__stops ||= []);
  const name = (e.getAttribute("aria-label") || e.innerText || e.title || e.querySelector?.("img")?.alt || e.name || e.tagName).replace(/\s+/g, " ").trim().slice(0, 40);
  if (stops[0]?.e === e) return { seenBefore: true };
  if (e.tagName === "IFRAME") return { name, wrong: [] }; // its own controls can't be seen from here
  // The page scrolls to it, smoothly.
  for (let still = 0, last = scrollY, i = 0; i < 40 && still < 3; i += 1) {
    await new Promise((done) => setTimeout(done, 50));
    still = last === scrollY ? still + 1 : 0;
    last = scrollY;
  }
  const wrong = [];
  const holder = e.closest("label, .ant-select") || e; // a dropdown shows its value over its own search box
  const { pointerEvents } = e.style;
  e.style.pointerEvents = "auto"; // a button that can't be clicked right now is still there to see
  // A link over several lines has a box for each. One of them in sight is enough.
  const isSeen = () => [...e.getClientRects()].some((box) => {
    const left = Math.max(box.left, 0), right = Math.min(box.right, innerWidth), top = Math.max(box.top, 0), bottom = Math.min(box.bottom, innerHeight);
    return right > left && bottom > top && [[0.5, 0.5], [0.15, 0.5], [0.85, 0.5], [0.5, 0.2], [0.5, 0.8]].some(([x, y]) => {
      const hit = document.elementFromPoint(left + (right - left) * x, top + (bottom - top) * y);
      return hit && (holder.contains(hit) || (e.id && hit.closest("label")?.htmlFor === e.id));
    });
  });
  let seen = isSeen();
  if (!seen) {
    await new Promise((done) => setTimeout(done, 800)); // it may still be fading in
    seen = isSeen();
  }
  if (e.closest("[aria-hidden=true]")) wrong.push("stop nobody hears");
  else if (!seen) wrong.push("focus out of sight");
  e.style.pointerEvents = pointerEvents;
  const { outlineStyle, outlineWidth } = getComputedStyle(e);
  stops.push({ e, name, ring: outlineStyle !== "none" && parseFloat(outlineWidth) > 0, look: seen && window.__look(e) });
  return { name, wrong };
}

/** After the walk: stops that looked the same with and without the keyboard on them. */
async function withoutRing() {
  document.activeElement?.blur?.();
  await new Promise((done) => setTimeout(done, 600));
  return (window.__stops || []).filter((s) => !s.ring && s.look && s.e.isConnected && s.look === window.__look(s.e)).map((s) => s.name);
}

/** Sliders that move on by themselves while the keyboard is on them. */
async function movesOn(wait = 8000) {
  const pause = (ms) => new Promise((done) => setTimeout(done, ms));
  const sliders = new Set([...document.querySelectorAll('[aria-roledescription="carousel"], .slick-slider')].map((s) => s.closest('[aria-roledescription="carousel"]') || s));
  const moving = [];
  for (const slider of sliders) {
    slider.scrollIntoView({ block: "center", behavior: "instant" });
    await pause(wait / 5);
    const stop = [...slider.querySelectorAll("a[href], button")].find(
      (e) => e.tabIndex >= 0 && !e.disabled && !e.closest("[aria-hidden=true]") && e.getClientRects().length && e.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) !== false,
    );
    if (!stop) continue;
    stop.focus({ preventScroll: true });
    await pause(wait / 5); // a slide that was already on its way
    const look = () => {
      const box = slider.getBoundingClientRect();
      return [...slider.querySelectorAll("a[href], button, h2, h3")].map((e) => {
        const { left, width } = e.getBoundingClientRect();
        const middle = left + width / 2;
        return [!!e.closest("[aria-hidden=true]"), e.ariaSelected, e.ariaCurrent, middle >= box.left && middle <= box.right].join();
      }).join("|");
    };
    const before = look();
    // Every second, not once: with two slides it's back on the first by then.
    let moved = false;
    for (let i = 0; i < 8 && !moved; i += 1) {
      await pause(wait / 8);
      moved = look() !== before;
    }
    if (moved) moving.push(slider.getAttribute("aria-label") || stop.innerText?.trim().slice(0, 40) || slider.className);
    stop.blur();
  }
  return moving;
}

/** What someone would notice changing on an element, the boxes around it (a field's frame) and what's in it. */
function lookOf(e) {
  return [e, e.parentElement, e.parentElement?.parentElement, e.parentElement?.parentElement?.parentElement, e.firstElementChild].filter(Boolean).map((x) => {
    const c = getComputedStyle(x);
    return [c.outline, c.boxShadow, c.backgroundColor, c.borderColor, c.color, c.textDecorationLine, c.transform].join();
  }).join("|");
}

module.exports = { lookAtFocus, lookOf, movesOn, withoutRing, blankPictures, faintText, mouseOnly, onlyInTheBrowser, overPopup, sameIcons, searchNoise, textSlips };

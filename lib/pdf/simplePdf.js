/**
 * A very small PDF writer for one-off documents such as the donation receipt.
 * No dependencies: Helvetica, Helvetica-Bold and Helvetica-Oblique with WinAnsi encoding, so
 * Latin-1 text (English, é, ü, ₹ written as "Rs.") prints correctly. Characters
 * outside Latin-1 (for example Devanagari or Urdu) can't be shown by the
 * built-in fonts and print as "?".
 *
 * Images: JPEG only (PDF can embed a JPEG file as it is, with no decoding).
 * Pass them to buildPdf as `images` and draw them with page.image().
 *
 * Pure and synchronous; returns a Buffer.
 */

const REPLACEMENTS = [
  [/₹/g, "Rs. "],
  [/[–—]/g, "-"],
  [/[‘’]/g, "'"],
  [/[“”]/g, '"'],
  [/…/g, "..."],
  [/ /g, " "],
];

/** Text the built-in fonts can draw: Latin-1 only, no control characters. */
export function toPdfText(value) {
  let text = String(value ?? "");
  for (const [pattern, replacement] of REPLACEMENTS) text = text.replace(pattern, replacement);
  return text.replace(/[\r\n\t]+/g, " ").replace(/[^\x20-\x7E\xA0-\xFF]/g, "?");
}

function escapePdfString(value) {
  return toPdfText(value).replace(/([\\()])/g, "\\$1");
}

// Glyph widths (per 1000 units) of the standard Helvetica and Helvetica-Bold
// fonts for printable ASCII (32-126), from Adobe's font metrics. Oblique has
// Helvetica's widths. Latin-1 letters above 126 use an average width.
const HELVETICA = "278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584".split(" ").map(Number);
const HELVETICA_BOLD = "278 333 474 556 556 889 722 238 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 333 333 584 584 584 611 975 722 722 722 722 667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 611 722 667 944 667 667 611 333 278 333 584 556 333 556 611 556 611 556 333 611 611 278 278 556 278 889 611 611 611 611 389 556 333 611 556 778 556 556 500 389 280 389 584".split(" ").map(Number);

/** Width of Helvetica text in points, for right-aligning, centring and wrapping. */
export function textWidth(value, size, bold = false) {
  const table = bold ? HELVETICA_BOLD : HELVETICA;
  let units = 0;
  for (const ch of toPdfText(value)) {
    const code = ch.charCodeAt(0);
    units += code >= 32 && code <= 126 ? table[code - 32] : 556;
  }
  return (units / 1000) * size;
}

/**
 * Splits text into lines that fit `maxWidth` points. Line breaks in the text
 * are kept (an empty line stays as a blank line between paragraphs).
 */
export function wrapLines(value, maxWidth, size, bold = false) {
  const paragraphs = String(value ?? "").replace(/\r\n?/g, "\n").trim().split("\n");
  const lines = [];
  for (const paragraph of paragraphs) {
    const words = toPdfText(paragraph).split(/\s+/).filter(Boolean);
    if (!words.length) {
      if (lines.length && lines[lines.length - 1] !== "") lines.push("");
      continue;
    }
    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (!current || textWidth(candidate, size, bold) <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

/**
 * Width, height and colour channels of a baseline or progressive JPEG, read
 * from its SOF marker. Null for anything else (PNG, CMYK JPEG, broken file).
 */
export function jpegInfo(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 9 < buffer.length) {
    if (buffer[offset] !== 0xff) return null;
    const marker = buffer[offset + 1];
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      offset += 2;
      continue;
    }
    const length = buffer.readUInt16BE(offset + 2);
    // SOF0-SOF15 except DHT (C4), JPG (C8) and DAC (CC).
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      const height = buffer.readUInt16BE(offset + 5);
      const width = buffer.readUInt16BE(offset + 7);
      const channels = buffer[offset + 9];
      if (!width || !height || ![1, 3].includes(channels)) return null;
      return { width, height, channels };
    }
    offset += 2 + length;
  }
  return null;
}

const rgb = (color = [0.13, 0.12, 0.19]) => color.map((n) => Number(n).toFixed(3)).join(" ");

/** Collects drawing commands for one page. Coordinates start bottom-left. */
export class PdfPage {
  constructor(width = 595, height = 842) {
    this.width = width;
    this.height = height;
    this.commands = [];
  }

  /**
   * `italic` uses Helvetica-Oblique (not combined with bold). `spacing` is extra
   * space between letters in points, for small capital labels.
   */
  text(value, x, y, { size = 10, bold = false, italic = false, spacing = 0, color, align = "left" } = {}) {
    const chars = toPdfText(value).length;
    const width = textWidth(value, size, bold) + (spacing ? spacing * Math.max(0, chars - 1) : 0);
    const left = align === "right" ? x - width : align === "center" ? x - width / 2 : x;
    const font = bold ? "F2" : italic ? "F3" : "F1";
    // Tc is part of the graphics state and outlives ET, so set it every time.
    const tc = `${(spacing || 0).toFixed(2)} Tc `;
    this.commands.push(
      `${rgb(color)} rg BT /${font} ${size} Tf ${tc}1 0 0 1 ${left.toFixed(2)} ${y.toFixed(2)} Tm (${escapePdfString(value)}) Tj ET`,
    );
    return this;
  }

  rect(x, y, width, height, color = [0.95, 0.94, 0.91]) {
    this.commands.push(`${rgb(color)} rg ${x} ${y} ${width} ${height} re f`);
    return this;
  }

  /** A rectangle with rounded corners; `fill` and/or `stroke` colours. */
  roundRect(x, y, width, height, radius, { fill, stroke, lineWidth = 0.6 } = {}) {
    const r = Math.max(0, Math.min(radius, width / 2, height / 2));
    const k = r * 0.5523; // control point offset for a quarter circle
    const n = (v) => v.toFixed(2);
    const x2 = x + width;
    const y2 = y + height;
    const path = [
      `${n(x + r)} ${n(y)} m`,
      `${n(x2 - r)} ${n(y)} l`,
      `${n(x2 - r + k)} ${n(y)} ${n(x2)} ${n(y + r - k)} ${n(x2)} ${n(y + r)} c`,
      `${n(x2)} ${n(y2 - r)} l`,
      `${n(x2)} ${n(y2 - r + k)} ${n(x2 - r + k)} ${n(y2)} ${n(x2 - r)} ${n(y2)} c`,
      `${n(x + r)} ${n(y2)} l`,
      `${n(x + r - k)} ${n(y2)} ${n(x)} ${n(y2 - r + k)} ${n(x)} ${n(y2 - r)} c`,
      `${n(x)} ${n(y + r)} l`,
      `${n(x)} ${n(y + r - k)} ${n(x + r - k)} ${n(y)} ${n(x + r)} ${n(y)} c`,
      "h",
    ].join(" ");
    const paint = fill && stroke ? "B" : fill ? "f" : "S";
    this.commands.push(
      `${fill ? `${rgb(fill)} rg ` : ""}${stroke ? `${rgb(stroke)} RG ${lineWidth} w ` : ""}${path} ${paint}`,
    );
    return this;
  }

  line(x1, y1, x2, y2, color = [0.85, 0.84, 0.82], width = 0.6) {
    this.commands.push(`${rgb(color)} RG ${width} w ${x1} ${y1} m ${x2} ${y2} l S`);
    return this;
  }

  /** Draws an image passed to buildPdf({ images }) under `name`; x, y is its bottom-left corner. */
  image(name, x, y, width, height) {
    if (!/^[A-Za-z][A-Za-z0-9]*$/.test(name)) throw new Error(`Bad image name "${name}"`);
    this.commands.push(`q ${width.toFixed(2)} 0 0 ${height.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)} cm /${name} Do Q`);
    return this;
  }

  toStream() {
    return this.commands.join("\n");
  }
}

/**
 * Serialises pages into a PDF file.
 * `images`: { Name: Buffer } of JPEG files, drawn with page.image("Name", ...).
 * An image that isn't a usable JPEG is skipped (the page just won't show it).
 */
export function buildPdf(pages, { title = "", images = {} } = {}) {
  const objects = [
    null,
    null,
    null,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding >>",
  ];
  const xObjects = [];
  for (const [name, data] of Object.entries(images || {})) {
    const info = jpegInfo(data);
    if (!info || !/^[A-Za-z][A-Za-z0-9]*$/.test(name)) continue;
    const id = objects.length;
    objects.push({
      head:
        `<< /Type /XObject /Subtype /Image /Width ${info.width} /Height ${info.height} ` +
        `/ColorSpace /${info.channels === 1 ? "DeviceGray" : "DeviceRGB"} /BitsPerComponent 8 ` +
        `/Filter /DCTDecode /Length ${data.length} >>`,
      data,
    });
    xObjects.push(`/${name} ${id} 0 R`);
  }
  const xObjectResource = xObjects.length ? ` /XObject << ${xObjects.join(" ")} >>` : "";
  const pageIds = [];
  for (const page of pages) {
    const stream = page.toStream();
    const contentId = objects.length;
    objects.push(`<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream`);
    const pageId = objects.length;
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${page.width} ${page.height}] ` +
        `/Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >>${xObjectResource} >> /Contents ${contentId} 0 R >>`,
    );
    pageIds.push(pageId);
  }
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;
  const infoId = objects.length;
  objects.push(`<< /Title (${escapePdfString(title)}) /Producer (MESCO Trust website) >>`);

  const chunks = [Buffer.from("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n", "latin1")];
  const offsets = [0];
  let length = chunks[0].length;
  for (let id = 1; id < objects.length; id += 1) {
    offsets[id] = length;
    const object = objects[id];
    const chunk = typeof object === "string"
      ? Buffer.from(`${id} 0 obj\n${object}\nendobj\n`, "latin1")
      : Buffer.concat([
        Buffer.from(`${id} 0 obj\n${object.head}\nstream\n`, "latin1"),
        object.data,
        Buffer.from("\nendstream\nendobj\n", "latin1"),
      ]);
    chunks.push(chunk);
    length += chunk.length;
  }
  const xref = [
    `xref\n0 ${objects.length}\n`,
    "0000000000 65535 f \n",
    ...offsets.slice(1).map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`),
    `trailer\n<< /Size ${objects.length} /Root 1 0 R /Info ${infoId} 0 R >>\nstartxref\n${length}\n%%EOF\n`,
  ].join("");
  chunks.push(Buffer.from(xref, "latin1"));
  return Buffer.concat(chunks);
}

import { sanitizeHtml } from "@/lib/security/sanitize";

/*
 * The admin editor (Quill 2, useSemanticHTML={false}) saves every list as an
 * <ol>, marks each item with data-list="bullet" or data-list="ordered", and
 * stores nesting as class="ql-indent-N" on flat items. Browsers read that as a
 * numbered list with no nesting, so bullets showed as numbers.
 *
 * This rebuilds those lists as real nested <ul>/<ol>. It is plain string work
 * so it runs the same on the server and in the browser, and it runs before
 * sanitizeHtml, so everything it produces still goes through the sanitizer.
 */
const QUILL_LIST_RE = /<ol\b[^>]*>((?:(?!<\/?(?:ol|ul)\b)[\s\S])*?)<\/ol>/gi;
const LIST_ITEM_RE = /<li\b([^>]*)>([\s\S]*?)<\/li>/gi;
const QUILL_UI_RE = /<span\b[^>]*\bclass\s*=\s*["'][^"']*\bql-ui\b[^"']*["'][^>]*>\s*<\/span>/gi;
const MAX_INDENT = 8;

function readAttr(attrs, name) {
  const match = attrs.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i"));
  return match ? (match[1] ?? match[2] ?? "") : null;
}

function rebuildItemAttrs(attrs) {
  const style = readAttr(attrs, "style");
  const classes = (readAttr(attrs, "class") || "")
    .split(/\s+/)
    .filter((name) => name && !/^ql-indent-\d+$/.test(name));
  let out = "";
  if (classes.length) out += ` class="${classes.join(" ")}"`;
  if (style) out += ` style="${style.replace(/"/g, "&quot;")}"`;
  return out;
}

function rebuildQuillList(inner) {
  const items = [];
  let match;
  LIST_ITEM_RE.lastIndex = 0;
  while ((match = LIST_ITEM_RE.exec(inner))) {
    const attrs = match[1] || "";
    const indentClass = (readAttr(attrs, "class") || "").match(/\bql-indent-(\d+)\b/);
    items.push({
      tag: readAttr(attrs, "data-list") === "ordered" ? "ol" : "ul",
      indent: indentClass ? Math.min(MAX_INDENT, Number(indentClass[1]) || 0) : 0,
      attrs: rebuildItemAttrs(attrs),
      content: match[2].replace(QUILL_UI_RE, ""),
    });
  }
  if (!items.length) return null;

  // Each open list keeps its last <li> open so a deeper list nests inside it.
  const stack = [];
  let out = "";
  for (const item of items) {
    while (stack.length && stack[stack.length - 1].indent > item.indent) {
      out += `</li></${stack.pop().tag}>`;
    }
    const top = stack[stack.length - 1];
    if (top && top.indent === item.indent && top.tag === item.tag) {
      out += "</li>";
    } else {
      if (top && top.indent === item.indent) {
        out += `</li></${stack.pop().tag}>`;
      }
      out += `<${item.tag}>`;
      stack.push({ tag: item.tag, indent: item.indent });
    }
    out += `<li${item.attrs}>${item.content}`;
  }
  while (stack.length) out += `</li></${stack.pop().tag}>`;
  return out;
}

export function normalizeEditorLists(html) {
  const raw = String(html ?? "");
  if (!/data-list\s*=/i.test(raw)) return raw;
  return raw.replace(QUILL_LIST_RE, (whole, inner) => {
    if (!/data-list\s*=/i.test(inner)) return whole;
    return rebuildQuillList(inner) ?? whole;
  });
}

export default function SafeHtml({ html, className }) {
  if (!html) return null;
  const clean = sanitizeHtml(normalizeEditorLists(html));
  if (!clean) return null;

  return (
    <div
      className={`${className || "rich-content"} cms-rich-text`}
      dangerouslySetInnerHTML={{ __html: clean }}
      style={{ lineHeight: 1.7 }}
    />
  );
}

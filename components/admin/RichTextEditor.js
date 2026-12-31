"use client";

import InlineStyle from "@/components/common/InlineStyle";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useId, useRef } from "react";

const ReactQuill = dynamic(() => import("react-quill-new"), { ssr: false });

import "react-quill-new/dist/quill.snow.css";

const TOOLBAR_OPTIONS = [
  [{ header: [1, 2, 3, false] }],
  ["bold", "italic", "underline", "strike"],
  [{ list: "ordered" }, { list: "bullet" }],
  ["blockquote", "code-block"],
  ["link", "image"],
  [{ align: [] }],
  ["clean"],
];

/** Hover labels (title + aria-label) for every toolbar control. */
const BUTTON_LABELS = {
  bold: "Bold (Ctrl+B)",
  italic: "Italic (Ctrl+I)",
  underline: "Underline (Ctrl+U)",
  strike: "Strikethrough",
  blockquote: "Quote",
  "code-block": "Code block",
  link: "Insert link",
  image: "Insert image",
  video: "Insert video",
  clean: "Clear formatting",
};
const LIST_LABELS = { ordered: "Numbered list", bullet: "Bullet list", check: "Checklist" };
const PICKER_LABELS = { header: "Heading", align: "Text alignment" };
const PICKER_ITEM_LABELS = {
  header: { "": "Normal text", 1: "Heading 1", 2: "Heading 2", 3: "Heading 3" },
  align: { "": "Align left", center: "Align center", right: "Align right", justify: "Justify" },
};

function quillFormatOf(el) {
  const cls = Array.from(el.classList).find(
    (c) => c.startsWith("ql-") && c !== "ql-picker" && c !== "ql-active",
  );
  return cls ? cls.slice(3) : "";
}

function setLabel(el, label) {
  if (!el || !label) return;
  if (el.getAttribute("title") !== label) el.setAttribute("title", label);
  if (el.getAttribute("aria-label") !== label) el.setAttribute("aria-label", label);
}

function labelToolbar(root) {
  const toolbar = root?.querySelector?.(".ql-toolbar");
  if (!toolbar || toolbar.getAttribute("data-labelled") === "1") return;
  toolbar.setAttribute("data-labelled", "1");
  toolbar.setAttribute("role", "toolbar");
  toolbar.setAttribute("aria-label", "Text formatting");
  toolbar.querySelectorAll("button").forEach((btn) => {
    const format = quillFormatOf(btn);
    if (format === "list") {
      setLabel(btn, LIST_LABELS[btn.value] || "List");
    } else if (format === "script") {
      setLabel(btn, btn.value === "super" ? "Superscript" : "Subscript");
    } else if (format === "indent") {
      setLabel(btn, btn.value === "-1" ? "Decrease indent" : "Increase indent");
    } else {
      setLabel(btn, BUTTON_LABELS[format]);
    }
  });
  toolbar.querySelectorAll(".ql-picker").forEach((picker) => {
    const format = quillFormatOf(picker);
    setLabel(picker.querySelector(".ql-picker-label"), PICKER_LABELS[format]);
    const itemLabels = PICKER_ITEM_LABELS[format];
    if (!itemLabels) return;
    picker.querySelectorAll(".ql-picker-item").forEach((item) => {
      setLabel(item, itemLabels[item.getAttribute("data-value") || ""]);
    });
  });
}

export default function RichTextEditor({
  value,
  onChange,
  placeholder,
  textColor,
  minHeight = 250,
  onUserEdit,
}) {
  const uid = useId().replace(/:/g, "");
  const className = `ql-custom-${uid}`;
  const wrapperRef = useRef(null);

  // The toolbar is built by Quill after the dynamic import resolves, so label
  // it whenever it (re)appears.
  useEffect(() => {
    const root = wrapperRef.current;
    if (!root || typeof MutationObserver === "undefined") return undefined;
    labelToolbar(root);
    const observer = new MutationObserver(() => labelToolbar(root));
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  const modules = useMemo(
    () => ({
      toolbar: TOOLBAR_OPTIONS,
      // Tab typed a tab character, so with a keyboard nobody got out of the box. In a list it still indents.
      keyboard: { bindings: { tab: false } },
    }),
    []
  );

  const handleChange = (content, delta, source, editor) => {
    // Quill also reports "api" changes when it normalises loaded HTML; only
    // real typing/toolbar use counts as an edit for unsaved-change warnings.
    if (source === "user") onUserEdit?.();
    if (!onChange) return;
    const sanitized =
      typeof content === "string"
        ? content.replace(/&nbsp;/gi, " ").replace(/\u00A0/g, " ")
        : content;
    // An emptied box holds "<p><br></p>", which got past every "required".
    const isEmpty = typeof sanitized === "string" && /^(<p>(\s|<br\s*\/?>)?<\/p>)?$/i.test(sanitized);
    onChange(isEmpty ? "" : sanitized, delta, source, editor);
  };

  return (
    <div ref={wrapperRef} style={{ marginBottom: 16 }}>
      <InlineStyle cssText={`
        .${className} {
          min-height: ${minHeight}px;
        }
        .${className} .ql-container,
        .${className} .ql-editor {
          min-height: ${Math.max(minHeight - 42, 120)}px;
        }
        ${textColor ? `
        .${className} .ql-editor,
        .${className} .ql-editor p,
        .${className} .ql-editor span,
        .${className} .ql-editor span[style] {
          color: ${textColor} !important;
        }
        .${className} .ql-editor.ql-blank::before {
          color: ${textColor} !important;
          opacity: 0.5;
        }
        ` : ""}
      `} />
      <ReactQuill
        theme="snow"
        value={value || ""}
        onChange={handleChange}
        useSemanticHTML={false}
        modules={modules}
        placeholder={placeholder || "Write content..."}
        className={className}
        style={{ minHeight }}
      />
    </div>
  );
}

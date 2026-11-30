// Links for one Form Builder form, shared by the Form Builder list and editor.

// T1-11: every published form has its own public page at /forms/<formId>.
export function getPublicFormUrl(formId) {
  const id = String(formId || "").trim();
  if (!id) return "";
  const configured = String(process.env.NEXT_PUBLIC_SITE_URL || "").trim().replace(/\/+$/, "");
  const origin = configured || (typeof window !== "undefined" ? window.location.origin : "");
  return `${origin}/forms/${encodeURIComponent(id)}`;
}

// What "Copy shortcode" puts on the clipboard: [shortcode="contact-form"].
export function getShortcodeSnippet(shortcode) {
  const value = String(shortcode || "").trim();
  if (!value) return "";
  return `[shortcode="${value}"]`;
}

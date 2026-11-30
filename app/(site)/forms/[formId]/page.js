import { cache } from "react";
import { notFound } from "next/navigation";
import { connectDB } from "@/lib/db";
import Form from "@/models/Form";
import ComponentRenderer from "@/components/cms/ComponentRenderer";

export const dynamic = "force-dynamic";

// Shareable page for one Form Builder form (UAT T1-11): /forms/<formId>.
// Only published forms are served; drafts, archived and unknown forms answer
// with a real 404. The form itself loads and submits through the same public
// API as an embedded form (/api/public/forms/<formId>), via FormEmbed.
// This static route is more specific than app/(site)/[...slug], so the
// catch-all never sees /forms/... URLs.

// The header is fixed, so the page starts below it (--appearance-header-offset
// is the ribbon + header height, set in app/globals.css).
const PAGE_STYLE = {
  padding: "calc(var(--appearance-header-offset, 128px) + clamp(16px, 3vw, 40px)) 16px clamp(48px, 6vw, 80px)",
};
const PANEL_STYLE = {
  maxWidth: 860,
  margin: "0 auto",
  padding: "clamp(22px, 4vw, 44px)",
  background: "#fff",
  border: "1px solid rgba(29, 31, 33, 0.08)",
  borderRadius: 20,
  boxShadow: "0 18px 40px -28px rgba(29, 31, 33, 0.25)",
};

// cache(): generateMetadata and the page share one lookup per request.
const loadPublishedForm = cache(async (rawFormId) => {
  const formId = String(rawFormId || "").trim().slice(0, 100);
  if (!formId) return { form: null, unavailable: false };
  try {
    await connectDB();
    const candidates = [...new Set([formId, formId.toUpperCase()])];
    const form = await Form.findOne(
      { formId: { $in: candidates }, status: "published" },
      { _id: 0, formId: 1, name: 1 },
    ).lean();
    return { form, unavailable: false };
  } catch (error) {
    console.error("[form-page] form lookup failed:", error);
    return { form: null, unavailable: true };
  }
});

export async function generateMetadata({ params }) {
  const { form } = await loadPublishedForm(params?.formId);
  if (!form) {
    return { title: "Page not found", robots: { index: false, follow: false } };
  }
  return {
    title: form.name || "Form",
    // A form on its own is a thin page, so it is shared by link rather than
    // listed in search results.
    robots: { index: false, follow: true },
    alternates: { canonical: `/forms/${encodeURIComponent(form.formId)}` },
  };
}

export default async function PublicFormPage({ params }) {
  const { form, unavailable } = await loadPublishedForm(params?.formId);

  if (unavailable) {
    return (
      <main style={PAGE_STYLE}>
        <div style={{ textAlign: "center", padding: "2rem 0" }}>
          <h1 style={{ fontSize: 28 }}>Service temporarily unavailable</h1>
          <p style={{ color: "#666" }}>Please try again in a moment.</p>
        </div>
      </main>
    );
  }

  // Thrown before any markup is produced, so the response is a real 404.
  if (!form) notFound();

  const layout = [
    {
      instanceId: `form-page-${form.formId}`,
      baseComponent: "FormEmbed",
      order: 0,
      props: {
        mode: "formId",
        formId: form.formId,
        formEmbedTitle: form.name || "",
        // The form's name is this page's only heading.
        formEmbedHeadingTag: "h1",
      },
    },
  ];

  return (
    <main style={PAGE_STYLE}>
      <div style={PANEL_STYLE}>
        <ComponentRenderer layout={layout} />
      </div>
    </main>
  );
}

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

async function loadPublishedForm(rawFormId) {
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
}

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
      <main>
        <div style={{ textAlign: "center", padding: "2rem 0" }}>
          <h2>Service temporarily unavailable</h2>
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
      },
    },
  ];

  return (
    <main style={{ padding: "48px 0 64px" }}>
      <div style={{ maxWidth: 820, margin: "0 auto" }}>
        <ComponentRenderer layout={layout} wrapperContainer="container" />
      </div>
    </main>
  );
}

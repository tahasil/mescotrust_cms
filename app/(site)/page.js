import Link from "next/link";
import { connectDB } from "@/lib/db";
import Page from "@/models/Page";
import Component from "@/models/Component";
import ComponentRenderer from "@/components/cms/ComponentRenderer";
import { getPageSeoMetadata } from "@/lib/seo";
import { attachServerBlockData } from "@/lib/serverBlockData";
import { withoutHiddenBlocks } from "@/lib/visibleBlocks";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  return getPageSeoMetadata({
    slug: "home",
    fallbackTitle: "Home",
    fallbackDescription: "Welcome to MESCO Trust",
    fallbackCanonical: "/",
    fallbackOpenGraphUrl: "/",
  });
}

/** Home content (layout + block props) is loaded only from the pages collection. */
async function HomeContent() {
  let page = null;
  try {
    await connectDB();
    page = await Page.findOne({ slug: "home", status: "published" }).populate("layout.componentId").lean();
  } catch {
    // leave page null
  }

  if (page) {
    const layoutBlocks = withoutHiddenBlocks(page.layout);
    const baseComponents = [...new Set(layoutBlocks.map((b) => b.baseComponent || (typeof b.componentId === "object" && b.componentId?.baseComponent) || (typeof b.componentId === "string" ? b.componentId : null) || "Paragraph"))].filter(Boolean);
    const componentDocs = await Component.find({ baseComponent: { $in: baseComponents } }).lean();
    const defaultPropsByBase = {};
    for (const doc of componentDocs || []) {
      if (doc.baseComponent && doc.defaultProps && typeof doc.defaultProps === "object") {
        defaultPropsByBase[doc.baseComponent] = doc.defaultProps;
      }
    }
    const layout = layoutBlocks.map((block) => {
      const base =
        block.baseComponent ||
        (typeof block.componentId === "object" && block.componentId?.baseComponent) ||
        (typeof block.componentId === "string" ? block.componentId : null) ||
        "Paragraph";
      const defaultProps = defaultPropsByBase[base] || {};
      const mergedProps = { ...defaultProps, ...(block.props || {}) };
      return { ...block, baseComponent: base, props: mergedProps };
    });
    const layoutWithShortcodeProps = await attachServerBlockData(layout);
    return <ComponentRenderer layout={layoutWithShortcodeProps} />;
  }

  return (
    <div style={{ textAlign: "center" }}>
      <h1>Welcome</h1>
      <p style={{ marginBottom: "1.5rem" }}>Create a page with slug &quot;home&quot; in the admin to customize this page.</p>
      <Link href="/blog" style={{ color: "var(--primary-color, #1890ff)" }}>
        View blog
      </Link>
    </div>
  );
}

export default function HomePage() {
  return (
    <main>
      <HomeContent />
    </main>
  );
}

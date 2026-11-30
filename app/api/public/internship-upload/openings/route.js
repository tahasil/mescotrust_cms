import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import Page from "@/models/Page";
import { withoutHiddenBlocks } from "@/lib/visibleBlocks";
import {
  getBlockName,
  getDefaultOpeningKind,
  getOpeningsFromCareersItems,
  getPageOpeningContext,
  normalizeSavedRoles,
  OPENING_KIND_INTERNSHIP,
} from "@/lib/careers/openings";

export const dynamic = "force-dynamic";

// T3-10: the internship openings the Careers page can show alongside its jobs.
// They come from the published page that holds the internship application
// form: its Careers cards when it has a Careers section (the same list its form
// offers), otherwise the roles saved on the form section.
export async function GET() {
  try {
    await connectDB();
    const page = await Page.findOne(
      {
        status: "published",
        $or: [{ "layout.baseComponent": "InternshipUpload" }, { "layout.componentId": "InternshipUpload" }],
      },
      { slug: 1, layout: 1 },
    )
      .sort({ updatedAt: -1 })
      .lean();

    if (!page) {
      return NextResponse.json({ path: "", openings: [] }, { headers: { "Cache-Control": "no-store" } });
    }

    // Hidden blocks aren't on the page, so their openings aren't offered.
    const layout = withoutHiddenBlocks(page.layout);
    const context = getPageOpeningContext(layout);
    let openings = [];
    if (context.hasCareersSection) {
      const defaultKind = getDefaultOpeningKind(context);
      const seen = new Set();
      for (const block of layout) {
        if (getBlockName(block) !== "Careers") continue;
        for (const opening of getOpeningsFromCareersItems(block?.props?.careersItems, defaultKind)) {
          if (opening.kind !== OPENING_KIND_INTERNSHIP) continue;
          const key = opening.title.toLowerCase();
          if (seen.has(key)) continue;
          seen.add(key);
          openings.push(opening);
        }
      }
    } else {
      const formBlock = layout.find((block) => getBlockName(block) === "InternshipUpload");
      const props = formBlock?.props || {};
      openings = normalizeSavedRoles(props.internshipUploadRoles ?? props.internshipUploadRolesText).map((title) => ({
        title,
        kind: OPENING_KIND_INTERNSHIP,
        department: "",
        location: "",
        type: "",
      }));
    }

    const slug = String(page.slug || "").replace(/^\/+|\/+$/g, "");
    return NextResponse.json(
      { path: slug && slug !== "home" ? `/${slug}` : "/", openings },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json({ path: "", openings: [] }, { status: 500 });
  }
}

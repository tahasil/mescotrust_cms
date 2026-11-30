import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { requireAuth } from "@/lib/apiAuth";
import { connectDB } from "@/lib/db";
import Page from "@/models/Page";
import PageSlugRedirect from "@/models/PageSlugRedirect";
import { normalizeSlug } from "@/lib/slug";
import { syncMediaUsageForPage } from "@/lib/media/usageTracker";

const MAX_ATTEMPTS = 100;

/**
 * POST /api/admin/pages/[id]/duplicate (pages.create)
 *
 * Saves a draft copy of a page: same blocks, SEO text and locale, title
 * "<title> (copy)", slug "<slug>-copy" (then -copy-2, -copy-3...). A slug that
 * is the source of a redirect counts as taken, so the copy never hijacks an old
 * address. The copy isn't added to any menu, so menu sync isn't needed.
 */
export async function POST(req, { params }) {
  const session = await requireAuth(req);
  if (session instanceof NextResponse) return session;

  try {
    const id = params.id;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
    }

    await connectDB();
    const source = await Page.findById(id).lean();
    if (!source) return NextResponse.json({ error: "Not found" }, { status: 404 });

    let slug = "";
    for (let n = 1; n <= MAX_ATTEMPTS; n += 1) {
      const candidate = normalizeSlug(`${source.slug}-copy${n > 1 ? `-${n}` : ""}`);
      if (!candidate.valid) {
        return NextResponse.json(
          { error: `Couldn't copy: ${candidate.error}. Shorten this page's address, then copy it again.` },
          { status: 400 },
        );
      }
      const [pageTaken, redirectTaken] = await Promise.all([
        Page.exists({ slug: candidate.slug }),
        PageSlugRedirect.exists({ from: candidate.slug }),
      ]);
      if (!pageTaken && !redirectTaken) {
        slug = candidate.slug;
        break;
      }
    }
    if (!slug) {
      return NextResponse.json(
        { error: "Couldn't find a free address for the copy. Rename some of the older copies first." },
        { status: 409 },
      );
    }

    const meta = source.meta && typeof source.meta === "object" ? { ...source.meta } : {};
    const layout = Array.isArray(source.layout) ? source.layout : [];

    let page;
    try {
      page = await Page.create({
        title: `${source.title} (copy)`,
        slug,
        status: "draft",
        layout,
        meta,
        ...(source.locale && { locale: source.locale }),
        createdBy: session.email || "",
        updatedBy: session.email || "",
      });
    } catch (err) {
      if (err?.code === 11000) {
        return NextResponse.json(
          { error: "Another page took that address a moment ago. Try again." },
          { status: 409 },
        );
      }
      throw err;
    }

    await syncMediaUsageForPage(page);
    return NextResponse.json(page);
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { findPublicEventBySlug, queryPublicEvents } from "@/lib/events/publicEventsQuery";

function withCache(body, maxAge = 60) {
  return NextResponse.json(body, {
    headers: {
      "Cache-Control":
        maxAge > 0
          ? `public, max-age=${maxAge}, stale-while-revalidate=${maxAge}`
          : "no-store",
    },
  });
}

/**
 * Public events API.
 * GET /api/events — paginated list (published + active by default)
 * GET /api/events?slug=my-event — single published event
 *
 * Query: page, limit, search, sort=upcoming|recent|grouped, locale,
 * featured=true|false, visibility=active|live|past|all, fields=sidebar.
 * The list query lives in lib/events/publicEventsQuery.js.
 */
export async function GET(req) {
  try {
    const { searchParams } = new URL(req.url);
    const slug = searchParams.get("slug")?.trim();

    await connectDB();

    if (slug) {
      const doc = await findPublicEventBySlug(slug);
      if (!doc) return NextResponse.json({ error: "Not found" }, { status: 404 });
      return withCache(doc);
    }

    // Featured feeds are kept dynamic so admin changes appear on the next fetch.
    const { featured, result } = await queryPublicEvents(searchParams);
    return withCache(result, featured !== null ? 0 : 60);
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

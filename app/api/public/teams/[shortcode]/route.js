import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { loadPublicTeam } from "@/lib/teams/publicTeams";

export const dynamic = "force-dynamic";

export async function GET(req, { params }) {
  const shortcodeParam = String(params?.shortcode || "").trim().toLowerCase();
  if (!shortcodeParam) {
    return NextResponse.json({ error: "Shortcode is required" }, { status: 400 });
  }

  try {
    await connectDB();
    const team = await loadPublicTeam(shortcodeParam);
    if (!team) {
      return NextResponse.json({ error: `Team with shortcode "${shortcodeParam}" not found` }, { status: 404 });
    }
    return NextResponse.json(team, {
      headers: { "Cache-Control": "no-store, no-cache, must-revalidate" },
    });
  } catch (err) {
    console.error("[Public Team API error]:", err);
    return NextResponse.json({ error: err.message || "Failed to load team" }, { status: 500 });
  }
}

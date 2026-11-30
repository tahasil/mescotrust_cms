import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { loadPublicTestimonial } from "@/lib/testimonials/publicTestimonials";

export const dynamic = "force-dynamic";

export async function GET(req, { params }) {
  const shortcodeParam = String(params?.shortcode || "").trim().toLowerCase();
  if (!shortcodeParam) {
    return NextResponse.json({ error: "Shortcode is required" }, { status: 400 });
  }

  try {
    await connectDB();
    // Same lookup as the server render (missing and archived both count as not found).
    const testimonial = await loadPublicTestimonial(shortcodeParam);
    if (!testimonial) {
      return NextResponse.json(
        { error: `Testimonial with shortcode "${shortcodeParam}" not found` },
        { status: 404 },
      );
    }
    return NextResponse.json(testimonial, {
      headers: { "Cache-Control": "no-store, no-cache, must-revalidate" },
    });
  } catch (err) {
    console.error("[Public Testimonial API error]:", err);
    return NextResponse.json({ error: "Failed to load testimonial" }, { status: 500 });
  }
}

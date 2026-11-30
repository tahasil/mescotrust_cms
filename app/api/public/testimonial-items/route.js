import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { loadTestimonialPool } from "@/lib/testimonials/publicTestimonials";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await connectDB();
    const items = await loadTestimonialPool();
    return NextResponse.json(
      { items },
      {
        headers: { "Cache-Control": "no-store, no-cache, must-revalidate" },
      },
    );
  } catch (err) {
    console.error("[Public Testimonial Items API error]:", err);
    return NextResponse.json(
      { error: err.message || "Failed to load testimonial items" },
      { status: 500 },
    );
  }
}

import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { loadPublicGallery } from "@/lib/galleries/publicGallery";

export const dynamic = "force-dynamic";

export async function GET(req, { params }) {
  try {
    await connectDB();
    const gallery = await loadPublicGallery(params?.slugOrShortcode);
    if (!gallery) return NextResponse.json({ error: "Gallery not found" }, { status: 404 });
    return NextResponse.json(gallery, {
      headers: { "Cache-Control": "no-store, no-cache, must-revalidate" },
    });
  } catch (err) {
    console.error("[Public Gallery API error]:", err);
    return NextResponse.json({ error: "Failed to load gallery" }, { status: 500 });
  }
}

import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { latestImagesSource, loadLatestImages } from "@/lib/galleries/latestImages";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(req) {
  const source = latestImagesSource(new URL(req.url).searchParams.get("source"));
  try {
    await connectDB();
    return NextResponse.json(
      { images: await loadLatestImages(source), source },
      {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
          Pragma: "no-cache",
          Expires: "0",
        },
      },
    );
  } catch (error) {
    console.error("[LatestImageGallery] Failed to load gallery images:", error);
    return NextResponse.json({ images: [] }, { status: 200 });
  }
}

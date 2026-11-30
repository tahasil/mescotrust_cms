import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { loadPublicFaqs } from "@/lib/faqs/publicFaqs";

export const dynamic = "force-dynamic";

export async function GET(req) {
  try {
    await connectDB();
    const { searchParams } = new URL(req.url);
    const { faqs, categories } = await loadPublicFaqs({
      category: searchParams.get("category") || "",
      search: searchParams.get("search") || "",
      limit: parseInt(searchParams.get("limit") || "100", 10),
    });
    return NextResponse.json({ faqs, categories, total: faqs.length });
  } catch (error) {
    console.error("[api/public/faqs] GET error:", error);
    return NextResponse.json({ error: "Failed to fetch FAQs", faqs: [], categories: [] }, { status: 500 });
  }
}

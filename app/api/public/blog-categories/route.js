import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { listBlogCategories } from "@/lib/blogs/publicBlogs";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await connectDB();
    return NextResponse.json(await listBlogCategories());
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

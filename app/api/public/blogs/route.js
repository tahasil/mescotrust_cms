import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { queryPublicBlogs } from "@/lib/blogs/publicBlogs";

function withCache(body, maxAge = 60) {
  return NextResponse.json(body, {
    headers: {
      "Cache-Control": `public, max-age=${maxAge}, stale-while-revalidate=${maxAge}`,
    },
  });
}

export async function GET(req) {
  try {
    const { searchParams } = new URL(req.url);
    await connectDB();
    // The list query lives in lib/blogs/publicBlogs.js.
    return withCache(await queryPublicBlogs(searchParams));
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/apiAuth";
import { connectDB } from "@/lib/db";
import Subscriber from "@/models/Subscriber";

export async function GET(req) {
  const session = await requireAuth(req);
  if (session instanceof NextResponse) return session;

  try {
    const { searchParams } = new URL(req.url);
    const page = Math.max(1, Number(searchParams.get("page")) || 1);
    const limit = Math.min(100, Math.max(1, Number(searchParams.get("limit")) || 50));
    const status = searchParams.get("status") || "";
    const search = (searchParams.get("search") || "").trim();

    await connectDB();

    const filter = {};
    if (status && ["active", "unsubscribed"].includes(status)) {
      filter.status = status;
    }
    if (search) {
      filter.email = { $regex: search, $options: "i" };
    }

    const [items, total] = await Promise.all([
      Subscriber.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Subscriber.countDocuments(filter),
    ]);

    return NextResponse.json({
      items,
      total,
      page,
      totalPages: Math.ceil(total / limit),
    });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

// Submission records are kept permanently (UAT ADM-05 / T3-17), so this
// endpoint refuses to delete. Someone who asks to be taken off the list is set to
// Unsubscribed instead (PUT /api/admin/subscribers/<id>).
export async function DELETE(req) {
  const session = await requireAuth(req);
  if (session instanceof NextResponse) return session;
  return NextResponse.json(
    {
      error: "Deleting a subscriber is not allowed. Submission records are kept permanently.",
      code: "SUBMISSION_DELETE_DISABLED",
    },
    { status: 405, headers: { Allow: "GET" } },
  );
}

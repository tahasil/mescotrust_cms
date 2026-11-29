import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/apiAuth";
import { connectDB } from "@/lib/db";
import AlumniReply from "@/models/AlumniReply";
import { REPLY_STATUSES, cleanLine, escapeRegex } from "@/lib/alumni/alumniRules";
import { toAdminReply } from "@/lib/alumni/alumniAdmin";

export const dynamic = "force-dynamic";

export async function GET(req) {
  const session = await requireAuth(req);
  if (session instanceof NextResponse) return session;

  try {
    const params = Object.fromEntries(new URL(req.url).searchParams);
    const page = Math.max(1, parseInt(params.page || "1", 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(params.pageSize || "20", 10) || 20));
    const filter = {};
    if (REPLY_STATUSES.includes(params.status)) filter.status = params.status;
    const q = cleanLine(params.q, 80);
    if (q) {
      const regex = new RegExp(escapeRegex(q), "i");
      filter.$or = [{ body: regex }, { authorName: regex }];
    }

    await connectDB();
    const [total, docs, statusCounts] = await Promise.all([
      AlumniReply.countDocuments(filter),
      AlumniReply.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .populate("authorProfile", "fullName email")
        .populate("post", "title type status")
        .lean(),
      AlumniReply.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
    ]);
    const counts = Object.fromEntries(REPLY_STATUSES.map((status) => [status, 0]));
    for (const row of statusCounts) if (row?._id in counts) counts[row._id] = row.count;

    return NextResponse.json({ items: docs.map(toAdminReply), total, page, pageSize, counts });
  } catch (err) {
    console.error("[admin/alumni] replies list failed:", err?.message || err);
    return NextResponse.json({ error: "Failed to load alumni replies" }, { status: 500 });
  }
}

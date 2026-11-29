import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/apiAuth";
import { connectDB } from "@/lib/db";
import AlumniReply from "@/models/AlumniReply";
import { isValidObjectId } from "@/lib/alumni/alumniRules";
import { recountReplies, toAdminReply } from "@/lib/alumni/alumniAdmin";
import { readJsonBody } from "@/lib/alumni/alumniServer";

export const dynamic = "force-dynamic";

function notFound() {
  return NextResponse.json({ error: "Reply not found" }, { status: 404 });
}

/** Body: `{ status: "published" | "hidden" }`. */
export async function PUT(req, { params }) {
  const session = await requireAuth(req);
  if (session instanceof NextResponse) return session;
  if (!isValidObjectId(params?.id)) return notFound();
  try {
    const body = await readJsonBody(req);
    if (!["published", "hidden"].includes(body.status)) {
      return NextResponse.json({ error: "Choose show or hide." }, { status: 400 });
    }
    await connectDB();
    const saved = await AlumniReply.findByIdAndUpdate(params.id, { $set: { status: body.status } }, { new: true })
      .populate("authorProfile", "fullName email")
      .populate("post", "title type status")
      .lean();
    if (!saved) return notFound();
    await recountReplies(saved.post?._id || saved.post);
    return NextResponse.json({ item: toAdminReply(saved) });
  } catch (err) {
    console.error("[admin/alumni] reply update failed:", err?.message || err);
    return NextResponse.json({ error: "Failed to update reply" }, { status: 500 });
  }
}

export async function DELETE(req, { params }) {
  const session = await requireAuth(req);
  if (session instanceof NextResponse) return session;
  if (!isValidObjectId(params?.id)) return notFound();
  try {
    await connectDB();
    const reply = await AlumniReply.findByIdAndDelete(params.id).lean();
    if (!reply) return notFound();
    await recountReplies(reply.post);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[admin/alumni] reply delete failed:", err?.message || err);
    return NextResponse.json({ error: "Failed to delete reply" }, { status: 500 });
  }
}

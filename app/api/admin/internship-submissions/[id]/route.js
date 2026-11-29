import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/apiAuth";
import { connectDB } from "@/lib/db";
import InternshipSubmission from "@/models/InternshipSubmission";

export const dynamic = "force-dynamic";

export async function GET(req, { params }) {
  const session = await requireAuth(req);
  if (session instanceof NextResponse) return session;

  try {
    const { id } = params;
    await connectDB();
    const submission = await InternshipSubmission.findById(id).lean();
    if (!submission) {
      return NextResponse.json({ error: "Submission not found" }, { status: 404 });
    }
    return NextResponse.json(submission);
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function PATCH(req, { params }) {
  const session = await requireAuth(req);
  if (session instanceof NextResponse) return session;

  try {
    const { id } = params;
    const body = await req.json();
    await connectDB();

    const updateFields = {};
    if (typeof body.isRead === "boolean") updateFields.isRead = body.isRead;
    if (body.status && ["new", "reviewed", "shortlisted", "rejected", "archived"].includes(body.status)) {
      updateFields.status = body.status;
    }

    const updated = await InternshipSubmission.findByIdAndUpdate(
      id,
      { $set: updateFields },
      { new: true },
    ).lean();

    if (!updated) {
      return NextResponse.json({ error: "Submission not found" }, { status: 404 });
    }

    return NextResponse.json({ success: true, submission: updated });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

// Submission records are kept permanently (UAT ADM-05 / T3-17), so this
// endpoint refuses to delete.
export async function DELETE(req) {
  const session = await requireAuth(req);
  if (session instanceof NextResponse) return session;
  return NextResponse.json(
    {
      error: "Deleting a internship application is not allowed. Submission records are kept permanently.",
      code: "SUBMISSION_DELETE_DISABLED",
    },
    { status: 405, headers: { Allow: "GET, PATCH" } },
  );
}

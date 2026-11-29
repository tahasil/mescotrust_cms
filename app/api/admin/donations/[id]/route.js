import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { requireAuth } from "@/lib/apiAuth";
import { connectDB } from "@/lib/db";
import DonateNowSubmission from "@/models/DonateNowSubmission";

export async function GET(req, { params }) {
  const session = await requireAuth(req);
  if (session instanceof NextResponse) return session;

  try {
    const id = params.id;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
    }
    await connectDB();
    const donation = await DonateNowSubmission.findOne({
      _id: id,
      isDeleted: { $ne: true },
    }).lean();
    if (!donation) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json(donation);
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
      error: "Deleting a donation is not allowed. Submission records are kept permanently.",
      code: "SUBMISSION_DELETE_DISABLED",
    },
    { status: 405, headers: { Allow: "GET" } },
  );
}

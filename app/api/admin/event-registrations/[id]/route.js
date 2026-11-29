import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { requireAuth } from "@/lib/apiAuth";
import { connectDB } from "@/lib/db";
import EventRegistration from "@/models/EventRegistration";

const ALLOWED_STATUSES = ["new", "confirmed", "waitlisted", "cancelled"];

export async function GET(req, { params }) {
  const session = await requireAuth(req);
  if (session instanceof NextResponse) return session;

  try {
    const id = params.id;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
    }
    await connectDB();
    const doc = await EventRegistration.findById(id).lean();
    if (!doc) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json(doc);
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function PATCH(req, { params }) {
  const session = await requireAuth(req);
  if (session instanceof NextResponse) return session;

  try {
    const id = params.id;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
    }
    const body = await req.json();
    const update = {};
    if (body.isRead !== undefined) update.isRead = body.isRead === true;
    if (body.status !== undefined) {
      if (!ALLOWED_STATUSES.includes(body.status)) {
        return NextResponse.json(
          { error: `Status must be one of ${ALLOWED_STATUSES.join(", ")}` },
          { status: 400 },
        );
      }
      update.status = body.status;
    }
    if (Object.keys(update).length === 0) {
      return NextResponse.json({ error: "No fields to update" }, { status: 400 });
    }

    await connectDB();
    const doc = await EventRegistration.findByIdAndUpdate(id, update, { new: true });
    if (!doc) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json(doc);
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
      error: "Deleting a event registration is not allowed. Submission records are kept permanently.",
      code: "SUBMISSION_DELETE_DISABLED",
    },
    { status: 405, headers: { Allow: "GET, PATCH" } },
  );
}

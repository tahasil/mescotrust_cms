import { NextResponse } from "next/server";
import { isValidObjectId } from "mongoose";
import { requireAuth } from "@/lib/apiAuth";
import { connectDB } from "@/lib/db";
import Subscriber from "@/models/Subscriber";

const STATUSES = ["active", "unsubscribed"];

/** Take someone off the newsletter list when they ask, or put them back after a mistake. The record itself stays. */
export async function PUT(req, { params }) {
  const session = await requireAuth(req);
  if (session instanceof NextResponse) return session;

  try {
    const { status } = await req.json();
    if (!isValidObjectId(params.id)) return NextResponse.json({ error: "Subscriber not found" }, { status: 404 });
    if (!STATUSES.includes(status)) return NextResponse.json({ error: "Choose Active or Unsubscribed" }, { status: 400 });

    await connectDB();
    const subscriber = await Subscriber.findByIdAndUpdate(params.id, { $set: { status } }, { new: true }).lean();
    if (!subscriber) return NextResponse.json({ error: "Subscriber not found" }, { status: 404 });
    return NextResponse.json(subscriber);
  } catch {
    return NextResponse.json({ error: "Could not change the subscriber" }, { status: 500 });
  }
}

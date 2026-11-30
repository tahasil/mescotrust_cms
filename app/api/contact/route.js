import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import ContactSubmission from "@/models/ContactSubmission";
import { sendContactNotification, sendContactAutoReply } from "@/lib/email";
import { createRateLimiter, getClientIp } from "@/lib/rateLimit";

const checkRateLimit = createRateLimiter({ windowMs: 60_000, max: 5 });

export async function POST(req) {
  const clientId = getClientIp(req);
  if (!checkRateLimit(clientId)) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  try {
    const body = await req.json();
    const name = String(body?.name ?? "").trim();
    const email = String(body?.email ?? "").trim();
    const message = String(body?.message ?? "").trim();

    if (!name || !email || !message) {
      return NextResponse.json({ error: "Name, email, and message are required" }, { status: 400 });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: "Invalid email" }, { status: 400 });
    }

    await connectDB();
    // Plain short strings only: the source decides which admin list the
    // message lands in (lib/contacts/submissionType.js).
    const text = (value, max) => (typeof value === "string" ? value.trim().slice(0, max) : "");
    const submission = await ContactSubmission.create({
      payload: { name, email, message },
      page: text(body.page, 300),
      source: text(body.source, 60),
    });

    try {
      await sendContactNotification(submission);
      await sendContactAutoReply(submission);
    } catch (e) {
      console.error("Email send failed:", e);
    }

    return NextResponse.json({ success: true, id: submission._id }, { status: 201 });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

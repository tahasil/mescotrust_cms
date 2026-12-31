import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import ContactSubmission from "@/models/ContactSubmission";
import { sendContactNotification } from "@/lib/email";
import { hasWords, isValidPersonName, WORDS_ERROR } from "@/lib/formValidation";
import { createRateLimiter, getClientIp } from "@/lib/rateLimit";

/**
 * POST /api/public/feedback — the footer "Feedback" form (BRD: footer feedback
 * option). Saved as a Contact message with source "footer-feedback", so it
 * lands in Admin > Contact messages.
 */
export const dynamic = "force-dynamic";

const checkRateLimit = createRateLimiter({ windowMs: 10 * 60_000, max: 5 });
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const clean = (value, max) => String(value ?? "").trim().slice(0, max);

export async function POST(req) {
  if (!checkRateLimit(getClientIp(req))) {
    return NextResponse.json({ error: "Too many messages. Please try again in a few minutes." }, { status: 429 });
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  // Bots fill every field; people never see this one. Pretend it worked.
  if (clean(body?.website, 200)) return NextResponse.json({ success: true }, { status: 201 });

  const message = clean(body?.message, 2000);
  const name = clean(body?.name, 120);
  const email = clean(body?.email, 200).toLowerCase();
  const page = clean(body?.page, 300);

  if (message.length < 2) {
    return NextResponse.json({ error: "Please write your feedback first." }, { status: 400 });
  }
  if (!hasWords(message)) {
    return NextResponse.json({ error: WORDS_ERROR }, { status: 400 });
  }
  if (name && !isValidPersonName(name)) {
    return NextResponse.json({ error: "Please enter your name without numbers or symbols" }, { status: 400 });
  }
  if (email && !EMAIL.test(email)) {
    return NextResponse.json({ error: "That email address doesn't look right." }, { status: 400 });
  }

  try {
    await connectDB();
    const submission = await ContactSubmission.create({
      payload: { name: name || "Website visitor", email, subject: "Website feedback", message },
      page: page.startsWith("/") ? page : "",
      source: "footer-feedback",
    });
    try {
      await sendContactNotification(submission);
    } catch (err) {
      console.error("[feedback] notification failed:", err?.message || err);
    }
    return NextResponse.json({ success: true }, { status: 201 });
  } catch (err) {
    console.error("[feedback] save failed:", err?.message || err);
    return NextResponse.json({ error: "Sorry, we couldn't send that. Please try again." }, { status: 500 });
  }
}

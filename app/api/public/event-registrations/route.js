import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import EventRegistration from "@/models/EventRegistration";
import Event from "@/models/Event";
import { applicationsClosed } from "@/lib/events/applications";
import ThemeConfig from "@/models/ThemeConfig";
import { sendEventRegistrationAck } from "@/lib/email";
import { createRateLimiter, getClientIp } from "@/lib/rateLimit";
import { isValidPhoneNumber, PHONE_ERROR } from "@/lib/formValidation";

// Per-IP rate limit so the public endpoint can't be flooded
const checkRateLimit = createRateLimiter({ windowMs: 60_000, max: 5 });

export async function POST(req) {
  const clientId = getClientIp(req);
  if (!checkRateLimit(clientId)) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  try {
    const body = await req.json();

    // Honeypot — silent reject if a hidden field was filled
    if (typeof body.website === "string" && body.website.trim() !== "") {
      return NextResponse.json({ success: true, id: null }, { status: 201 });
    }

    const eventTitle = (body.eventTitle || "").trim();
    const eventDate = (body.eventDate || "").trim();
    const eventId = (body.eventId || "").trim();
    const eventSlug = (body.eventSlug || "").trim().toLowerCase();

    const name = (body.name || "").trim();
    const email = (body.email || "").trim();
    const phone = (body.phone || "").trim();
    const school = (body.school || "").trim();
    const classOrYear = (body.classOrYear || "").trim();
    const message = (body.message || "").trim();

    if (!eventTitle) {
      return NextResponse.json({ error: "Event title is required" }, { status: 400 });
    }
    if (!name || !email) {
      return NextResponse.json(
        { error: "Name and email are required" },
        { status: 400 },
      );
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: "Invalid email" }, { status: 400 });
    }
    if (phone && !isValidPhoneNumber(phone)) {
      return NextResponse.json({ error: PHONE_ERROR }, { status: 400 });
    }

    await connectDB();

    // Student events: once the application deadline passes, the form is
    // refused here too, not only hidden on the event page.
    // The form gets eventId/eventSlug from its link, so this only covers
    // registrations made through the site's own form; an external
    // registration link isn't controlled by the site.
    // The event is found by its id, else its slug, else its exact title (the
    // newest one), so a made-up id doesn't skip the check.
    const lookups = [
      /^[a-f0-9]{24}$/i.test(eventId) ? { _id: eventId } : null,
      eventSlug ? { slug: eventSlug } : null,
      { title: eventTitle },
    ].filter(Boolean);
    let event = null;
    for (const lookup of lookups) {
      event = await Event.findOne({ ...lookup, status: "published" })
        .sort({ startDate: -1, createdAt: -1 })
        .select("applicationDeadline rsvpEnabled")
        .lean();
      if (event) break;
    }
    if (event && applicationsClosed(event)) {
      return NextResponse.json({ error: "Applications for this event have closed." }, { status: 400 });
    }

    const registration = await EventRegistration.create({
      eventTitle,
      eventDate,
      eventId,
      eventSlug,
      payload: { name, email, phone, school, classOrYear, message },
      page: (body.page || "").trim(),
      source: (body.source || "EventRegistrationForm").trim(),
    });

    // Best-effort acknowledgement email — never blocks the response
    try {
      const theme = await ThemeConfig.findOne({}).lean();
      const orgInfo = theme
        ? {
            siteTitle: theme.siteTitle,
            footerEmail: theme.footerEmail,
            footerPhone: theme.footerPhone,
            footerAddress: theme.footerAddress,
            logoLightUrl: theme.logoLightUrl,
            logoImageUrl: theme.logoImageUrl,
          }
        : {};
      await sendEventRegistrationAck(registration.toObject(), orgInfo);
    } catch (e) {
      console.error("[EventRegistration] Email send failed:", e?.message || e);
    }

    return NextResponse.json(
      { success: true, id: registration._id },
      { status: 201 },
    );
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

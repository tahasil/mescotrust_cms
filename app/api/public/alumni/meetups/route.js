import { connectDB } from "@/lib/db";
import AlumniPost from "@/models/AlumniPost";
import Event from "@/models/Event";
import { canViewPostType, escapeRegex, getBoardFilter, toPublicPost } from "@/lib/alumni/alumniRules";
import { AUTHOR_FIELDS } from "@/lib/alumni/alumniQueries";
import { alumniUnavailable, getAlumniViewer, jsonNoStore, loadAlumniSettings } from "@/lib/alumni/alumniServer";

export const dynamic = "force-dynamic";

/**
 * Upcoming meetups: MESCO events carrying the alumni tag (they keep their
 * own page, RSVP and calendar file) plus meetups posted by members.
 */
export async function GET(req) {
  try {
    const [settings, { viewer }] = await Promise.all([loadAlumniSettings(), getAlumniViewer(req)]);
    if (!canViewPostType("meetup", settings, viewer)) {
      return jsonNoStore({ restricted: true, signedIn: viewer.signedIn, events: [], posts: [] });
    }

    const now = new Date();
    const startOfToday = new Date(now);
    startOfToday.setHours(0, 0, 0, 0);

    await connectDB();
    const [events, posts] = await Promise.all([
      Event.find({
        status: "published",
        tags: { $regex: new RegExp(`^${escapeRegex(settings.meetupEventTag)}$`, "i") },
        $or: [{ startDate: { $gte: startOfToday } }, { endDate: { $gte: startOfToday } }],
      })
        .select("title slug startDate endDate time location isOnline featuredImageDesktop rsvpEnabled description")
        .sort({ startDate: 1 })
        .limit(20)
        .lean(),
      AlumniPost.find(getBoardFilter("meetup", now))
        .sort({ "meetup.startsAt": 1 })
        .limit(30)
        .populate("authorProfile", AUTHOR_FIELDS)
        .lean(),
    ]);

    return jsonNoStore({
      restricted: false,
      events: events.map((event) => ({
        slug: String(event.slug || ""),
        title: String(event.title || ""),
        startDate: event.startDate || null,
        endDate: event.endDate || null,
        time: String(event.time || ""),
        location: event.isOnline ? "Online" : String(event.location || ""),
        imageUrl: String(event.featuredImageDesktop || ""),
        rsvpEnabled: event.rsvpEnabled === true,
        description: String(event.description || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 200),
      })),
      posts: posts.map((post) => toPublicPost(post, { includeBody: false })),
    });
  } catch (err) {
    return alumniUnavailable(err?.message || err);
  }
}

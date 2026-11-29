import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/apiAuth";
import { connectDB } from "@/lib/db";
import AlumniPost from "@/models/AlumniPost";
import AlumniProfile from "@/models/AlumniProfile";
import AlumniReply from "@/models/AlumniReply";
import {
  LIMITS,
  cleanLine,
  cleanText,
  isValidEmail,
  isValidObjectId,
  normalizeEmail,
  normalizeProfileInput,
} from "@/lib/alumni/alumniRules";
import { adminEmailOf, recountReplies, toAdminProfile } from "@/lib/alumni/alumniAdmin";
import {
  deleteAlumniImage,
  firstError,
  getAlumniLinks,
  loadAlumniSettings,
  readJsonBody,
  sendAlumniNotice,
} from "@/lib/alumni/alumniServer";

export const dynamic = "force-dynamic";

const ACTIONS = ["approve", "reject", "archive"];

function notFound() {
  return NextResponse.json({ error: "Alumni member not found" }, { status: 404 });
}

export async function GET(req, { params }) {
  const session = await requireAuth(req);
  if (session instanceof NextResponse) return session;
  if (!isValidObjectId(params?.id)) return notFound();
  try {
    await connectDB();
    const doc = await AlumniProfile.findById(params.id).lean();
    if (!doc) return notFound();
    const postCount = await AlumniPost.countDocuments({ authorProfile: doc._id });
    return NextResponse.json({ item: { ...toAdminProfile(doc), postCount } });
  } catch (err) {
    console.error("[admin/alumni] profile read failed:", err?.message || err);
    return NextResponse.json({ error: "Failed to load alumni member" }, { status: 500 });
  }
}

/**
 * Body: `{ action?, reason?, fields?, featured?, featuredQuote?, featuredOrder?, adminNotes? }`.
 * `action` is approve, reject or archive. The member is emailed when they are
 * approved or not approved from a waiting state; archiving is silent.
 */
export async function PUT(req, { params }) {
  const session = await requireAuth(req);
  if (session instanceof NextResponse) return session;
  if (!isValidObjectId(params?.id)) return notFound();

  try {
    const body = await readJsonBody(req);
    await connectDB();
    const [settings, current] = await Promise.all([
      loadAlumniSettings(),
      AlumniProfile.findById(params.id).lean(),
    ]);
    if (!current) return notFound();

    const set = {};

    if (body.fields && typeof body.fields === "object") {
      // Edits are laid over the saved record, so a field the form leaves out
      // (a privacy choice, the phone) keeps its value instead of resetting.
      // Consent was recorded when the member joined; an admin edit doesn't redo it.
      const { value, errors } = normalizeProfileInput({ ...current, ...body.fields, consent: true }, settings);
      if (Object.keys(errors).length) {
        return NextResponse.json({ error: firstError(errors), fieldErrors: errors }, { status: 400 });
      }
      Object.assign(set, value);
      const email = normalizeEmail(body.fields.email);
      if (email && email !== current.email) {
        if (!isValidEmail(email)) {
          return NextResponse.json({ error: "Enter a valid email.", fieldErrors: { email: "Enter a valid email." } }, { status: 400 });
        }
        if (await AlumniProfile.exists({ email, _id: { $ne: current._id } })) {
          return NextResponse.json(
            { error: "Another member already uses this email.", fieldErrors: { email: "Another member already uses this email." } },
            { status: 400 },
          );
        }
        set.email = email;
      }
    }
    if (typeof body.featured === "boolean") set.featured = body.featured;
    if (body.featuredQuote !== undefined) set.featuredQuote = cleanText(body.featuredQuote, LIMITS.featuredQuote);
    if (body.featuredOrder !== undefined) {
      const order = Number(body.featuredOrder);
      set.featuredOrder = Number.isFinite(order) ? Math.max(0, Math.min(9999, Math.round(order))) : 0;
    }
    if (body.adminNotes !== undefined) set.adminNotes = cleanText(body.adminNotes, LIMITS.adminNotes);

    const action = ACTIONS.includes(body.action) ? body.action : "";
    let email = null;
    if (action) {
      const reviewer = adminEmailOf(session);
      set.reviewedAt = new Date();
      set.reviewedBy = reviewer;
      if (action === "approve") {
        set.status = "approved";
        set.rejectionReason = "";
        if (current.status === "pending" || current.status === "rejected") email = "member_approved";
      } else if (action === "reject") {
        set.status = "rejected";
        set.rejectionReason = cleanText(body.reason, LIMITS.reason);
        set.featured = false;
        if (current.status !== "rejected") email = "member_rejected";
      } else {
        set.status = "archived";
        set.featured = false;
      }
    }

    if (!Object.keys(set).length) {
      return NextResponse.json({ error: "Nothing to change." }, { status: 400 });
    }

    const saved = await AlumniProfile.findByIdAndUpdate(current._id, { $set: set }, { new: true }).lean();

    let emailed = false;
    if (email) {
      const links = await getAlumniLinks(settings);
      const result = await sendAlumniNotice({
        to: saved.email,
        kind: email,
        name: saved.fullName,
        reason: saved.rejectionReason,
        portalUrl: links.portalUrl,
        accountUrl: links.accountUrl,
      });
      emailed = result?.delivered === true;
    }

    return NextResponse.json({ item: toAdminProfile(saved), emailed, emailKind: email || "" });
  } catch (err) {
    console.error("[admin/alumni] profile update failed:", err?.message || err);
    return NextResponse.json({ error: "Failed to update alumni member" }, { status: 500 });
  }
}

/**
 * Permanent delete, for someone who asks to be removed. Only archived
 * members can be deleted, so a click in the list can never wipe an active
 * member. Removes their photo, their posts (and the replies on them) and
 * their replies elsewhere.
 */
export async function DELETE(req, { params }) {
  const session = await requireAuth(req);
  if (session instanceof NextResponse) return session;
  if (!isValidObjectId(params?.id)) return notFound();

  try {
    await connectDB();
    const profile = await AlumniProfile.findById(params.id).lean();
    if (!profile) return notFound();
    if (profile.status !== "archived") {
      return NextResponse.json(
        { error: "Archive this member first. Only archived members can be deleted permanently.", code: "ARCHIVE_FIRST" },
        { status: 409 },
      );
    }

    const posts = await AlumniPost.find({ authorProfile: profile._id }).select("_id image").lean();
    const postIds = posts.map((post) => post._id);
    const repliesElsewhere = await AlumniReply.find({ authorProfile: profile._id, post: { $nin: postIds } })
      .select("post")
      .lean();

    await AlumniReply.deleteMany({ $or: [{ authorProfile: profile._id }, { post: { $in: postIds } }] });
    await AlumniPost.deleteMany({ _id: { $in: postIds } });
    await AlumniProfile.deleteOne({ _id: profile._id });
    await recountReplies(repliesElsewhere.map((reply) => reply.post));
    await Promise.all([deleteAlumniImage(profile.photo), ...posts.map((post) => deleteAlumniImage(post.image))]);

    console.info(
      `[admin/alumni] ${adminEmailOf(session)} permanently deleted alumni member ${cleanLine(profile.fullName, 100)} (${postIds.length} posts)`,
    );
    return NextResponse.json({ ok: true, deletedPosts: postIds.length });
  } catch (err) {
    console.error("[admin/alumni] profile delete failed:", err?.message || err);
    return NextResponse.json({ error: "Failed to delete alumni member" }, { status: 500 });
  }
}

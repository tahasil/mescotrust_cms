import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/apiAuth";
import { connectDB } from "@/lib/db";
import AlumniPost from "@/models/AlumniPost";
import AlumniReply from "@/models/AlumniReply";
import { LIMITS, POST_TYPES, cleanText, isValidObjectId, normalizePostInput } from "@/lib/alumni/alumniRules";
import { adminEmailOf, readAdminPostRequest, toAdminPost } from "@/lib/alumni/alumniAdmin";
import {
  UserFacingError,
  deleteAlumniImage,
  firstError,
  getAlumniLinks,
  loadAlumniSettings,
  saveAlumniImage,
  sendAlumniNotice,
} from "@/lib/alumni/alumniServer";

export const dynamic = "force-dynamic";

const ACTIONS = ["publish", "reject", "hide"];
const AUTHOR_FIELDS = "fullName email slug status";

function notFound() {
  return NextResponse.json({ error: "Alumni post not found" }, { status: 404 });
}

/**
 * Body (JSON, or multipart with `data` + optional `image`):
 * `{ action?, reason?, fields?, removeImage? }`. `action` is publish, reject
 * or hide. The author is emailed when a waiting post is published or not.
 */
export async function PUT(req, { params }) {
  const session = await requireAuth(req);
  if (session instanceof NextResponse) return session;
  if (!isValidObjectId(params?.id)) return notFound();

  let savedImage = null;
  try {
    const { data: body, image } = await readAdminPostRequest(req);
    await connectDB();
    const current = await AlumniPost.findById(params.id).populate("authorProfile", AUTHOR_FIELDS).lean();
    if (!current) return notFound();

    const set = {};
    if (body.fields && typeof body.fields === "object") {
      // Laid over the saved post so a field the form leaves out keeps its value.
      const { value, errors } = normalizePostInput({ ...current, ...body.fields }, { allowedTypes: POST_TYPES, now: new Date(0) });
      if (Object.keys(errors).length) {
        return NextResponse.json({ error: firstError(errors), fieldErrors: errors }, { status: 400 });
      }
      Object.assign(set, value);
    }
    if (image) {
      savedImage = await saveAlumniImage(image, { folder: "posts", size: 1400, crop: false });
      set.image = savedImage;
    } else if (body.removeImage === true) {
      set.image = { url: "", storageKey: "" };
    }

    const action = ACTIONS.includes(body.action) ? body.action : "";
    let email = null;
    if (action) {
      set.reviewedAt = new Date();
      set.reviewedBy = adminEmailOf(session);
      if (action === "publish") {
        set.status = "published";
        set.rejectionReason = "";
        if (!current.publishedAt) set.publishedAt = new Date();
        if (current.status === "pending" || current.status === "rejected") email = "post_published";
      } else if (action === "reject") {
        set.status = "rejected";
        set.rejectionReason = cleanText(body.reason, LIMITS.reason);
        if (current.status === "pending") email = "post_rejected";
      } else {
        set.status = "hidden";
      }
    }

    if (!Object.keys(set).length) return NextResponse.json({ error: "Nothing to change." }, { status: 400 });

    const saved = await AlumniPost.findByIdAndUpdate(current._id, { $set: set }, { new: true })
      .populate("authorProfile", AUTHOR_FIELDS)
      .lean();
    if (set.image) await deleteAlumniImage(current.image);

    let emailed = false;
    const author = saved.authorProfile;
    if (email && saved.authorType === "alumni" && author?.email) {
      const links = await getAlumniLinks(await loadAlumniSettings());
      const result = await sendAlumniNotice({
        to: author.email,
        kind: email,
        name: author.fullName,
        title: saved.title,
        reason: saved.rejectionReason,
        postUrl: links.postUrl(String(saved._id)),
        accountUrl: links.accountUrl,
      });
      emailed = result?.delivered === true;
    }

    return NextResponse.json({ item: toAdminPost(saved), emailed, emailKind: email || "" });
  } catch (err) {
    if (savedImage) await deleteAlumniImage(savedImage);
    if (err instanceof UserFacingError) return NextResponse.json({ error: err.message }, { status: 400 });
    console.error("[admin/alumni] post update failed:", err?.message || err);
    return NextResponse.json({ error: "Failed to update alumni post" }, { status: 500 });
  }
}

/** Deletes a post (spam, mistakes) with its replies and image. */
export async function DELETE(req, { params }) {
  const session = await requireAuth(req);
  if (session instanceof NextResponse) return session;
  if (!isValidObjectId(params?.id)) return notFound();
  try {
    await connectDB();
    const post = await AlumniPost.findById(params.id).select("image").lean();
    if (!post) return notFound();
    await AlumniReply.deleteMany({ post: post._id });
    await AlumniPost.deleteOne({ _id: post._id });
    await deleteAlumniImage(post.image);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[admin/alumni] post delete failed:", err?.message || err);
    return NextResponse.json({ error: "Failed to delete alumni post" }, { status: 500 });
  }
}

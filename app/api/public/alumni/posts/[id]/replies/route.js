import { connectDB } from "@/lib/db";
import AlumniPost from "@/models/AlumniPost";
import AlumniReply from "@/models/AlumniReply";
import { createRateLimiter, getClientIp } from "@/lib/rateLimit";
import {
  canViewPostType,
  isValidObjectId,
  normalizeReplyInput,
  toPublicReply,
} from "@/lib/alumni/alumniRules";
import { AUTHOR_FIELDS } from "@/lib/alumni/alumniQueries";
import {
  alumniUnavailable,
  badRequest,
  firstError,
  getAlumniViewer,
  jsonNoStore,
  loadAlumniSettings,
  readJsonBody,
  requireMember,
} from "@/lib/alumni/alumniServer";

export const dynamic = "force-dynamic";

const checkRateLimit = createRateLimiter({ windowMs: 10 * 60_000, max: 15 });

/** An approved member replies to a published post. */
export async function POST(req, { params }) {
  try {
    const [settings, { viewer, profile }] = await Promise.all([loadAlumniSettings(), getAlumniViewer(req)]);
    const denied = requireMember(viewer);
    if (denied) return denied;
    if (!checkRateLimit(`${getClientIp(req)}:${viewer.profileId}`)) {
      return jsonNoStore({ error: "You've replied several times in a short while. Please wait a few minutes." }, { status: 429 });
    }
    if (!isValidObjectId(params?.id)) return jsonNoStore({ error: "We couldn't find that post." }, { status: 404 });

    const { value, errors } = normalizeReplyInput(await readJsonBody(req));
    if (!value) return badRequest(firstError(errors), errors);

    await connectDB();
    const post = await AlumniPost.findOne({ _id: params.id, status: "published" }).select("type").lean();
    if (!post || !canViewPostType(post.type, settings, viewer)) {
      return jsonNoStore({ error: "We couldn't find that post." }, { status: 404 });
    }

    const status = settings.repliesNeedApproval ? "pending" : "published";
    const reply = await AlumniReply.create({
      post: post._id,
      authorProfile: profile._id,
      authorName: profile.fullName,
      body: value.body,
      status,
    });
    if (status === "published") {
      await AlumniPost.updateOne({ _id: post._id }, { $inc: { replyCount: 1 } });
    }
    const populated = await AlumniReply.findById(reply._id).populate("authorProfile", AUTHOR_FIELDS).lean();

    return jsonNoStore({
      ok: true,
      reply: toPublicReply(populated),
      message: status === "pending" ? "Thank you. Your reply will appear once MESCO has checked it." : "",
    });
  } catch (err) {
    console.error("[alumni] reply failed:", err?.message || err);
    return jsonNoStore({ error: "We couldn't save your reply right now. Please try again." }, { status: 500 });
  }
}

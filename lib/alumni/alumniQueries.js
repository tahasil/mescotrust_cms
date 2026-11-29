import { connectDB } from "@/lib/db";
import AlumniPost from "@/models/AlumniPost";
import AlumniProfile from "@/models/AlumniProfile";
import AlumniReply from "@/models/AlumniReply";
import {
  POST_TYPES,
  REPLIES_LIMIT,
  canViewDirectory,
  canViewPostType,
  isValidObjectId,
  isValidSlug,
  toPublicPost,
  toPublicProfile,
  toPublicReply,
} from "@/lib/alumni/alumniRules";

/**
 * Reads shared by the public API routes and the server-rendered
 * /alumni/profile and /alumni/posts pages, so both apply the same
 * visibility rules.
 */

export const AUTHOR_FIELDS = "fullName slug status showInDirectory photo batchYear";

/**
 * `{ status: "ok", profile, posts, own }`, `{ status: "restricted" }` or
 * `{ status: "not_found" }`.
 */
export async function getProfileForViewer(slug, settings, viewer) {
  if (!isValidSlug(slug)) return { status: "not_found" };
  await connectDB();
  const doc = await AlumniProfile.findOne({ slug: String(slug).toLowerCase() }).lean();
  if (!doc) return { status: "not_found" };

  const own = Boolean(viewer.profileId && viewer.profileId === String(doc._id));
  const listed = doc.status === "approved" && doc.showInDirectory !== false;
  if (!own && !listed) return { status: "not_found" };
  if (!own && !canViewDirectory(settings, viewer)) return { status: "restricted" };

  const visibleTypes = POST_TYPES.filter((type) => canViewPostType(type, settings, viewer));
  const posts = visibleTypes.length
    ? await AlumniPost.find({ authorProfile: doc._id, authorType: "alumni", status: "published", type: { $in: visibleTypes } })
        .sort({ publishedAt: -1 })
        .limit(10)
        .lean()
    : [];

  return {
    status: "ok",
    own,
    profile: toPublicProfile(doc, { includeEmail: viewer.member && !own }),
    posts: posts.map((post) => toPublicPost({ ...post, authorProfile: doc }, { includeBody: false })),
  };
}

/**
 * `{ status: "ok", post, replies, canReply, own, postStatus }`,
 * `{ status: "restricted", type }` or `{ status: "not_found" }`.
 * A member can open their own post whatever its status.
 */
export async function getPostForViewer(id, settings, viewer) {
  if (!isValidObjectId(id)) return { status: "not_found" };
  await connectDB();
  const doc = await AlumniPost.findById(id).populate("authorProfile", AUTHOR_FIELDS).lean();
  if (!doc) return { status: "not_found" };

  const authorId = doc.authorProfile?._id ? String(doc.authorProfile._id) : "";
  const own = Boolean(viewer.profileId && authorId === viewer.profileId);
  if (!own && doc.status !== "published") return { status: "not_found" };
  if (!own && !canViewPostType(doc.type, settings, viewer)) return { status: "restricted", type: doc.type };

  const replyFilter = viewer.profileId
    ? { post: doc._id, $or: [{ status: "published" }, { status: "pending", authorProfile: viewer.profileId }] }
    : { post: doc._id, status: "published" };
  const replies = await AlumniReply.find(replyFilter)
    .sort({ createdAt: 1 })
    .limit(REPLIES_LIMIT)
    .populate("authorProfile", AUTHOR_FIELDS)
    .lean();

  return {
    status: "ok",
    own,
    postStatus: doc.status,
    post: toPublicPost(doc),
    replies: replies.map(toPublicReply),
    canReply: viewer.member && doc.status === "published",
  };
}

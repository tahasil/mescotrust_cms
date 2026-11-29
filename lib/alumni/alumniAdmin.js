import AlumniPost from "@/models/AlumniPost";
import AlumniReply from "@/models/AlumniReply";
import {
  MIN_BATCH_YEAR,
  POST_STATUS_LABELS,
  PROFILE_STATUSES,
  PROFILE_STATUS_LABELS,
  cleanLine,
  escapeRegex,
  getMaxBatchYear,
  isJobClosed,
} from "@/lib/alumni/alumniRules";

/** Shapes for the admin screens. Admins with Alumni access see private fields too. */

const iso = (value) => {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date.toISOString() : null;
};

export function toAdminProfile(doc = {}) {
  return {
    id: String(doc._id || ""),
    slug: String(doc.slug || ""),
    email: String(doc.email || ""),
    phone: String(doc.phone || ""),
    fullName: String(doc.fullName || ""),
    institution: String(doc.institution || ""),
    batchYear: Number.isInteger(doc.batchYear) ? doc.batchYear : null,
    course: String(doc.course || ""),
    country: String(doc.country || ""),
    city: String(doc.city || ""),
    profession: String(doc.profession || ""),
    jobTitle: String(doc.jobTitle || ""),
    organisation: String(doc.organisation || ""),
    bio: String(doc.bio || ""),
    linkedinUrl: String(doc.linkedinUrl || ""),
    photoUrl: String(doc?.photo?.url || ""),
    showInDirectory: doc.showInDirectory !== false,
    showEmailToMembers: doc.showEmailToMembers === true,
    status: String(doc.status || "pending"),
    statusLabel: PROFILE_STATUS_LABELS[doc.status] || doc.status,
    rejectionReason: String(doc.rejectionReason || ""),
    featured: doc.featured === true,
    featuredQuote: String(doc.featuredQuote || ""),
    featuredOrder: Number(doc.featuredOrder) || 0,
    adminNotes: String(doc.adminNotes || ""),
    reviewedAt: iso(doc.reviewedAt),
    reviewedBy: String(doc.reviewedBy || ""),
    submittedAt: iso(doc.submittedAt || doc.createdAt),
    consentAt: iso(doc.consentAt),
    lastSignInAt: iso(doc.lastSignInAt),
    createdAt: iso(doc.createdAt),
    updatedAt: iso(doc.updatedAt),
  };
}

export function toAdminPost(doc = {}) {
  const author = doc.authorProfile && typeof doc.authorProfile === "object" ? doc.authorProfile : null;
  return {
    id: String(doc._id || ""),
    type: String(doc.type || ""),
    title: String(doc.title || ""),
    body: String(doc.body || ""),
    imageUrl: String(doc?.image?.url || ""),
    authorType: String(doc.authorType || "alumni"),
    authorName: String(author?.fullName || doc.authorName || ""),
    authorEmail: String(author?.email || doc.adminAuthor || ""),
    authorId: author?._id ? String(author._id) : "",
    job: doc.type === "job" ? { ...(doc.job || {}), closesAt: iso(doc?.job?.closesAt), closed: isJobClosed(doc) } : null,
    meetup: doc.type === "meetup" ? { ...(doc.meetup || {}), startsAt: iso(doc?.meetup?.startsAt) } : null,
    status: String(doc.status || "pending"),
    statusLabel: POST_STATUS_LABELS[doc.status] || doc.status,
    rejectionReason: String(doc.rejectionReason || ""),
    replyCount: Number(doc.replyCount) || 0,
    publishedAt: iso(doc.publishedAt),
    reviewedBy: String(doc.reviewedBy || ""),
    createdAt: iso(doc.createdAt),
    updatedAt: iso(doc.updatedAt),
  };
}

export function toAdminReply(doc = {}) {
  const author = doc.authorProfile && typeof doc.authorProfile === "object" ? doc.authorProfile : null;
  const post = doc.post && typeof doc.post === "object" ? doc.post : null;
  return {
    id: String(doc._id || ""),
    body: String(doc.body || ""),
    status: String(doc.status || "published"),
    authorName: String(author?.fullName || doc.authorName || ""),
    authorEmail: String(author?.email || ""),
    postId: post?._id ? String(post._id) : String(doc.post || ""),
    postTitle: String(post?.title || ""),
    postType: String(post?.type || ""),
    postStatus: String(post?.status || ""),
    createdAt: iso(doc.createdAt),
  };
}

/** Keeps the cached reply count honest after a reply is hidden, shown or deleted. */
export async function recountReplies(postIds) {
  const ids = [...new Set((Array.isArray(postIds) ? postIds : [postIds]).map(String).filter(Boolean))];
  for (const id of ids) {
    const count = await AlumniReply.countDocuments({ post: id, status: "published" });
    await AlumniPost.updateOne({ _id: id }, { $set: { replyCount: count } });
  }
}

export function adminEmailOf(session) {
  return String(session?.email || session?.user?.email || "").trim();
}

/** Builds the admin filter; shared with the export route. */
export function buildAdminProfileFilter(params = {}) {
  const filter = {};
  const status = String(params.status || "").trim();
  if (PROFILE_STATUSES.includes(status)) filter.status = status;
  const q = cleanLine(params.q || params.search, 80);
  if (q) {
    const regex = new RegExp(escapeRegex(q), "i");
    filter.$or = [
      { fullName: regex },
      { email: regex },
      { phone: regex },
      { organisation: regex },
      { jobTitle: regex },
      { city: regex },
      { institution: regex },
    ];
  }
  for (const field of ["institution", "country", "profession"]) {
    const value = cleanLine(params[field], 120);
    if (value && value !== "all") filter[field] = value;
  }
  const batch = Number(params.batch);
  if (Number.isInteger(batch) && batch >= MIN_BATCH_YEAR && batch <= getMaxBatchYear()) filter.batchYear = batch;
  if (params.featured === "true") filter.featured = true;
  return filter;
}

/** Reads JSON, or multipart with `data` (JSON) and an optional `image`. */
export async function readAdminPostRequest(req) {
  const type = String(req.headers.get("content-type") || "");
  if (type.includes("multipart/form-data")) {
    const form = await req.formData();
    let data = {};
    try {
      data = JSON.parse(String(form.get("data") || "{}"));
    } catch {
      data = {};
    }
    const image = form.get("image");
    return { data, image: image && typeof image.arrayBuffer === "function" && image.size > 0 ? image : null };
  }
  return { data: (await req.json().catch(() => ({}))) || {}, image: null };
}

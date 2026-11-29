import { connectDB } from "@/lib/db";
import AlumniPost from "@/models/AlumniPost";
import { createRateLimiter, getClientIp } from "@/lib/rateLimit";
import {
  POSTS_PAGE_SIZE,
  POST_TYPES,
  POST_TYPE_LABELS,
  canMemberPostType,
  canViewPostType,
  getBoardFilter,
  normalizePostInput,
  toPublicPost,
} from "@/lib/alumni/alumniRules";
import { AUTHOR_FIELDS } from "@/lib/alumni/alumniQueries";
import {
  UserFacingError,
  alumniUnavailable,
  badRequest,
  deleteAlumniImage,
  firstError,
  getAlumniLinks,
  getAlumniViewer,
  jsonNoStore,
  loadAlumniSettings,
  notifyAlumniAdmin,
  requireMember,
  saveAlumniImage,
} from "@/lib/alumni/alumniServer";

export const dynamic = "force-dynamic";

const checkPostRateLimit = createRateLimiter({ windowMs: 10 * 60_000, max: 6 });

/** Published posts of one type: `?type=job|story|community|meetup&page=1`. */
export async function GET(req) {
  try {
    const params = new URL(req.url).searchParams;
    const type = String(params.get("type") || "").toLowerCase();
    if (!POST_TYPES.includes(type)) return badRequest("Unknown post type.");

    const [settings, { viewer }] = await Promise.all([loadAlumniSettings(), getAlumniViewer(req)]);
    if (!canViewPostType(type, settings, viewer)) {
      return jsonNoStore({ restricted: true, signedIn: viewer.signedIn, items: [], total: 0 });
    }

    const requested = Number(params.get("page"));
    const page = Number.isFinite(requested) ? Math.min(Math.max(1, Math.floor(requested)), 500) : 1;
    const sizeParam = Number(params.get("pageSize"));
    const pageSize = Number.isInteger(sizeParam) && sizeParam >= 1 && sizeParam <= 30 ? sizeParam : POSTS_PAGE_SIZE;
    const filter = getBoardFilter(type);
    const sort = type === "meetup" ? { "meetup.startsAt": 1 } : { publishedAt: -1, _id: -1 };

    await connectDB();
    const [total, docs] = await Promise.all([
      AlumniPost.countDocuments(filter),
      AlumniPost.find(filter)
        .sort(sort)
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .populate("authorProfile", AUTHOR_FIELDS)
        .lean(),
    ]);

    return jsonNoStore({
      restricted: false,
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
      canPost: viewer.member && canMemberPostType(type, settings),
      items: docs.map((doc) => toPublicPost(doc, { includeBody: false })),
    });
  } catch (err) {
    return alumniUnavailable(err?.message || err);
  }
}

async function readPostRequest(req) {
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
  try {
    return { data: (await req.json()) || {}, image: null };
  } catch {
    return { data: {}, image: null };
  }
}

/**
 * An approved member writes a post. It waits for MESCO when "Posts need
 * approval" is on (the default). JSON, or multipart with `data` (JSON) and
 * an optional `image` for stories.
 */
export async function POST(req) {
  let savedImage = null;
  try {
    const [settings, { viewer, profile }] = await Promise.all([loadAlumniSettings(), getAlumniViewer(req)]);
    const denied = requireMember(viewer);
    if (denied) return denied;
    if (!checkPostRateLimit(`${getClientIp(req)}:${viewer.profileId}`)) {
      return jsonNoStore({ error: "You've posted several times in a short while. Please wait a few minutes." }, { status: 429 });
    }

    const { data, image } = await readPostRequest(req);
    const { value, errors } = normalizePostInput(data, { allowedTypes: settings.memberPostTypes });
    if (value.type && !canMemberPostType(value.type, settings)) {
      return jsonNoStore({ error: "Members can't add this kind of post at the moment." }, { status: 403 });
    }
    if (Object.keys(errors).length) return badRequest(firstError(errors), errors);

    if (image) savedImage = await saveAlumniImage(image, { folder: "posts", size: 1400, crop: false });

    const needsApproval = settings.postsNeedApproval;
    await connectDB();
    const post = await AlumniPost.create({
      ...value,
      image: savedImage || { url: "", storageKey: "" },
      authorType: "alumni",
      authorProfile: profile._id,
      authorName: profile.fullName,
      status: needsApproval ? "pending" : "published",
      publishedAt: needsApproval ? null : new Date(),
    });

    if (needsApproval) {
      const links = await getAlumniLinks(settings);
      await notifyAlumniAdmin(settings, {
        kind: "admin_post",
        name: profile.fullName,
        title: post.title,
        adminUrl: links.adminUrl("posts", "pending"),
        details: [
          ["Type", POST_TYPE_LABELS[post.type]],
          ["Title", post.title],
          ["By", `${profile.fullName} (${profile.email})`],
        ],
      });
    }

    return jsonNoStore({
      ok: true,
      post: { id: String(post._id), status: post.status },
      message: needsApproval
        ? "Thank you. Your post will appear once MESCO has checked it."
        : "Your post is live.",
    });
  } catch (err) {
    if (savedImage) await deleteAlumniImage(savedImage);
    if (err instanceof UserFacingError) return badRequest(err.message);
    console.error("[alumni] post create failed:", err?.message || err);
    return jsonNoStore({ error: "We couldn't save your post right now. Please try again." }, { status: 500 });
  }
}

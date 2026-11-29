import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/apiAuth";
import { connectDB } from "@/lib/db";
import AlumniPost from "@/models/AlumniPost";
import {
  POST_STATUSES,
  POST_TYPES,
  cleanLine,
  escapeRegex,
  normalizePostInput,
} from "@/lib/alumni/alumniRules";
import { adminEmailOf, readAdminPostRequest, toAdminPost } from "@/lib/alumni/alumniAdmin";
import {
  UserFacingError,
  deleteAlumniImage,
  firstError,
  getAlumniOrgName,
  saveAlumniImage,
} from "@/lib/alumni/alumniServer";

export const dynamic = "force-dynamic";

const AUTHOR_FIELDS = "fullName email slug status";

export async function GET(req) {
  const session = await requireAuth(req);
  if (session instanceof NextResponse) return session;

  try {
    const params = Object.fromEntries(new URL(req.url).searchParams);
    const page = Math.max(1, parseInt(params.page || "1", 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(params.pageSize || "20", 10) || 20));
    const filter = {};
    if (POST_STATUSES.includes(params.status)) filter.status = params.status;
    if (POST_TYPES.includes(params.type)) filter.type = params.type;
    const q = cleanLine(params.q, 80);
    if (q) {
      const regex = new RegExp(escapeRegex(q), "i");
      filter.$or = [{ title: regex }, { body: regex }, { authorName: regex }];
    }

    await connectDB();
    const [total, docs, statusCounts] = await Promise.all([
      AlumniPost.countDocuments(filter),
      AlumniPost.find(filter)
        .sort(filter.status === "pending" ? { createdAt: 1 } : { createdAt: -1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .populate("authorProfile", AUTHOR_FIELDS)
        .lean(),
      AlumniPost.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
    ]);
    const counts = Object.fromEntries(POST_STATUSES.map((status) => [status, 0]));
    for (const row of statusCounts) if (row?._id in counts) counts[row._id] = row.count;

    return NextResponse.json({ items: docs.map(toAdminPost), total, page, pageSize, counts });
  } catch (err) {
    console.error("[admin/alumni] posts list failed:", err?.message || err);
    return NextResponse.json({ error: "Failed to load alumni posts" }, { status: 500 });
  }
}

/** MESCO publishes a post straight away, under the organisation's name. */
export async function POST(req) {
  const session = await requireAuth(req);
  if (session instanceof NextResponse) return session;

  let savedImage = null;
  try {
    const { data, image } = await readAdminPostRequest(req);
    const { value, errors } = normalizePostInput(data, { allowedTypes: POST_TYPES, now: new Date(0) });
    if (Object.keys(errors).length) {
      return NextResponse.json({ error: firstError(errors), fieldErrors: errors }, { status: 400 });
    }
    if (image) savedImage = await saveAlumniImage(image, { folder: "posts", size: 1400, crop: false });

    await connectDB();
    const post = await AlumniPost.create({
      ...value,
      image: savedImage || { url: "", storageKey: "" },
      authorType: "admin",
      authorName: await getAlumniOrgName(),
      adminAuthor: adminEmailOf(session),
      status: "published",
      publishedAt: new Date(),
      reviewedAt: new Date(),
      reviewedBy: adminEmailOf(session),
    });
    return NextResponse.json({ item: toAdminPost(post.toObject()) }, { status: 201 });
  } catch (err) {
    if (savedImage) await deleteAlumniImage(savedImage);
    if (err instanceof UserFacingError) return NextResponse.json({ error: err.message }, { status: 400 });
    console.error("[admin/alumni] post create failed:", err?.message || err);
    return NextResponse.json({ error: "Failed to create alumni post" }, { status: 500 });
  }
}

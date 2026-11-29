import { connectDB } from "@/lib/db";
import AlumniPost from "@/models/AlumniPost";
import { POST_STATUS_LABELS, toPublicPost } from "@/lib/alumni/alumniRules";
import { alumniUnavailable, getAlumniViewer, jsonNoStore } from "@/lib/alumni/alumniServer";

export const dynamic = "force-dynamic";

/** The signed-in member's own posts, with their status and any reason given. */
export async function GET(req) {
  try {
    const { key, session, profile } = await getAlumniViewer(req);
    if (!key) return alumniUnavailable("NEXTAUTH_SECRET is not set");
    if (!session) return jsonNoStore({ error: "Please sign in again.", code: "SIGN_IN" }, { status: 401 });
    if (!profile) return jsonNoStore({ items: [] });

    await connectDB();
    const docs = await AlumniPost.find({ authorProfile: profile._id, authorType: "alumni" })
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    return jsonNoStore({
      items: docs.map((doc) => ({
        ...toPublicPost({ ...doc, authorProfile: profile }, { includeBody: false }),
        status: doc.status,
        statusLabel: POST_STATUS_LABELS[doc.status] || doc.status,
        rejectionReason: doc.status === "rejected" ? String(doc.rejectionReason || "") : "",
        createdAt: doc.createdAt,
      })),
    });
  } catch (err) {
    return alumniUnavailable(err?.message || err);
  }
}

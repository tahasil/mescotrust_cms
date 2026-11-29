import { connectDB } from "@/lib/db";
import AlumniProfile from "@/models/AlumniProfile";
import { getListedProfileFilter, toPublicProfile } from "@/lib/alumni/alumniRules";
import { alumniUnavailable, jsonNoStore } from "@/lib/alumni/alumniServer";

export const dynamic = "force-dynamic";

/**
 * Members MESCO has marked as featured. Always public: they are picked by
 * MESCO, and only from members who chose to be listed.
 */
export async function GET(req) {
  try {
    const requested = Number(new URL(req.url).searchParams.get("limit"));
    const limit = Number.isInteger(requested) && requested >= 1 && requested <= 24 ? requested : 8;
    await connectDB();
    const docs = await AlumniProfile.find({ ...getListedProfileFilter(), featured: true })
      .select("slug fullName photo institution batchYear course country city profession jobTitle organisation linkedinUrl featured featuredQuote")
      .sort({ featuredOrder: 1, updatedAt: -1 })
      .limit(limit)
      .lean();
    return jsonNoStore({ items: docs.map((doc) => toPublicProfile(doc, { includeBio: false })) });
  } catch (err) {
    return alumniUnavailable(err?.message || err);
  }
}

import { connectDB } from "@/lib/db";
import AlumniProfile from "@/models/AlumniProfile";
import { createRateLimiter, getClientIp } from "@/lib/rateLimit";
import {
  DIRECTORY_PAGE_SIZE,
  buildDirectoryQuery,
  canViewDirectory,
  getListedProfileFilter,
  toPublicProfile,
} from "@/lib/alumni/alumniRules";
import { alumniUnavailable, getAlumniViewer, jsonNoStore, loadAlumniSettings } from "@/lib/alumni/alumniServer";

export const dynamic = "force-dynamic";

// Generous for people browsing, slow for anyone trying to copy the whole list.
const checkRateLimit = createRateLimiter({ windowMs: 60_000, max: 60 });

const CARD_FIELDS =
  "slug fullName photo institution batchYear course country city profession jobTitle organisation linkedinUrl";

/** Approved members who chose to be listed, with search, filters and facet lists. */
export async function GET(req) {
  if (!checkRateLimit(getClientIp(req))) {
    return jsonNoStore({ error: "Too many searches. Please wait a minute." }, { status: 429 });
  }
  try {
    const [settings, { viewer }] = await Promise.all([loadAlumniSettings(), getAlumniViewer(req)]);
    if (!canViewDirectory(settings, viewer)) {
      return jsonNoStore({ restricted: true, signedIn: viewer.signedIn, items: [], total: 0 });
    }

    const params = Object.fromEntries(new URL(req.url).searchParams);
    const requested = Number(params.page);
    const page = Number.isFinite(requested) ? Math.min(Math.max(1, Math.floor(requested)), 500) : 1;
    const sizeParam = Number(params.pageSize);
    const pageSize = Number.isInteger(sizeParam) && sizeParam >= 4 && sizeParam <= 48 ? sizeParam : DIRECTORY_PAGE_SIZE;
    const filter = buildDirectoryQuery(params);
    const listed = getListedProfileFilter();

    await connectDB();
    const [total, docs, institutions, batches, countries, professions] = await Promise.all([
      AlumniProfile.countDocuments(filter),
      AlumniProfile.find(filter)
        .select(CARD_FIELDS)
        .sort({ fullName: 1, _id: 1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .lean(),
      AlumniProfile.distinct("institution", listed),
      AlumniProfile.distinct("batchYear", listed),
      AlumniProfile.distinct("country", listed),
      AlumniProfile.distinct("profession", listed),
    ]);

    const sortText = (list) => list.filter(Boolean).sort((a, b) => String(a).localeCompare(String(b)));
    return jsonNoStore({
      restricted: false,
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
      items: docs.map((doc) => toPublicProfile(doc, { includeBio: false })),
      facets: {
        institutions: sortText(institutions),
        batches: batches.filter((year) => Number.isInteger(year)).sort((a, b) => b - a),
        countries: sortText(countries),
        professions: sortText(professions),
      },
    });
  } catch (err) {
    return alumniUnavailable(err?.message || err);
  }
}

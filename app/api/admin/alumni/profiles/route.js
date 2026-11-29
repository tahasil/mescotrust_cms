import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/apiAuth";
import { connectDB } from "@/lib/db";
import AlumniProfile from "@/models/AlumniProfile";
import { COUNTRIES, PROFILE_STATUSES, getMaxBatchYear, MIN_BATCH_YEAR } from "@/lib/alumni/alumniRules";
import { buildAdminProfileFilter, toAdminProfile } from "@/lib/alumni/alumniAdmin";
import { loadAlumniSettings } from "@/lib/alumni/alumniServer";

export const dynamic = "force-dynamic";

export async function GET(req) {
  const session = await requireAuth(req);
  if (session instanceof NextResponse) return session;

  try {
    const params = Object.fromEntries(new URL(req.url).searchParams);
    const page = Math.max(1, parseInt(params.page || "1", 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(params.pageSize || "20", 10) || 20));
    const filter = buildAdminProfileFilter(params);

    await connectDB();
    const [settings, total, docs, statusCounts, institutions, professions, batches] = await Promise.all([
      loadAlumniSettings(),
      AlumniProfile.countDocuments(filter),
      AlumniProfile.find(filter)
        .sort(filter.status === "pending" ? { submittedAt: 1, createdAt: 1 } : { createdAt: -1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .lean(),
      AlumniProfile.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
      AlumniProfile.distinct("institution"),
      AlumniProfile.distinct("profession"),
      AlumniProfile.distinct("batchYear"),
    ]);

    const counts = Object.fromEntries(PROFILE_STATUSES.map((status) => [status, 0]));
    for (const row of statusCounts) if (row?._id in counts) counts[row._id] = row.count;
    const merge = (a, b) => [...new Set([...a, ...b].filter(Boolean))].sort((x, y) => String(x).localeCompare(String(y)));

    return NextResponse.json({
      items: docs.map(toAdminProfile),
      total,
      page,
      pageSize,
      counts,
      options: {
        institutions: merge(settings.institutions, institutions),
        settingsInstitutions: settings.institutions,
        professions: merge(settings.professions, professions),
        settingsProfessions: settings.professions,
        countries: COUNTRIES,
        batches: batches.filter((year) => Number.isInteger(year)).sort((a, b) => b - a),
        minBatchYear: MIN_BATCH_YEAR,
        maxBatchYear: getMaxBatchYear(),
      },
    });
  } catch (err) {
    console.error("[admin/alumni] profiles list failed:", err?.message || err);
    return NextResponse.json({ error: "Failed to load alumni members" }, { status: 500 });
  }
}

import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/apiAuth";
import { connectDB } from "@/lib/db";
import AlumniSettings from "@/models/AlumniSettings";
import { DEFAULT_PROFESSIONS, POST_TYPES, normalizeSettings } from "@/lib/alumni/alumniRules";
import { adminEmailOf } from "@/lib/alumni/alumniAdmin";
import { clearAlumniSettingsCache, loadAlumniSettings, readJsonBody } from "@/lib/alumni/alumniServer";

export const dynamic = "force-dynamic";

export async function GET(req) {
  const session = await requireAuth(req);
  if (session instanceof NextResponse) return session;
  try {
    const settings = await loadAlumniSettings({ fresh: true });
    return NextResponse.json({ settings, defaults: { professions: DEFAULT_PROFESSIONS, postTypes: POST_TYPES } });
  } catch (err) {
    console.error("[admin/alumni] settings read failed:", err?.message || err);
    return NextResponse.json({ error: "Failed to load alumni settings" }, { status: 500 });
  }
}

export async function PUT(req) {
  const session = await requireAuth(req);
  if (session instanceof NextResponse) return session;
  try {
    const body = await readJsonBody(req);
    const current = await loadAlumniSettings({ fresh: true });
    const settings = normalizeSettings({ ...current, ...body });
    await connectDB();
    await AlumniSettings.findOneAndUpdate(
      { key: "default" },
      { $set: { ...settings, updatedBy: adminEmailOf(session) }, $setOnInsert: { key: "default" } },
      { upsert: true, new: true },
    );
    clearAlumniSettingsCache();
    return NextResponse.json({ settings });
  } catch (err) {
    console.error("[admin/alumni] settings save failed:", err?.message || err);
    return NextResponse.json({ error: "Failed to save alumni settings" }, { status: 500 });
  }
}

import { connectDB } from "@/lib/db";
import AlumniProfile from "@/models/AlumniProfile";
import { createRateLimiter, getClientIp } from "@/lib/rateLimit";
import { toOwnProfile } from "@/lib/alumni/alumniRules";
import {
  UserFacingError,
  alumniUnavailable,
  badRequest,
  deleteAlumniImage,
  getAlumniViewer,
  jsonNoStore,
  saveAlumniImage,
} from "@/lib/alumni/alumniServer";

export const dynamic = "force-dynamic";

const checkRateLimit = createRateLimiter({ windowMs: 10 * 60_000, max: 10 });

async function ownProfileOrError(req) {
  const { key, session, profile } = await getAlumniViewer(req);
  if (!key) return { error: alumniUnavailable("NEXTAUTH_SECRET is not set") };
  if (!session) return { error: jsonNoStore({ error: "Please sign in again.", code: "SIGN_IN" }, { status: 401 }) };
  if (!profile) return { error: badRequest("Save your profile details first, then add a photo.") };
  if (profile.status === "archived") {
    return { error: jsonNoStore({ error: "Your alumni profile has been archived." }, { status: 403 }) };
  }
  return { profile };
}

/** Upload or replace the profile photo (multipart field `photo`). */
export async function POST(req) {
  if (!checkRateLimit(getClientIp(req))) {
    return jsonNoStore({ error: "Too many uploads. Please wait a few minutes." }, { status: 429 });
  }
  try {
    const { profile, error } = await ownProfileOrError(req);
    if (error) return error;

    let file = null;
    try {
      file = (await req.formData()).get("photo");
    } catch {
      return badRequest("Choose a photo to upload.");
    }
    const photo = await saveAlumniImage(file, { folder: "profiles", size: 480, crop: true });

    await connectDB();
    const saved = await AlumniProfile.findByIdAndUpdate(profile._id, { $set: { photo } }, { new: true }).lean();
    await deleteAlumniImage(profile.photo);
    return jsonNoStore({ ok: true, profile: toOwnProfile(saved) });
  } catch (err) {
    if (err instanceof UserFacingError) return badRequest(err.message);
    console.error("[alumni] photo upload failed:", err?.message || err);
    return jsonNoStore({ error: "We couldn't upload the photo right now. Please try again." }, { status: 500 });
  }
}

export async function DELETE(req) {
  try {
    const { profile, error } = await ownProfileOrError(req);
    if (error) return error;
    await connectDB();
    const saved = await AlumniProfile.findByIdAndUpdate(
      profile._id,
      { $set: { photo: { url: "", storageKey: "" } } },
      { new: true },
    ).lean();
    await deleteAlumniImage(profile.photo);
    return jsonNoStore({ ok: true, profile: toOwnProfile(saved) });
  } catch (err) {
    console.error("[alumni] photo remove failed:", err?.message || err);
    return jsonNoStore({ error: "We couldn't remove the photo right now. Please try again." }, { status: 500 });
  }
}

import { randomBytes } from "crypto";
import { connectDB } from "@/lib/db";
import AlumniProfile from "@/models/AlumniProfile";
import { createRateLimiter, getClientIp } from "@/lib/rateLimit";
import {
  buildProfileSlug,
  normalizeProfileInput,
  toOwnProfile,
  toPublicSettings,
} from "@/lib/alumni/alumniRules";
import {
  alumniUnavailable,
  badRequest,
  firstError,
  getAlumniLinks,
  getAlumniViewer,
  jsonNoStore,
  loadAlumniSettings,
  notifyAlumniAdmin,
  readJsonBody,
} from "@/lib/alumni/alumniServer";

export const dynamic = "force-dynamic";

const checkSaveRateLimit = createRateLimiter({ windowMs: 10 * 60_000, max: 20 });

/**
 * The signed-in person's own profile. "Not signed in" is a normal 200
 * `{ signedIn: false }`, because the account page asks on every load.
 */
export async function GET(req) {
  try {
    const [settings, { key, session, profile }] = await Promise.all([
      loadAlumniSettings(),
      getAlumniViewer(req),
    ]);
    if (!key) return alumniUnavailable("NEXTAUTH_SECRET is not set");
    if (!session) return jsonNoStore({ signedIn: false, settings: toPublicSettings(settings) });
    return jsonNoStore({
      signedIn: true,
      email: session.email,
      profile: profile ? toOwnProfile(profile) : null,
      settings: toPublicSettings(settings),
    });
  } catch (err) {
    return alumniUnavailable(err?.message || err);
  }
}

async function createProfile(email, value) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await AlumniProfile.create({
        ...value,
        email,
        slug: buildProfileSlug(value.fullName, randomBytes(3).toString("hex")),
        status: "pending",
        consentAt: new Date(),
        submittedAt: new Date(),
      });
    } catch (err) {
      // A slug collision gets a fresh suffix; a second profile for the same
      // email (two tabs) falls through to the update path instead.
      if (err?.code !== 11000) throw err;
      if (err?.keyPattern?.email) return null;
    }
  }
  throw new Error("Could not create a unique profile address");
}

/**
 * Create or update the signed-in person's profile. A new profile, or one
 * sent again after it was not approved, waits for MESCO and emails the
 * alumni contact. Edits to an approved profile stay live.
 */
export async function PUT(req) {
  if (!checkSaveRateLimit(getClientIp(req))) {
    return jsonNoStore({ error: "Too many changes in a short time. Please wait a few minutes." }, { status: 429 });
  }

  try {
    const [settings, { key, session, profile }] = await Promise.all([
      loadAlumniSettings(),
      getAlumniViewer(req),
    ]);
    if (!key) return alumniUnavailable("NEXTAUTH_SECRET is not set");
    if (!session) {
      return jsonNoStore({ error: "Please sign in again.", code: "SIGN_IN" }, { status: 401 });
    }

    const body = await readJsonBody(req);
    // Laid over the saved profile so a field the form leaves out keeps its value.
    const { value, errors } = normalizeProfileInput({ ...(profile || {}), ...body, consent: body?.consent }, settings);
    if (Object.keys(errors).length) return badRequest(firstError(errors), errors);

    await connectDB();
    let saved = null;
    let needsReview = false;

    if (!profile) {
      if (!settings.registrationOpen) {
        return jsonNoStore({ error: "New alumni sign-ups are closed at the moment." }, { status: 403 });
      }
      saved = await createProfile(session.email, value);
      needsReview = Boolean(saved);
    }

    if (!saved) {
      const current = profile || (await AlumniProfile.findOne({ email: session.email }).lean());
      if (!current) return alumniUnavailable("profile vanished during save");
      if (current.status === "archived") {
        return jsonNoStore(
          { error: "Your alumni profile has been archived. Please contact us if you'd like it back." },
          { status: 403 },
        );
      }
      const resubmit = current.status === "rejected";
      saved = await AlumniProfile.findByIdAndUpdate(
        current._id,
        {
          $set: {
            ...value,
            consentAt: new Date(),
            ...(resubmit ? { status: "pending", rejectionReason: "", submittedAt: new Date() } : {}),
          },
        },
        { new: true },
      ).lean();
      needsReview = resubmit;
    }

    if (needsReview) {
      const links = await getAlumniLinks(settings);
      await notifyAlumniAdmin(settings, {
        kind: "admin_member",
        name: saved.fullName,
        adminUrl: links.adminUrl("members", "pending"),
        details: [
          ["Name", saved.fullName],
          ["Email", saved.email],
          ["Institution", saved.institution],
          ["Batch", saved.batchYear],
          ["Country", saved.country],
          ["Profession", saved.profession],
        ],
      });
    }

    const own = toOwnProfile(saved.toObject ? saved.toObject() : saved);
    return jsonNoStore({
      ok: true,
      profile: own,
      message: needsReview
        ? "Thank you. MESCO will check your details and email you once your profile is approved."
        : "Your profile has been saved.",
    });
  } catch (err) {
    console.error("[alumni] profile save failed:", err?.message || err);
    return jsonNoStore({ error: "We couldn't save your profile right now. Please try again." }, { status: 500 });
  }
}

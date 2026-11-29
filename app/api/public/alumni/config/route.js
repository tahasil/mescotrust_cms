import { toPublicSettings } from "@/lib/alumni/alumniRules";
import { alumniUnavailable, getAlumniViewer, jsonNoStore, loadAlumniSettings } from "@/lib/alumni/alumniServer";

export const dynamic = "force-dynamic";

/** Lists for the forms and filters, the visibility settings, and who is looking. */
export async function GET(req) {
  try {
    const [settings, { viewer, profile }] = await Promise.all([loadAlumniSettings(), getAlumniViewer(req)]);
    return jsonNoStore({
      settings: toPublicSettings(settings),
      viewer: { signedIn: viewer.signedIn, member: viewer.member, status: profile?.status || "" },
    });
  } catch (err) {
    return alumniUnavailable(err?.message || err);
  }
}

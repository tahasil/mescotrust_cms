import { getProfileForViewer } from "@/lib/alumni/alumniQueries";
import { alumniUnavailable, getAlumniViewer, jsonNoStore, loadAlumniSettings } from "@/lib/alumni/alumniServer";

export const dynamic = "force-dynamic";

/** One member's public profile and their recent posts. */
export async function GET(req, { params }) {
  try {
    const [settings, { viewer }] = await Promise.all([loadAlumniSettings(), getAlumniViewer(req)]);
    const result = await getProfileForViewer(params?.slug, settings, viewer);
    if (result.status === "not_found") {
      return jsonNoStore({ error: "We couldn't find that alumni profile." }, { status: 404 });
    }
    if (result.status === "restricted") {
      return jsonNoStore({ restricted: true, signedIn: viewer.signedIn });
    }
    return jsonNoStore({ restricted: false, own: result.own, profile: result.profile, posts: result.posts });
  } catch (err) {
    return alumniUnavailable(err?.message || err);
  }
}

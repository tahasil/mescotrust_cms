import { getPostForViewer } from "@/lib/alumni/alumniQueries";
import { alumniUnavailable, getAlumniViewer, jsonNoStore, loadAlumniSettings } from "@/lib/alumni/alumniServer";

export const dynamic = "force-dynamic";

/** One post with its replies. */
export async function GET(req, { params }) {
  try {
    const [settings, { viewer }] = await Promise.all([loadAlumniSettings(), getAlumniViewer(req)]);
    const result = await getPostForViewer(params?.id, settings, viewer);
    if (result.status === "not_found") {
      return jsonNoStore({ error: "We couldn't find that post." }, { status: 404 });
    }
    if (result.status === "restricted") {
      return jsonNoStore({ restricted: true, signedIn: viewer.signedIn, type: result.type });
    }
    const { status, ...rest } = result;
    return jsonNoStore({ restricted: false, ...rest });
  } catch (err) {
    return alumniUnavailable(err?.message || err);
  }
}

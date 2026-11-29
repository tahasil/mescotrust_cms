import { clearAlumniSessionCookie, jsonNoStore } from "@/lib/alumni/alumniServer";

export const dynamic = "force-dynamic";

/** Sign out: clears the alumni session cookie. */
export async function DELETE(req) {
  return clearAlumniSessionCookie(jsonNoStore({ signedIn: false }), req);
}

/**
 * A team and its people as the public site gets them, shared by
 * /api/public/teams/<shortcode> and the server render of team shortcodes
 * (lib/serverBlockData.js).
 */
import mongoose from "mongoose";
import Team from "@/models/Team";

/** The team with its members in order, or null when missing, draft or archived. */
export async function loadPublicTeam(shortcode) {
  const key = String(shortcode || "").trim().toLowerCase();
  if (!key) return null;
  const query = mongoose.Types.ObjectId.isValid(key)
    ? { $or: [{ _id: key }, { shortcode: key }] }
    : { shortcode: key };
  const doc = await Team.findOne(query).lean();
  if (!doc || doc.status === "draft" || doc.status === "archived") return null;

  const members = Array.isArray(doc.members)
    ? [...doc.members].sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0))
    : [];
  // Who created or edited the team is admin information, not public.
  const { createdBy: _createdBy, updatedBy: _updatedBy, ...publicTeam } = doc;
  return { ...publicTeam, members };
}

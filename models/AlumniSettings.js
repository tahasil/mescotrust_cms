const mongoose = require("mongoose");

/**
 * Alumni portal settings (UAT3 T3-14). One document, edited on the Settings
 * tab of /admin/alumni. Always read through `normalizeSettings` in
 * lib/alumni/alumniRules.js, which fills in the defaults.
 */
const alumniSettingsSchema = new mongoose.Schema(
  {
    key: { type: String, default: "default", unique: true },
    registrationOpen: { type: Boolean, default: true },
    institutions: [{ type: String, trim: true }],
    professions: [{ type: String, trim: true }],
    directoryVisibility: { type: String, enum: ["public", "members"], default: "public" },
    boardVisibility: { type: String, enum: ["public", "members"], default: "members" },
    postsNeedApproval: { type: Boolean, default: true },
    repliesNeedApproval: { type: Boolean, default: false },
    memberPostTypes: [{ type: String, enum: ["job", "story", "community", "meetup"] }],
    meetupEventTag: { type: String, default: "alumni", trim: true },
    notifyEmail: { type: String, default: "", trim: true, lowercase: true },
    portalPath: { type: String, default: "/alumni", trim: true },
    updatedBy: { type: String, default: "" },
  },
  { timestamps: true, collection: "alumni_settings" },
);

module.exports =
  (mongoose.models && mongoose.models.AlumniSettings) ||
  mongoose.model("AlumniSettings", alumniSettingsSchema);

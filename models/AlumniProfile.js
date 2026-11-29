const mongoose = require("mongoose");

/**
 * One alumni member (UAT3 T3-14). See docs/ALUMNI_PORTAL_PLAN.md.
 *
 * `email` and `phone` are private: public routes go through `toPublicProfile`
 * in lib/alumni/alumniRules.js, which never includes the phone and only
 * includes the email for signed-in members when `showEmailToMembers` is on.
 * `slug` carries a random suffix so profile addresses can't be guessed.
 */
const photoSchema = new mongoose.Schema(
  {
    url: { type: String, default: "" },
    storageKey: { type: String, default: "" },
  },
  { _id: false },
);

const alumniProfileSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, unique: true, trim: true, lowercase: true },
    slug: { type: String, required: true, unique: true, trim: true, lowercase: true },
    fullName: { type: String, required: true, trim: true },
    phone: { type: String, default: "", trim: true },
    institution: { type: String, default: "", trim: true },
    batchYear: { type: Number, default: null },
    course: { type: String, default: "", trim: true },
    country: { type: String, default: "", trim: true },
    city: { type: String, default: "", trim: true },
    profession: { type: String, default: "", trim: true },
    jobTitle: { type: String, default: "", trim: true },
    organisation: { type: String, default: "", trim: true },
    bio: { type: String, default: "" },
    linkedinUrl: { type: String, default: "", trim: true },
    photo: { type: photoSchema, default: () => ({}) },
    showInDirectory: { type: Boolean, default: true },
    showEmailToMembers: { type: Boolean, default: false },
    consentAt: { type: Date, default: null },
    status: {
      type: String,
      enum: ["pending", "approved", "rejected", "archived"],
      default: "pending",
      index: true,
    },
    rejectionReason: { type: String, default: "" },
    reviewedAt: { type: Date, default: null },
    reviewedBy: { type: String, default: "" },
    submittedAt: { type: Date, default: null },
    featured: { type: Boolean, default: false },
    featuredQuote: { type: String, default: "" },
    featuredOrder: { type: Number, default: 0 },
    adminNotes: { type: String, default: "" },
    lastSignInAt: { type: Date, default: null },
  },
  { timestamps: true, collection: "alumni_profiles" },
);

alumniProfileSchema.index({ status: 1, showInDirectory: 1, fullName: 1 });
alumniProfileSchema.index({ status: 1, batchYear: 1 });
alumniProfileSchema.index({ status: 1, country: 1 });
alumniProfileSchema.index({ status: 1, profession: 1 });
alumniProfileSchema.index({ featured: 1, featuredOrder: 1 });

module.exports =
  (mongoose.models && mongoose.models.AlumniProfile) ||
  mongoose.model("AlumniProfile", alumniProfileSchema);

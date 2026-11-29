const mongoose = require("mongoose");

/**
 * A post on the alumni board (UAT3 T3-14): a job, a story, a community post
 * or a meetup. Written by an approved member (`authorType: "alumni"`) or by
 * MESCO from the admin panel (`authorType: "admin"`).
 */
const imageSchema = new mongoose.Schema(
  {
    url: { type: String, default: "" },
    storageKey: { type: String, default: "" },
  },
  { _id: false },
);

const alumniPostSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ["job", "story", "community", "meetup"], required: true },
    title: { type: String, required: true, trim: true },
    body: { type: String, default: "" },
    image: { type: imageSchema, default: () => ({}) },
    authorType: { type: String, enum: ["alumni", "admin"], default: "alumni" },
    authorProfile: { type: mongoose.Schema.Types.ObjectId, ref: "AlumniProfile", default: null },
    authorName: { type: String, default: "", trim: true },
    adminAuthor: { type: String, default: "", trim: true },
    job: {
      organisation: { type: String, default: "" },
      location: { type: String, default: "" },
      workType: { type: String, default: "" },
      applyUrl: { type: String, default: "" },
      applyEmail: { type: String, default: "" },
      closesAt: { type: Date, default: null },
    },
    meetup: {
      startsAt: { type: Date, default: null },
      isOnline: { type: Boolean, default: false },
      city: { type: String, default: "" },
      venue: { type: String, default: "" },
      joinUrl: { type: String, default: "" },
    },
    status: {
      type: String,
      enum: ["pending", "published", "rejected", "hidden"],
      default: "pending",
      index: true,
    },
    rejectionReason: { type: String, default: "" },
    reviewedAt: { type: Date, default: null },
    reviewedBy: { type: String, default: "" },
    publishedAt: { type: Date, default: null },
    replyCount: { type: Number, default: 0 },
  },
  { timestamps: true, collection: "alumni_posts" },
);

alumniPostSchema.index({ status: 1, type: 1, publishedAt: -1 });
alumniPostSchema.index({ authorProfile: 1, createdAt: -1 });

module.exports =
  (mongoose.models && mongoose.models.AlumniPost) ||
  mongoose.model("AlumniPost", alumniPostSchema);

const mongoose = require("mongoose");

/** A member's reply to an alumni board post (UAT3 T3-14). */
const alumniReplySchema = new mongoose.Schema(
  {
    post: { type: mongoose.Schema.Types.ObjectId, ref: "AlumniPost", required: true },
    authorProfile: { type: mongoose.Schema.Types.ObjectId, ref: "AlumniProfile", default: null },
    authorName: { type: String, default: "", trim: true },
    body: { type: String, required: true },
    status: {
      type: String,
      enum: ["published", "pending", "hidden"],
      default: "published",
      index: true,
    },
  },
  { timestamps: true, collection: "alumni_replies" },
);

alumniReplySchema.index({ post: 1, status: 1, createdAt: 1 });
alumniReplySchema.index({ authorProfile: 1 });

module.exports =
  (mongoose.models && mongoose.models.AlumniReply) ||
  mongoose.model("AlumniReply", alumniReplySchema);

const mongoose = require("mongoose");

const siteFileSettingSchema = new mongoose.Schema(
  {
    fileType: {
      type: String,
      enum: ["sitemap", "robots"],
      required: true,
      unique: true,
    },
    content: { type: String, required: true, default: "" },
    generatedAt: { type: Date, default: null },
    // Sitemap only. "auto" builds /sitemap.xml from published content on every
    // request. "custom" serves the hand-edited content below instead. Records
    // saved before this field existed have no mode and count as "auto".
    mode: { type: String, enum: ["auto", "custom"], default: "auto" },
    updatedBy: { type: String, default: "" },
  },
  { timestamps: true },
);

module.exports =
  (mongoose.models && mongoose.models.SiteFileSetting) ||
  mongoose.model("SiteFileSetting", siteFileSettingSchema);

const mongoose = require("mongoose");

const blockSchema = new mongoose.Schema(
  {
    instanceId: { type: String, required: true },
    /** ObjectId for Component ref, or string for site component ID (e.g. "HeroBanner"). */
    componentId: { type: mongoose.Schema.Types.Mixed, default: null },
    baseComponent: { type: String, default: "Paragraph" },
    props: { type: mongoose.Schema.Types.Mixed, default: {} },
    order: { type: Number, default: 0 },
    /**
     * "Hide from page" in the Page Builder. The block stays saved and editable
     * but the site, preview and search skip it (lib/visibleBlocks.js). Kept on
     * the block, not in props, because some editors replace props wholesale.
     */
    hidden: { type: Boolean, default: false },
  },
  { _id: false }
);

const pageSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, trim: true, lowercase: true },
    status: { type: String, enum: ["draft", "published"], default: "draft" },
    layout: { type: [blockSchema], default: [] },
    meta: {
      metaTitle: { type: String, default: "" },
      metaDescription: { type: String, default: "" },
      metaKeywords: { type: String, default: "" },
      /** Social share image (og:image), read by lib/seo.js. */
      metaImage: { type: String, default: "" },
    },
    locale: { type: String, default: "en", index: true },
    createdBy: { type: String, default: "" },
    updatedBy: { type: String, default: "" },
  },
  { timestamps: true }
);

pageSchema.index({ status: 1 });

// A dev server that compiled Page before `hidden` / `meta.metaImage` existed
// would silently drop them on save until restarted, so recompile it then.
const cachedPage = mongoose.models && mongoose.models.Page;
if (
  cachedPage &&
  (!cachedPage.schema.path("meta.metaImage") ||
    !cachedPage.schema.path("layout")?.schema?.path("hidden"))
) {
  mongoose.deleteModel("Page");
}

module.exports =
  (mongoose.models && mongoose.models.Page) || mongoose.model("Page", pageSchema);

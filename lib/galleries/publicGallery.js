/**
 * A gallery (Admin > Gallery) as the public site gets it, shared by
 * /api/public/galleries/<shortcode> and the server render of gallery shortcodes
 * (lib/serverBlockData.js).
 */
import mongoose from "mongoose";
import Gallery from "@/models/Gallery";

/** The gallery with its settings laid out as section props, or null when missing, draft or archived. */
export async function loadPublicGallery(slugOrShortcode) {
  const param = String(slugOrShortcode || "").trim().toLowerCase().replace(/^gallery:/, "");
  if (!param) return null;
  const query = mongoose.Types.ObjectId.isValid(param)
    ? { $or: [{ _id: param }, { shortcode: param }, { slug: param }] }
    : { $or: [{ shortcode: param }, { slug: param }] };
  const doc = await Gallery.findOne(query).lean();
  if (!doc || doc.status === "draft" || doc.status === "archived") return null;

  // Merge config with top-level attributes to construct component-ready props
  const galleryType = doc.type || "image";
  const baseConfig = doc.config || {};

  return {
    _id: doc._id.toString(),
    name: doc.name,
    slug: doc.slug,
    shortcode: doc.shortcode,
    type: galleryType,
    status: doc.status,
    description: doc.description || "",
    tabs: Array.isArray(doc.tabs) ? doc.tabs : ["All"],
    items: Array.isArray(doc.items) ? doc.items : [],
    config: baseConfig,
    // Provide pre-mapped props depending on gallery type
    ...(galleryType === "image"
      ? {
          photoGalleryMainTitle: baseConfig.photoGalleryMainTitle || doc.name,
          photoGallerySubTitle: baseConfig.photoGallerySubTitle || doc.description || "Gallery",
          photoGalleryTabs: Array.isArray(doc.tabs) && doc.tabs.length > 0 ? doc.tabs : ["All"],
          photoGalleryItems: Array.isArray(doc.items) ? doc.items : [],
          ...baseConfig,
        }
      : {
          videogalleryMainTitle: baseConfig.videogalleryMainTitle || doc.name,
          videogallerySubTitle: baseConfig.videogallerySubTitle || doc.description || "Video Gallery",
          videogalleryTabs: Array.isArray(doc.tabs) && doc.tabs.length > 0 ? doc.tabs : ["All"],
          videogalleryItems: Array.isArray(doc.items) ? doc.items : [],
          ...baseConfig,
        }),
  };
}

/**
 * For the server render: the photos or videos once, not three times. The API also sends them as
 * `items` and inside `config`, which the sections don't read when the first list is there.
 */
export function galleryForPage(gallery) {
  if (!gallery) return null;
  const { items, config: _config, ...rest } = gallery;
  const list = gallery.type === "video" ? rest.videogalleryItems : rest.photoGalleryItems;
  return Array.isArray(list) && list.length ? rest : { ...rest, items };
}

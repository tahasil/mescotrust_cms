/**
 * The photos of the Latest Image Gallery section ("Moments from the field"), shared by
 * /api/public/latest-image-gallery and the server render (lib/serverBlockData.js).
 */
import mongoose from "mongoose";
import Gallery from "@/models/Gallery";
import Component from "@/models/Component";
import Media from "@/models/Media";

/**
 * T3-11: the section's "Photos to show" setting.
 *   featured (default) - photos starred Featured in Admin > Gallery, newest first.
 *   latest             - the newest photos from every album, starred or not.
 */
export const latestImagesSource = (value) => (value === "latest" ? "latest" : "featured");

function text(value) {
  return value == null ? "" : String(value).trim();
}

// Featured flag stored on each gallery image: 1 = featured, 0 = not featured.
function isFeatured(value) {
  if (value === true || value === "true" || value === 1 || value === "1") return true;
  return Number(value) === 1;
}

function getMediaId(url) {
  const match = text(url).match(/\/media\/([a-f\d]{24})(?:[/?#]|$)/i);
  return match?.[1] && mongoose.Types.ObjectId.isValid(match[1]) ? match[1] : "";
}

function getLegacyTimestamp(url) {
  const fileName = text(url).split(/[?#]/)[0].split("/").pop() || "";
  const match = fileName.match(/^(\d{13})/);
  const value = match ? Number(match[1]) : 0;
  return Number.isFinite(value) ? value : 0;
}

function mediaDates(media, fallback) {
  const updatedAt = media?.updatedAt ? new Date(media.updatedAt).getTime() : 0;
  const createdAt = media?.createdAt ? new Date(media.createdAt).getTime() : 0;
  return {
    updatedAt: Number.isFinite(updatedAt) && updatedAt > 0 ? updatedAt : fallback,
    createdAt: Number.isFinite(createdAt) && createdAt > 0 ? createdAt : fallback,
  };
}

const MAX_IMAGES = 16;

/** Up to 16 `{ url, alt }`. The caller connects to the database. */
export async function loadLatestImages(source) {
  // 1. Primary source: Dedicated Gallery module (/admin/gallery -> models/Gallery)
  let galleryDoc = await Gallery.findOne({
    type: "image",
    status: { $nin: ["draft", "archived"] },
  })
    .sort({ updatedAt: -1 })
    .lean();

  let items = Array.isArray(galleryDoc?.items) && galleryDoc.items.length > 0
    ? galleryDoc.items
    : [];

  // 2. Fallback source: PhotoGallery site component
  if (items.length === 0) {
    const fallbackComponent = await Component.findOne({ baseComponent: "PhotoGallery" })
      .sort({ updatedAt: -1 })
      .lean();
    if (Array.isArray(fallbackComponent?.defaultProps?.photoGalleryItems)) {
      items = fallbackComponent.defaultProps.photoGalleryItems;
    }
  }

  const seen = new Set();
  const collected = [];

  items.forEach((item, sourceIndex) => {
    // The Gallery is the single source of truth. In "featured" mode only
    // images explicitly marked as Featured (feature = 1) are published to
    // this feed; in "latest" mode every image counts and the newest win.
    if (Array.isArray(item?.images)) {
      item.images.forEach((img) => {
        if (source === "featured" && !isFeatured(img?.feature)) return;
        const imgUrl = text(img?.urlDesktop || img?.url || img?.src || img?.urlMobile);
        if (imgUrl && !seen.has(imgUrl)) {
          seen.add(imgUrl);
          collected.push({
            url: imgUrl,
            alt: text(img?.alt || item?.title || "Gallery image"),
            sourceIndex,
          });
        }
      });
    }
  });

  const ids = collected.map((item) => getMediaId(item.url)).filter(Boolean);
  const urls = collected.map((item) => item.url);

  const media = collected.length
    ? await Media.find({
        $or: [
          ...(ids.length > 0 ? [{ _id: { $in: ids } }] : []),
          { publicUrl: { $in: urls } },
          { url: { $in: urls } },
          { originalUrl: { $in: urls } },
          { webpUrl: { $in: urls } },
          { avifUrl: { $in: urls } },
        ],
      })
        .select("_id publicUrl url originalUrl webpUrl avifUrl createdAt updatedAt")
        .lean()
    : [];

  const mediaByKey = new Map();
  media.forEach((item) => {
    [
      String(item._id),
      item.publicUrl,
      item.url,
      item.originalUrl,
      item.webpUrl,
      item.avifUrl,
    ]
      .map(text)
      .filter(Boolean)
      .forEach((key) => mediaByKey.set(key, item));
  });

  return collected
    .map((item) => {
      const mediaItem = mediaByKey.get(getMediaId(item.url)) || mediaByKey.get(item.url);
      const legacyTimestamp = getLegacyTimestamp(item.url);
      const dates = mediaDates(mediaItem, legacyTimestamp);
      return {
        url: item.url,
        alt: item.alt,
        updatedAt: dates.updatedAt,
        createdAt: dates.createdAt,
        legacyTimestamp,
        sourceIndex: item.sourceIndex,
      };
    })
    .sort((a, b) =>
      source === "latest"
        ? // Newest upload first.
          b.createdAt - a.createdAt ||
          b.legacyTimestamp - a.legacyTimestamp ||
          b.updatedAt - a.updatedAt ||
          a.sourceIndex - b.sourceIndex
        : b.updatedAt - a.updatedAt ||
          b.createdAt - a.createdAt ||
          b.legacyTimestamp - a.legacyTimestamp ||
          a.sourceIndex - b.sourceIndex,
    )
    .slice(0, MAX_IMAGES)
    .map(({ url, alt }) => ({ url, alt }));
}

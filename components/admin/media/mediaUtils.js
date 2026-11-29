import { formatDateTime } from "@/lib/formatDate";
import { buildMediaVariantUrl } from "@/lib/media/url";

export const PAGE_SIZE = 24;

export const GENERATED_SIZE_ORDER = [
  ["original", "Original"],
];

export function isImage(item) {
  return String(item?.mimeType || "").startsWith("image/");
}

export function formatBytes(bytes) {
  const size = Number(bytes) || 0;
  if (size <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const power = Math.min(Math.floor(Math.log(size) / Math.log(1024)), units.length - 1);
  const value = size / 1024 ** power;
  return `${value.toFixed(value >= 100 ? 0 : value >= 10 ? 1 : 2)} ${units[power]}`;
}

export function formatDate(dateValue) {
  return formatDateTime(dateValue);
}

export function effectiveDisplaySize(item) {
  const optimized = Number(item?.optimizedSize) || 0;
  const fallback = Number(item?.size || item?.originalSize) || 0;
  if (isImage(item) && optimized > 0) return optimized;
  return fallback;
}

export function monthLabel(monthValue) {
  const match = String(monthValue || "").match(/^(\d{4})-(\d{2})$/);
  if (!match) return monthValue || "";
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const date = new Date(Date.UTC(year, monthIndex, 1));
  return date.toLocaleDateString(undefined, { month: "long", year: "numeric" });
}

function mediaProxyUrl(item, { size = "", format = "" } = {}) {
  const id = String(item?._id || "").trim();
  if (!id) return "";
  if (!size && !format) return `/media/${id}`;
  return buildMediaVariantUrl(id, {
    size: size || "original",
    format: format || "auto",
  });
}

export function getSizeVariant(item, key) {
  if (!item) {
    return {
      width: 0,
      height: 0,
      size: 0,
      jpgUrl: "",
      webpUrl: "",
      avifUrl: "",
    };
  }

  if (String(key || "") === "original") {
    const originalVariant = item?.generatedSizes?.original || {};
    return {
      width: Number(item?.finalWidth || item?.width || originalVariant?.width) || 0,
      height: Number(item?.finalHeight || item?.height || originalVariant?.height) || 0,
      size: Number(originalVariant?.size || item?.size || item?.originalSize) || 0,
      jpgUrl: originalVariant?.jpgUrl || item?.originalUrl || item?.url || "",
      webpUrl: item?.webpUrl || originalVariant?.webpUrl || "",
      avifUrl: item?.avifUrl || originalVariant?.avifUrl || "",
    };
  }

  const variant = item?.generatedSizes?.[key] || {};
  return {
    width: Number(variant?.width) || 0,
    height: Number(variant?.height) || 0,
    size: Number(variant?.size) || 0,
    jpgUrl: variant?.jpgUrl || "",
    webpUrl: variant?.webpUrl || "",
    avifUrl: variant?.avifUrl || "",
  };
}

export function previewUrl(item) {
  if (!isImage(item)) return "";
  const proxy = mediaProxyUrl(item, { size: "original", format: "auto" });
  if (proxy) return proxy;
  const original = getSizeVariant(item, "original");
  return (
    original.jpgUrl ||
    original.webpUrl ||
    original.avifUrl ||
    ""
  );
}

export function originalMediaUrl(item) {
  const proxy = mediaProxyUrl(item, { size: "original", format: "jpg" });
  return proxy || item?.originalUrl || item?.url || "";
}

export function publicMediaUrl(item) {
  const proxy = mediaProxyUrl(item, { size: "original", format: "auto" });
  return proxy || item?.publicUrl || item?.url || item?.originalUrl || "";
}

export function dimensionsText(item) {
  const w = Number(item?.width) || 0;
  const h = Number(item?.height) || 0;
  if (!w || !h) return "-";
  return `${w} x ${h}`;
}

export function mergeById(current, incomingItems) {
  if (!Array.isArray(incomingItems) || incomingItems.length === 0) return current;
  const byId = new Map(incomingItems.map((it) => [String(it._id), it]));
  return current.map((item) => byId.get(String(item._id)) || item);
}

export async function readJson(res) {
  return res.json().catch(() => ({}));
}

const UPLOAD_STATUS_MESSAGES = {
  401: "Your session has expired. Sign in again and retry the upload.",
  403: "You do not have permission to upload files.",
  408: "The upload timed out on the server. Try again, or use a smaller file.",
  413: "File is too large for the server upload limit.",
  502: "The server could not be reached while uploading. Try again in a moment.",
  503: "The server is temporarily unavailable. Try again in a moment.",
  504: "The upload timed out on the server. Try again, or use a smaller file.",
};

/**
 * Explain a failed upload response. Uses the API's own `error` text when it
 * sent JSON; otherwise (e.g. an HTML error page from nginx) describes the
 * HTTP status so the admin never sees a bare "Upload failed".
 */
export function uploadErrorMessage(res, data, file) {
  const apiError = data && typeof data === "object" ? String(data.error || "").trim() : "";
  if (apiError) return apiError;
  const status = Number(res?.status) || 0;
  const known = UPLOAD_STATUS_MESSAGES[status];
  if (status === 413) {
    const sizeText = file?.size ? ` This file is ${formatBytes(file.size)}.` : "";
    return `File is too large for the server upload limit (HTTP 413).${sizeText}`;
  }
  if (known) return `${known} (HTTP ${status})`;
  if (status >= 500) return `The server hit an error while saving the upload. (HTTP ${status})`;
  return status ? `Upload failed. (HTTP ${status})` : "Upload failed.";
}

/** Explain an upload that never got a response (network drop, timeout, abort). */
export function uploadExceptionMessage(err) {
  if (!err) return "Upload failed.";
  if (err.name === "AbortError" || err.name === "TimeoutError") {
    return "The upload timed out before the server answered. Try again, or use a smaller file.";
  }
  if (err instanceof TypeError) {
    // fetch() rejects with a TypeError when the connection drops or the
    // server/proxy closes it mid-upload (often a size limit on large files).
    return "The upload was interrupted: the connection to the server was lost. Check your internet connection; for large files the server's upload limit may also be too low.";
  }
  return String(err.message || "").trim() || "Upload failed.";
}

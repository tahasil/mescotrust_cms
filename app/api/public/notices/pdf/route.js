import { NextResponse } from "next/server";
import { stat } from "node:fs/promises";
import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import Media from "@/models/Media";
import mediaDelivery from "@/lib/media/delivery";
import { isPrivateUpload } from "@/lib/privateUploads";
import { toAbsolutePath } from "@/lib/storage/localStorage";
import { fileToWebStream } from "@/lib/media/fileStream";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

const MEDIA_PATH_PATTERN = /^\/(?:api\/)?media\/[0-9a-f]{24}\/?$/i;
const MEDIA_ID_PATTERN = /^\/(?:api\/)?media\/([0-9a-f]{24})\/?$/i;

/**
 * Behind a reverse proxy `req.nextUrl.origin` is the internal listener
 * (http://localhost:3000), which the server itself usually cannot reach. Rebuild
 * the public origin from the forwarded headers, to tell this site's own
 * addresses from other websites.
 */
function resolveRequestOrigin(req) {
  const forwardedHost = String(
    req.headers.get("x-forwarded-host") || req.headers.get("host") || "",
  )
    .split(",")[0]
    .trim();

  if (forwardedHost) {
    const forwardedProto = String(req.headers.get("x-forwarded-proto") || "")
      .split(",")[0]
      .trim()
      .replace(/:$/, "");
    const protocol =
      forwardedProto || req.nextUrl.protocol.replace(/:$/, "") || "https";
    try {
      return new URL(`${protocol}://${forwardedHost}`).origin;
    } catch {}
  }

  const siteUrl = String(process.env.NEXT_PUBLIC_SITE_URL || "").trim();
  if (siteUrl) {
    try {
      return new URL(siteUrl).origin;
    } catch {}
  }

  return req.nextUrl.origin;
}

function isLocalUrl(sourceUrl, req, requestOrigin) {
  if (sourceUrl.origin === requestOrigin) return true;
  if (sourceUrl.origin === req.nextUrl.origin) return true;

  const hostHeader = req.headers.get("x-forwarded-host") || req.headers.get("host");
  if (hostHeader) {
    const hostWithPort = hostHeader.toLowerCase().trim();
    if (sourceUrl.host.toLowerCase() === hostWithPort) return true;
  }

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  if (siteUrl) {
    try {
      const parsedSiteUrl = new URL(siteUrl);
      if (sourceUrl.origin.toLowerCase() === parsedSiteUrl.origin.toLowerCase()) {
        return true;
      }
    } catch {}
  }

  return false;
}

function getSafeSource(req, requestOrigin) {
  const rawSource = String(req.nextUrl.searchParams.get("src") || "").trim();
  if (!rawSource) return null;

  let decodedSource;
  try {
    decodedSource = decodeURIComponent(rawSource);
  } catch {
    return null;
  }

  if (
    decodedSource.includes("\0") ||
    decodedSource.split(/[\\/]/).some((segment) => segment === "..")
  ) {
    return null;
  }

  let sourceUrl;
  try {
    sourceUrl = new URL(rawSource, requestOrigin);
  } catch {
    return null;
  }

  const isLocal = isLocalUrl(sourceUrl, req, requestOrigin);
  if (
    !isLocal &&
    (!["http:", "https:"].includes(sourceUrl.protocol) ||
      sourceUrl.username ||
      sourceUrl.password)
  ) {
    return null;
  }

  const pathname = sourceUrl.pathname;
  const isUploadedPdf =
    isLocal &&
    !isPrivateUpload(pathname) &&
    pathname.toLowerCase().startsWith("/uploads/") &&
    pathname.toLowerCase().endsWith(".pdf");
  const isMediaDocument = isLocal && MEDIA_PATH_PATTERN.test(pathname);
  if (isLocal && !isUploadedPdf && !isMediaDocument) return null;

  return { isLocal, isMediaDocument, isUploadedPdf, pathname, url: sourceUrl };
}

function inlineFileName(pathname) {
  let fileName = pathname.split("/").filter(Boolean).pop() || "notice.pdf";
  try {
    fileName = decodeURIComponent(fileName);
  } catch {}
  if (!fileName.toLowerCase().endsWith(".pdf")) fileName += ".pdf";
  return fileName.replace(/["\\\r\n]/g, "_");
}

function pdfResponseHeaders(pathname) {
  return new Headers({
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, no-cache, no-store, must-revalidate",
    "Content-Disposition": `inline; filename="${inlineFileName(pathname)}"`,
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'self'",
    "Content-Type": "application/pdf",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Strict-Transport-Security": "max-age=31536000; includeSubDomains; preload",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "SAMEORIGIN",
    "X-XSS-Protection": "0",
  });
}

/** Stream a PDF straight off local disk, honouring a single byte range. */
async function streamLocalPdf(absolutePath, fileNameSource, req) {
  try {
    const fileStat = await stat(absolutePath);
    if (!fileStat.isFile()) return null;

    const fileSize = fileStat.size;
    const rangeHeader = String(req?.headers?.get("range") || "").trim();
    const rangeMatch = rangeHeader.match(/^bytes=(\d*)-(\d*)$/i);
    const headers = pdfResponseHeaders(fileNameSource);

    if (rangeMatch) {
      const start = rangeMatch[1] ? Number(rangeMatch[1]) : 0;
      const requestedEnd = rangeMatch[2] ? Number(rangeMatch[2]) : fileSize - 1;
      const end = Math.min(requestedEnd, fileSize - 1);

      if (!Number.isInteger(start) || start < 0 || start >= fileSize || end < start) {
        headers.set("Content-Range", `bytes */${fileSize}`);
        return new NextResponse(null, { status: 416, headers });
      }

      const contentLength = end - start + 1;
      headers.set("Content-Length", String(contentLength));
      headers.set("Content-Range", `bytes ${start}-${end}/${fileSize}`);

      const stream = fileToWebStream(absolutePath, { start, end });
      return new NextResponse(stream, { status: 206, headers });
    }

    headers.set("Content-Length", String(fileSize));
    const stream = fileToWebStream(absolutePath);
    return new NextResponse(stream, { status: 200, headers });
  } catch {
    return null;
  }
}

async function tryServeLocalUploadedPdf(pathname, req) {
  // "Annual%20Report.pdf" in the address is "Annual Report.pdf" on disk.
  let filePath;
  try {
    filePath = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (
    !filePath.toLowerCase().startsWith("/uploads/") ||
    filePath.includes("\0") ||
    filePath.split(/[\\/]/).includes("..") ||
    isPrivateUpload(filePath)
  ) {
    return null;
  }

  return streamLocalPdf(toAbsolutePath(filePath.replace(/^\/+/, "")), pathname, req);
}

/**
 * Resolve `/media/<id>` documents from the database and stream them off disk.
 *
 * Read straight from disk: behind a reverse proxy the server usually can't reach its own address.
 */
async function tryServeLocalMediaPdf(source, req) {
  const match = MEDIA_ID_PATTERN.exec(String(source?.pathname || ""));
  if (!match) return null;

  const mediaId = match[1];
  if (!mongoose.Types.ObjectId.isValid(mediaId)) return null;

  let media;
  try {
    await connectDB();
    media = await Media.findById(mediaId).lean();
  } catch {
    return null;
  }
  if (!media) return null;

  const mimeType = String(media.mimeType || "").toLowerCase().trim();
  const storedUrl = String(
    mediaDelivery.pickVariantUrl(
      media,
      source.url.searchParams.get("size") || "",
      "original",
    ) || "",
  ).trim();
  const storageKey = storedUrl.split("?", 1)[0];
  const looksLikePdf =
    mimeType === "application/pdf" || storageKey.toLowerCase().endsWith(".pdf");

  // Documents that aren't PDFs (docx, xlsx, ...) or are kept somewhere else.
  if ((!looksLikePdf && (mimeType || storageKey)) || /^https?:\/\//i.test(storageKey)) {
    return openItDirectly();
  }

  if (!storageKey) return null;
  if (String(media.storageProvider || "local").toLowerCase() !== "local") return null;

  const fileName = media.filename || media.fileName || storageKey;
  return streamLocalPdf(
    toAbsolutePath(storageKey.replace(/^\/+/, "")),
    fileName,
    req,
  );
}

/** 415 makes PdfViewerModal open the document's own address instead of the viewer. */
function openItDirectly() {
  return NextResponse.json(
    { error: "This document can't be shown in the viewer." },
    { status: 415 },
  );
}

/**
 * Shows PDFs from this site only. It used to fetch any address it was given, so anyone could show
 * their own PDF under MESCO's address. Never fetch an address that comes with the request.
 */
export async function GET(req) {
  const requestOrigin = resolveRequestOrigin(req);
  const source = getSafeSource(req, requestOrigin);
  if (!source) {
    return NextResponse.json(
      { error: "A valid PDF URL is required." },
      { status: 400 },
    );
  }

  if (!source.isLocal) return openItDirectly();

  const response = source.isUploadedPdf
    ? await tryServeLocalUploadedPdf(source.pathname, req)
    : await tryServeLocalMediaPdf(source, req);
  if (response) return response;

  return NextResponse.json(
    { error: "The requested PDF could not be loaded." },
    { status: 404 },
  );
}

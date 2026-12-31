import path from "path";
import { stat } from "fs/promises";
import { NextResponse } from "next/server";
import { fileToWebStream } from "@/lib/media/fileStream";
import { isPrivateUpload } from "@/lib/privateUploads";
import { toAbsolutePath } from "@/lib/storage/localStorage";

export const dynamic = "force-dynamic";

const TYPES = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".gif": "image/gif",
  ".pdf": "application/pdf",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
};

/**
 * Files added to `public/uploads` while the site is running: alumni photos and fonts. A production
 * server only serves the ones that were there when it started, so without this a new photo is a 404 until
 * the next restart. Files people sent us (CVs) never go out here.
 */
export async function GET(_req, { params }) {
  const address = (params?.path || []).join("/");
  const segments = address.replace(/\\/g, "/").split("/");
  const type = TYPES[path.extname(address).toLowerCase()];
  const unsafe = segments.some((part) => !part || part.startsWith(".") || part.includes("\0"));
  if (!type || unsafe || isPrivateUpload(address)) return new NextResponse("Not found", { status: 404 });

  const absolutePath = toAbsolutePath(path.join("uploads", ...segments));
  const info = await stat(absolutePath).catch(() => null);
  if (!info?.isFile()) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(fileToWebStream(absolutePath), {
    headers: {
      "Content-Type": type,
      "Content-Length": String(info.size),
      "Cache-Control": "public, max-age=0, must-revalidate",
      "Last-Modified": info.mtime.toUTCString(),
    },
  });
}

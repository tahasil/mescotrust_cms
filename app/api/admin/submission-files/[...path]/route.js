import path from "path";
import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/apiAuth";
import { fileToWebStream } from "@/lib/media/fileStream";
import { UPLOAD_MIME_BY_EXT } from "@/lib/media/constants";
import { findPrivateUpload, privateUploadPermission } from "@/lib/privateUploads";

export const dynamic = "force-dynamic";

// Shown in the browser. Everything else (Word files, SVG) is downloaded.
const SHOWN = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"]);

const notFound = () => NextResponse.json({ error: "File not found" }, { status: 404 });

/** A CV or another file someone sent us. `/uploads/careers/...` and the like land here (next.config.js). */
export async function GET(req, { params }) {
  const address = (params?.path || []).join("/");
  const permission = privateUploadPermission(address);
  if (!permission) return notFound();

  const session = await requirePermission(req, permission);
  if (session instanceof NextResponse) {
    // The link is also in exported lists, so it may be opened by someone who isn't signed in yet.
    const isPage = String(req.headers.get("accept") || "").includes("text/html");
    if (session.status === 401 && isPage) {
      return new NextResponse(null, { status: 307, headers: { Location: "/admin/login", "Cache-Control": "no-store" } });
    }
    return session;
  }

  const file = await findPrivateUpload(address);
  if (!file) return notFound();
  const type = UPLOAD_MIME_BY_EXT[path.extname(file.name).toLowerCase()] || "application/octet-stream";
  return new NextResponse(fileToWebStream(file.absolutePath), {
    headers: {
      "Content-Type": type,
      "Content-Length": String(file.size),
      "Content-Disposition": `${SHOWN.has(type) ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}

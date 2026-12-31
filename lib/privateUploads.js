import path from "path";
import { mkdir, stat, writeFile } from "fs/promises";
import { toAbsolutePath } from "@/lib/storage/localStorage";

/**
 * Files people send us: CVs from Careers and Internships, and files sent through Form Builder forms.
 *
 * They're kept outside `public/`. Anything in there can be opened by whoever has the address, and a
 * production server only knows the files that were there when it started, so a new CV gave staff a 404.
 * The address stays `/uploads/careers/<file>`; next.config.js sends it to
 * `app/api/admin/submission-files`, which checks who is asking.
 */
const PERMISSION_BY_FOLDER = {
  careers: "submissions.view",
  internships: "submissions.view",
  forms: "form_builder.manage",
};

function privateRoot() {
  const configured = String(process.env.PRIVATE_UPLOADS_DIR || "").trim();
  return path.resolve(configured || path.join(process.cwd(), "private-uploads"));
}

/** "/uploads/Careers//cv.pdf" -> ["careers", "cv.pdf"], or null when it isn't one of these files. */
function privateSegments(address) {
  let text = String(address || "");
  try {
    text = decodeURIComponent(text);
  } catch {
    return null;
  }
  const segments = text.replace(/\\/g, "/").split("/").filter(Boolean);
  if (String(segments[0]).toLowerCase() === "uploads") segments.shift();
  const folder = String(segments.shift() || "").toLowerCase();
  if (!Object.hasOwn(PERMISSION_BY_FOLDER, folder) || segments.length === 0) return null;
  if (segments.some((part) => part === "." || part === ".." || part.includes("\0"))) return null;
  return [folder, ...segments];
}

export function isPrivateUpload(address) {
  return privateSegments(address) !== null;
}

/** The permission needed to open this file, or "" when it isn't a private file. */
export function privateUploadPermission(address) {
  const segments = privateSegments(address);
  return segments ? PERMISSION_BY_FOLDER[segments[0]] : "";
}

/** Saves a file and returns the address staff open it at. */
export async function savePrivateUpload(relativePath, buffer) {
  const segments = privateSegments(relativePath);
  if (!segments) throw new Error("Not a private upload folder");
  const target = path.join(privateRoot(), ...segments);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, buffer);
  return `/uploads/${segments.join("/")}`;
}

/**
 * Where the file is on disk. Files from before December 2026 may still be under `public/uploads`: move them to
 * the private folder, because there `/uploads/%63areers/<file>` gets past the check.
 */
export async function findPrivateUpload(address) {
  const segments = privateSegments(address);
  if (!segments) return null;
  const places = [path.join(privateRoot(), ...segments), toAbsolutePath(path.join("uploads", ...segments))];
  for (const absolutePath of places) {
    const info = await stat(absolutePath).catch(() => null);
    if (info?.isFile()) return { absolutePath, size: info.size, name: segments[segments.length - 1] };
  }
  return null;
}

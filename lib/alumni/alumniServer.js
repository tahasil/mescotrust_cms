import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import sharp from "sharp";
import { connectDB } from "@/lib/db";
import AlumniProfile from "@/models/AlumniProfile";
import AlumniSettings from "@/models/AlumniSettings";
import ThemeConfig from "@/models/ThemeConfig";
import { getRequestSiteUrl } from "@/lib/env";
import { sendAlumniEmail } from "@/lib/email";
import { getStorageAdapter } from "@/lib/storage";
import {
  SESSION_COOKIE_NAME,
  getAlumniCookieOptions,
  getAlumniKey,
  isSecureRequest,
  readAlumniSession,
  toViewer,
} from "@/lib/alumni/alumniAuth";
import { DEFAULT_ALUMNI_SETTINGS, normalizeSettings } from "@/lib/alumni/alumniRules";

/** Server-only helpers shared by the `/api/public/alumni` and `/api/admin/alumni` routes. */

export function jsonNoStore(body, init = {}) {
  return NextResponse.json(body, {
    ...init,
    headers: { "Cache-Control": "no-store", ...(init.headers || {}) },
  });
}

export function alumniUnavailable(reason) {
  if (reason) console.error("[alumni] unavailable:", reason);
  return jsonNoStore(
    { error: "The alumni network is temporarily unavailable. Please try again later." },
    { status: 503 },
  );
}

export function badRequest(error, fieldErrors) {
  return jsonNoStore({ error, ...(fieldErrors ? { fieldErrors } : {}) }, { status: 400 });
}

export async function readJsonBody(req) {
  try {
    const body = await req.json();
    return body && typeof body === "object" ? body : {};
  } catch {
    return {};
  }
}

export function firstError(errors) {
  const values = Object.values(errors || {});
  return values.length ? values[0] : "";
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

let settingsCache = { value: null, expiresAt: 0 };
const SETTINGS_TTL_MS = 15_000;

export async function loadAlumniSettings({ fresh = false } = {}) {
  if (!fresh && settingsCache.value && settingsCache.expiresAt > Date.now()) {
    return settingsCache.value;
  }
  await connectDB();
  const doc = await AlumniSettings.findOne({ key: "default" }).lean();
  const value = normalizeSettings(doc || DEFAULT_ALUMNI_SETTINGS);
  settingsCache = { value, expiresAt: Date.now() + SETTINGS_TTL_MS };
  return value;
}

export function clearAlumniSettingsCache() {
  settingsCache = { value: null, expiresAt: 0 };
}

// ---------------------------------------------------------------------------
// Session
// ---------------------------------------------------------------------------

/**
 * `{ key, session, profile, viewer }`. `key` is "" when NEXTAUTH_SECRET is
 * missing; `profile` is the member's lean document (or null); `viewer` feeds
 * the visibility rules. Works with a route `req` or a server page `cookies()`.
 */
export async function getAlumniViewer(source) {
  const key = getAlumniKey();
  const empty = { key, session: null, profile: null, viewer: toViewer(null, null) };
  if (!key) return empty;
  const token =
    typeof source?.cookies?.get === "function"
      ? source.cookies.get(SESSION_COOKIE_NAME)?.value
      : typeof source?.get === "function"
        ? source.get(SESSION_COOKIE_NAME)?.value
        : "";
  const session = token ? readAlumniSession(token, key) : null;
  if (!session) return empty;
  await connectDB();
  const profile = await AlumniProfile.findOne({ email: session.email }).lean();
  return { key, session, profile, viewer: toViewer(session, profile) };
}

export function setAlumniSessionCookie(res, req, token) {
  res.cookies.set(SESSION_COOKIE_NAME, token, getAlumniCookieOptions({ secure: isSecureRequest(req) }));
  return res;
}

export function clearAlumniSessionCookie(res, req) {
  res.cookies.set(
    SESSION_COOKIE_NAME,
    "",
    getAlumniCookieOptions({ secure: isSecureRequest(req), maxAgeSeconds: 0 }),
  );
  return res;
}

/** 401 when not signed in, 403 when signed in but not an approved member. */
export function requireMember(viewer) {
  if (!viewer.signedIn) {
    return jsonNoStore({ error: "Please sign in to the alumni network first.", code: "SIGN_IN" }, { status: 401 });
  }
  if (!viewer.member) {
    return jsonNoStore(
      { error: "Only approved alumni members can do this.", code: "NOT_MEMBER" },
      { status: 403 },
    );
  }
  return null;
}

// ---------------------------------------------------------------------------
// Photos
// ---------------------------------------------------------------------------

export const PHOTO_MAX_BYTES = 5 * 1024 * 1024;
const ACCEPTED_FORMATS = new Set(["jpeg", "png", "webp", "heif", "avif"]);

/**
 * Re-encodes an uploaded image as WebP. Re-encoding drops everything except
 * the pixels (location data, comments, anything smuggled in the file), and
 * reading it with sharp proves it really is an image.
 *
 * @returns {Promise<{url: string, storageKey: string}>}
 */
export async function saveAlumniImage(file, { folder = "profiles", size = 480, crop = true } = {}) {
  if (!file || typeof file.arrayBuffer !== "function") throw new UserFacingError("Choose a photo to upload.");
  if (file.size > PHOTO_MAX_BYTES) throw new UserFacingError("The photo is larger than 5 MB. Please choose a smaller one.");
  const input = Buffer.from(await file.arrayBuffer());

  let output;
  try {
    const image = sharp(input, { limitInputPixels: 40_000_000, failOn: "error" });
    const meta = await image.metadata();
    if (!ACCEPTED_FORMATS.has(meta.format)) throw new Error(`format ${meta.format}`);
    output = await image
      .rotate()
      .resize(
        crop
          ? { width: size, height: size, fit: "cover", position: "attention" }
          : { width: size, height: size, fit: "inside", withoutEnlargement: true },
      )
      .webp({ quality: 82 })
      .toBuffer();
  } catch {
    throw new UserFacingError("That file isn't a photo we can use. Please upload a JPG, PNG or WebP image.");
  }

  const storage = getStorageAdapter("local");
  const saved = await storage.saveBuffer({
    storageKey: `uploads/alumni/${folder}/${randomUUID()}.webp`,
    buffer: output,
  });
  return { url: saved.url, storageKey: saved.storageKey };
}

export async function deleteAlumniImage(image) {
  const key = String(image?.storageKey || "");
  if (!key.startsWith("uploads/alumni/")) return;
  await getStorageAdapter("local").deleteFile({ storageKey: key });
}

export class UserFacingError extends Error {}

// ---------------------------------------------------------------------------
// Emails and links
// ---------------------------------------------------------------------------

export async function getAlumniLinks(settings) {
  const siteUrl = await getRequestSiteUrl();
  const portalPath = settings?.portalPath || DEFAULT_ALUMNI_SETTINGS.portalPath;
  return {
    siteUrl,
    portalUrl: `${siteUrl}${portalPath}`,
    accountUrl: `${siteUrl}/alumni/account`,
    adminUrl: (tab, status) =>
      `${siteUrl}/admin/alumni?tab=${encodeURIComponent(tab)}${status ? `&status=${encodeURIComponent(status)}` : ""}`,
    postUrl: (id) => `${siteUrl}/alumni/posts/${id}`,
  };
}

async function orgName() {
  try {
    const theme = await ThemeConfig.findOne({}).select("siteTitle").lean();
    return theme?.siteTitle || "MESCO Trust";
  } catch {
    return "MESCO Trust";
  }
}

/** Best-effort: a mail failure never fails the save that triggered it. */
export async function sendAlumniNotice(details) {
  try {
    return await sendAlumniEmail({ orgName: await orgName(), ...details });
  } catch (err) {
    console.error("[alumni] email failed:", err?.message || err);
    return { delivered: false };
  }
}

export async function notifyAlumniAdmin(settings, details) {
  return sendAlumniNotice({ to: settings?.notifyEmail || "admin", ...details });
}

export { orgName as getAlumniOrgName };

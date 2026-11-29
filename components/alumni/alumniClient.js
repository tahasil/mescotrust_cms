"use client";

/**
 * Browser helpers for the alumni portal (UAT3 T3-14): one fetch wrapper for
 * the `/api/public/alumni` routes and small formatting helpers shared by the
 * account page, the profile and post pages and the Page Builder sections.
 */

export const ALUMNI_API = "/api/public/alumni";
export const ACCOUNT_PATH = "/alumni/account";

export const profileHref = (slug) => `/alumni/profile/${encodeURIComponent(slug)}`;
export const postHref = (id) => `/alumni/posts/${encodeURIComponent(id)}`;

/**
 * JSON fetch that never throws for HTTP errors. Resolves to
 * `{ ok, status, data, error, fieldErrors }`.
 */
export async function alumniFetch(path, { method = "GET", body, formData, signal } = {}) {
  const init = { method, cache: "no-store", credentials: "same-origin", signal, headers: {} };
  if (formData) init.body = formData;
  else if (body !== undefined) {
    init.headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(body);
  }
  try {
    const res = await fetch(path.startsWith("/") ? path : `${ALUMNI_API}/${path}`, init);
    const data = await res.json().catch(() => ({}));
    return {
      ok: res.ok,
      status: res.status,
      data,
      error: res.ok ? "" : data?.error || "Something went wrong. Please try again.",
      fieldErrors: data?.fieldErrors || {},
    };
  } catch (err) {
    if (err?.name === "AbortError") return { ok: false, status: 0, data: {}, error: "", aborted: true, fieldErrors: {} };
    return {
      ok: false,
      status: 0,
      data: {},
      error: "We couldn't reach the website. Check your connection and try again.",
      fieldErrors: {},
    };
  }
}

const dateFormatter = (options) => {
  try {
    return new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", ...options });
  } catch {
    return null;
  }
};
const DAY = dateFormatter({ day: "numeric", month: "short", year: "numeric" });
const DAY_TIME = dateFormatter({ weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

export function formatDay(value) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return "";
  return DAY ? DAY.format(date) : date.toDateString();
}

export function formatDayTime(value) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return "";
  return DAY_TIME ? DAY_TIME.format(date) : date.toString();
}

export function initials(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

/** "Software engineer at Infosys" from whichever parts are filled in. */
export function roleLine(profile = {}) {
  const job = String(profile.jobTitle || "").trim();
  const org = String(profile.organisation || "").trim();
  if (job && org) return `${job} at ${org}`;
  return job || org || String(profile.profession || "").trim();
}

export function placeLine(profile = {}) {
  return [profile.city, profile.country].map((part) => String(part || "").trim()).filter(Boolean).join(", ");
}

export function batchLine(profile = {}) {
  const parts = [];
  if (profile.institution) parts.push(profile.institution);
  if (profile.batchYear) parts.push(`Batch of ${profile.batchYear}`);
  return parts.join(" · ");
}

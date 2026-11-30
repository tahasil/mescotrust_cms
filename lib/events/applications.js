/**
 * Application deadline for student events (BRD "Latest Event Page": keep the
 * event and its application link prominent until the application deadline).
 * Pure functions only, so client components, API routes and the contract
 * tests can all use them.
 *
 * Rules:
 * - Only events with an `applicationDeadline` and RSVP turned off use these
 *   rules; everything else keeps the old Register behaviour.
 * - Applications are open from publication until the deadline (inclusive),
 *   whether or not the event has started.
 * - Dates are shown in India time so the server and the browser print the
 *   same text.
 */

import { MONTHS_SHORT } from "./months.js";

const INDIA_OFFSET_MS = 330 * 60 * 1000; // UTC+05:30, no daylight saving

/**
 * The admin date picker shows a time in the browser's own time zone, but the
 * deadline is always meant as India time. These two convert between the
 * picker's wall clock and the stored instant, so "12 Dec, 17:00" means 5 pm
 * in India wherever the admin is.
 */
export function indiaWallClockToInstant(value) {
  const local = toDate(value);
  if (!local) return null;
  return new Date(
    Date.UTC(local.getFullYear(), local.getMonth(), local.getDate(), local.getHours(), local.getMinutes()) -
      INDIA_OFFSET_MS,
  );
}

export function instantToIndiaWallClock(value) {
  const instant = toDate(value);
  if (!instant) return null;
  const shifted = new Date(instant.getTime() + INDIA_OFFSET_MS);
  return new Date(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth(),
    shifted.getUTCDate(),
    shifted.getUTCHours(),
    shifted.getUTCMinutes(),
  );
}

function toDate(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** `{ hasDeadline, open, deadline }` for an event at `now`. */
export function getApplicationState(event, now = new Date()) {
  const deadline = toDate(event?.applicationDeadline);
  if (!deadline || event?.rsvpEnabled) return { hasDeadline: false, open: false, deadline: null };
  return { hasDeadline: true, open: now.getTime() <= deadline.getTime(), deadline };
}

/** True when a registration for this event must be refused because the deadline passed. */
export function applicationsClosed(event, now = new Date()) {
  const state = getApplicationState(event, now);
  return state.hasDeadline && !state.open;
}

/**
 * "12 Dec 2026", or "12 Dec 2026, 5:00 pm" when the deadline isn't the end of
 * the day (23:59 India time).
 */
export function formatApplicationDeadline(value, { short = false } = {}) {
  const date = toDate(value);
  if (!date) return "";
  // India time by fixed offset and fixed month names, so the server and the
  // browser always print the same text.
  const india = new Date(date.getTime() + INDIA_OFFSET_MS);
  const dayMonth = `${india.getUTCDate()} ${MONTHS_SHORT[india.getUTCMonth()]}`;
  if (short) return dayMonth;
  const day = `${dayMonth} ${india.getUTCFullYear()}`;
  const hours = india.getUTCHours();
  const minutes = india.getUTCMinutes();
  if (hours === 23 && minutes === 59) return day;
  const hour12 = hours % 12 || 12;
  return `${day}, ${hour12}:${String(minutes).padStart(2, "0")} ${hours < 12 ? "am" : "pm"}`;
}

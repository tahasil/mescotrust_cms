import { MONTHS_LONG, MONTHS_SHORT } from "@/lib/events/months";

export function getEventImageSources(event) {
  const desktop = (event?.featuredImageDesktop || "").trim();
  const mobile = (event?.featuredImageMobile || "").trim() || desktop;
  return { desktop, mobile };
}

export function formatEventDayDate(dateVal) {
  if (!dateVal) return "";
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getUTCDate()} ${MONTHS_SHORT[d.getUTCMonth()]}, ${d.getUTCFullYear()}`;
}

export function formatEventDateRange(startDate, endDate) {
  const toParts = (value) => {
    if (!value) return null;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    return {
      day: date.getUTCDate(),
      month: date.getUTCMonth(),
      year: date.getUTCFullYear(),
    };
  };
  const start = toParts(startDate);
  const end = toParts(endDate);

  if (!start && !end) return "";
  if (!start || !end) {
    const date = start || end;
    return `${date.day} ${MONTHS_LONG[date.month]} ${date.year}`;
  }
  if (
    start.day === end.day &&
    start.month === end.month &&
    start.year === end.year
  ) {
    return `${start.day} ${MONTHS_LONG[start.month]} ${start.year}`;
  }
  if (start.month === end.month && start.year === end.year) {
    return `${start.day}\u2013${end.day} ${MONTHS_LONG[start.month]} ${start.year}`;
  }
  if (start.year === end.year) {
    return `${start.day} ${MONTHS_LONG[start.month]}\u2013${end.day} ${MONTHS_LONG[end.month]} ${start.year}`;
  }
  return `${start.day} ${MONTHS_LONG[start.month]} ${start.year}\u2013${end.day} ${MONTHS_LONG[end.month]} ${end.year}`;
}

// The time field is one free-text range ("11:00 - 08:00"). For an event that
// runs over several days that reads as ending before it starts, so each time
// gets its own day: "11:00, 31 Dec – 08:00, 2 Jan". Single-day events keep
// the text as entered.
export function formatEventTimeText(event) {
  const raw = (event?.time || "").toString().trim();
  const start = toValidDate(event?.startDate);
  const end = toValidDate(event?.endDate);
  if (!raw || !start || !end) return raw;
  const sameDay =
    start.getUTCFullYear() === end.getUTCFullYear() &&
    start.getUTCMonth() === end.getUTCMonth() &&
    start.getUTCDate() === end.getUTCDate();
  const parts = splitEventTimeRange(raw);
  if (sameDay || parts.length !== 2) return raw;
  const day = (date) => `${date.getUTCDate()} ${MONTHS_SHORT[date.getUTCMonth()]}`;
  return `${parts[0]}, ${day(start)} – ${parts[1]}, ${day(end)}`;
}

export function formatEventDateTimeLine(event) {
  const datePart = formatEventDateRange(event?.startDate, event?.endDate);
  const timePart = formatEventTimeText(event);
  if (datePart && timePart) return `${datePart} | ${timePart}`;
  return datePart || timePart;
}

export function getEventStartTimeText(timeValue) {
  const [startTime] = splitEventTimeRange(timeValue);
  return startTime || "";
}

export function getEventEndTimeText(timeValue) {
  const [, endTime] = splitEventTimeRange(timeValue);
  return endTime || "";
}

export function formatLocationLine(event) {
  if (event?.isOnline) return "Online";
  const loc = (event?.location || "").trim();
  return loc || "";
}

function toValidDate(value) {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function splitEventTimeRange(timeValue) {
  const raw = (timeValue || "").toString().trim();
  if (!raw) return [];
  return raw
    .split(/\s*(?:\u2013|-|to)\s*/i)
    .map((part) => part.trim())
    .filter(Boolean);
}

function parseTimePartToMinutes(timePart) {
  const raw = (timePart || "")
    .toString()
    .trim()
    .replace(/\./g, ":");
  if (!raw) return null;

  const match = raw.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i);
  if (!match) return null;

  let hours = Number(match[1]);
  const minutes = match[2] != null ? Number(match[2]) : 0;
  const meridiem = (match[3] || "").toLowerCase();

  if (
    Number.isNaN(hours) ||
    Number.isNaN(minutes) ||
    minutes < 0 ||
    minutes > 59
  ) {
    return null;
  }

  if (meridiem) {
    if (hours < 1 || hours > 12) return null;
    if (hours === 12) hours = 0;
    if (meridiem === "pm") hours += 12;
  } else if (hours < 0 || hours > 23) {
    return null;
  }

  return hours * 60 + minutes;
}

function parseEventTimeRange(timeValue) {
  const [start, end] = splitEventTimeRange(timeValue);
  return {
    startMinutes: parseTimePartToMinutes(start),
    endMinutes: parseTimePartToMinutes(end),
  };
}

function hasExplicitUtcTime(dateValue) {
  return (
    dateValue.getUTCHours() !== 0 ||
    dateValue.getUTCMinutes() !== 0 ||
    dateValue.getUTCSeconds() !== 0 ||
    dateValue.getUTCMilliseconds() !== 0
  );
}

function atUtcDayTime(dateValue, minutesFromMidnight = null, endOfDay = false) {
  const d = toValidDate(dateValue);
  if (!d) return null;

  // Prefer the persisted timestamp when DB already stores exact date-time.
  if (hasExplicitUtcTime(d)) return d;

  if (Number.isFinite(minutesFromMidnight)) {
    const hour = Math.floor(minutesFromMidnight / 60);
    const minute = minutesFromMidnight % 60;
    return new Date(
      Date.UTC(
        d.getUTCFullYear(),
        d.getUTCMonth(),
        d.getUTCDate(),
        hour,
        minute,
        0,
        0,
      ),
    );
  }

  return new Date(
    Date.UTC(
      d.getUTCFullYear(),
      d.getUTCMonth(),
      d.getUTCDate(),
      endOfDay ? 23 : 0,
      endOfDay ? 59 : 0,
      endOfDay ? 59 : 0,
      endOfDay ? 999 : 0,
    ),
  );
}

/**
 * Mirrors events listing logic:
 * - if endDate exists, event is past when current time is after endDate(+end time)
 * - otherwise fallback to startDate for past detection
 */
export function isEventPast(event, baseDate = new Date()) {
  const now = toValidDate(baseDate) || new Date();
  const { endMinutes } = parseEventTimeRange(event?.time);
  const endDate = toValidDate(event?.endDate);
  if (endDate) {
    const endAt = atUtcDayTime(endDate, endMinutes, true);
    return endAt ? endAt < now : false;
  }

  const startDate = toValidDate(event?.startDate);
  if (startDate) {
    const fallbackEndAt = atUtcDayTime(startDate, endMinutes, true);
    return fallbackEndAt ? fallbackEndAt < now : false;
  }

  return false;
}

function atUtcDayStart(value) {
  const date = toValidDate(value);
  if (!date) return null;
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
}

/**
 * Date-only listing status. Start and end dates are inclusive, so an event
 * running 1–31 July remains live for the complete day on 31 July.
 */
export function getEventDateStatus(event, baseDate = new Date()) {
  const today = atUtcDayStart(baseDate) || atUtcDayStart(new Date());
  const start = atUtcDayStart(event?.startDate);
  const end = atUtcDayStart(event?.endDate) || start;

  if (!start && !end) return "undated";
  if (end && end < today) return "past";
  if (start && start > today) return "upcoming";
  if (start && end && start <= today && end >= today) return "live";
  return "undated";
}

/** The moment the event starts, or null when it has no start date. */
export function getEventStartAt(event) {
  const { startMinutes } = parseEventTimeRange(event?.time);
  return atUtcDayTime(event?.startDate, startMinutes, false);
}

/** The moment the event ends, falling back to the end of its start day. */
export function getEventEndAt(event) {
  const { endMinutes } = parseEventTimeRange(event?.time);
  return atUtcDayTime(event?.endDate || event?.startDate, endMinutes, true);
}

/**
 * Registration should open only on/after the configured event start date-time.
 * If no startDate is configured, do not block registration by schedule.
 */
export function isEventStarted(event, baseDate = new Date()) {
  const now = toValidDate(baseDate) || new Date();
  const { startMinutes } = parseEventTimeRange(event?.time);
  const startDate = toValidDate(event?.startDate);
  if (!startDate) return true;
  const startAt = atUtcDayTime(startDate, startMinutes, false);
  return startAt ? startAt <= now : true;
}

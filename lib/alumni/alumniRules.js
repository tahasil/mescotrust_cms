/**
 * Alumni portal rules (UAT3 T3-14, BRD-21). See docs/ALUMNI_PORTAL_PLAN.md.
 *
 * Pure: relative imports only, no database, no Next.js `@/` alias, so
 * scripts/test-alumni-contracts.js can require it and client components can
 * import the constants. Every value from a visitor goes through one of the
 * `normalize*` functions here before it is saved, and every record leaves the
 * server through one of the `toPublic*` whitelists, so a private field can't
 * leak just because a query or a model changes.
 */

import { COUNTRY_NAMES } from "./countries.js";
import { isValidPersonName, isValidPhoneNumber, PHONE_ERROR, hasWords, WORDS_ERROR } from "../formValidation.js";

export const PROFILE_STATUSES = ["pending", "approved", "rejected", "archived"];
export const PROFILE_STATUS_LABELS = {
  pending: "Waiting for approval",
  approved: "Approved",
  rejected: "Not approved",
  archived: "Archived",
};

export const POST_TYPES = ["job", "story", "community", "meetup"];
export const POST_TYPE_LABELS = {
  job: "Job",
  story: "Story",
  community: "Community",
  meetup: "Meetup",
};
export const POST_STATUSES = ["pending", "published", "rejected", "hidden"];
export const POST_STATUS_LABELS = {
  pending: "Waiting for approval",
  published: "Published",
  rejected: "Not approved",
  hidden: "Hidden",
};
export const REPLY_STATUSES = ["published", "pending", "hidden"];

export const JOB_WORK_TYPES = [
  { value: "full_time", label: "Full-time" },
  { value: "part_time", label: "Part-time" },
  { value: "contract", label: "Contract" },
  { value: "internship", label: "Internship" },
  { value: "volunteer", label: "Volunteer" },
];
const JOB_WORK_TYPE_VALUES = JOB_WORK_TYPES.map((item) => item.value);

export const VISIBILITY_OPTIONS = [
  { value: "public", label: "Everyone" },
  { value: "members", label: "Signed-in alumni only" },
];
const VISIBILITY_VALUES = VISIBILITY_OPTIONS.map((item) => item.value);

export const LIMITS = Object.freeze({
  fullName: 100,
  phone: 20,
  institution: 120,
  course: 120,
  city: 80,
  country: 80,
  profession: 80,
  jobTitle: 120,
  organisation: 120,
  bio: 600,
  url: 500,
  featuredQuote: 240,
  adminNotes: 2000,
  reason: 500,
  postTitle: 150,
  postBody: 5000,
  replyBody: 2000,
  location: 120,
  venue: 160,
  listItem: 120,
  listLength: 60,
  tag: 40,
});

export const MIN_BATCH_YEAR = 1940;
/** Current students can join with the year they expect to finish. */
export function getMaxBatchYear(now = new Date()) {
  return now.getFullYear() + 6;
}

export const DIRECTORY_PAGE_SIZE = 24;
export const POSTS_PAGE_SIZE = 12;
export const REPLIES_LIMIT = 200;

export const DEFAULT_PROFESSIONS = Object.freeze([
  "Education and teaching",
  "Healthcare and medicine",
  "Engineering and technology",
  "Business, finance and accounts",
  "Law",
  "Government and public service",
  "Social work and NGOs",
  "Media and communications",
  "Arts and design",
  "Science and research",
  "Entrepreneur or own business",
  "Higher studies",
  "Homemaker",
  "Other",
]);

export const DEFAULT_ALUMNI_SETTINGS = Object.freeze({
  registrationOpen: true,
  institutions: [],
  professions: [...DEFAULT_PROFESSIONS],
  directoryVisibility: "public",
  boardVisibility: "members",
  postsNeedApproval: true,
  repliesNeedApproval: false,
  memberPostTypes: [...POST_TYPES],
  meetupEventTag: "alumni",
  notifyEmail: "",
  portalPath: "/alumni",
});

export const COUNTRIES = COUNTRY_NAMES;

// ---------------------------------------------------------------------------
// Text and link cleaning
// ---------------------------------------------------------------------------

const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

/** Plain text: no tags, no control characters, single spaces, capped. */
export function cleanLine(value, max = 200) {
  if (value == null) return "";
  return String(value)
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, "")
    .replace(/<[^>]+>/g, "")
    .replace(CONTROL_CHARS, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max)
    .trim();
}

/** Multi-line plain text: keeps paragraph breaks (at most one blank line). */
export function cleanText(value, max = 2000) {
  if (value == null) return "";
  return String(value)
    .replace(/\r\n?/g, "\n")
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, "")
    .replace(/<[^>]+>/g, "")
    .replace(CONTROL_CHARS, "")
    .split("\n")
    .map((line) => line.replace(/[ \t\f\v]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, max)
    .trim();
}

export function normalizeEmail(value) {
  return String(value ?? "").trim().toLowerCase();
}

export function isValidEmail(value) {
  const email = String(value ?? "");
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

/** Absolute http(s) link, or "" when the value is anything else. */
export function cleanWebLink(value) {
  const raw = String(value ?? "").trim();
  if (!raw || raw.length > LIMITS.url) return "";
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return "";
    if (!url.hostname || !url.hostname.includes(".")) return "";
    if (url.username || url.password) return "";
    return url.toString();
  } catch {
    return "";
  }
}

/** LinkedIn profile or company link only. Adds https:// when it was left off. */
export function cleanLinkedInUrl(value) {
  let raw = String(value ?? "").trim();
  if (!raw) return "";
  if (!/^[a-z][a-z0-9+.-]*:/i.test(raw)) raw = `https://${raw.replace(/^\/+/, "")}`;
  const link = cleanWebLink(raw);
  if (!link) return "";
  const host = new URL(link).hostname.toLowerCase();
  if (host !== "linkedin.com" && !host.endsWith(".linkedin.com")) return "";
  return link.replace(/^http:/, "https:");
}

export function cleanPhone(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  if (!isValidPhoneNumber(raw)) return "";
  return raw.replace(/\s+/g, " ").slice(0, LIMITS.phone);
}

export function escapeRegex(value) {
  return String(value ?? "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** "Fatima Khan" -> "fatima-khan-3f9a1c". The suffix keeps slugs unguessable and unique. */
export function buildProfileSlug(fullName, suffix) {
  const base = String(fullName ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  const tail = String(suffix ?? "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 12);
  return [base || "member", tail].filter(Boolean).join("-");
}

export function isValidSlug(value) {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(String(value ?? "")) && String(value).length <= 80;
}

export function isValidObjectId(value) {
  return /^[a-f0-9]{24}$/i.test(String(value ?? ""));
}

function cleanList(value, { max = LIMITS.listLength, itemMax = LIMITS.listItem } = {}) {
  const items = Array.isArray(value) ? value : String(value ?? "").split("\n");
  const seen = new Set();
  const out = [];
  for (const item of items) {
    const text = cleanLine(item, itemMax);
    const key = text.toLowerCase();
    if (!text || seen.has(key)) continue;
    seen.add(key);
    out.push(text);
    if (out.length >= max) break;
  }
  return out;
}

/** Case-insensitive pick from a list; returns the list's own spelling, or "". */
function pickFromList(value, list) {
  const wanted = cleanLine(value, 200).toLowerCase();
  if (!wanted) return "";
  return list.find((item) => item.toLowerCase() === wanted) || "";
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export function normalizePortalPath(value) {
  const raw = String(value ?? "").trim();
  if (!raw.startsWith("/") || raw.startsWith("//")) return DEFAULT_ALUMNI_SETTINGS.portalPath;
  const path = raw.split(/[?#]/)[0].replace(/\/{2,}/g, "/").replace(/\/$/, "") || "/";
  return /^[a-z0-9/_-]+$/i.test(path) ? path : DEFAULT_ALUMNI_SETTINGS.portalPath;
}

export function normalizeSettings(input = {}) {
  const source = input && typeof input === "object" ? input : {};
  const pick = (key) => (source[key] === undefined ? DEFAULT_ALUMNI_SETTINGS[key] : source[key]);
  const professions = cleanList(pick("professions"));
  const memberPostTypes = (Array.isArray(pick("memberPostTypes")) ? pick("memberPostTypes") : [])
    .map((type) => String(type || "").trim().toLowerCase())
    .filter((type, index, all) => POST_TYPES.includes(type) && all.indexOf(type) === index);
  const notifyEmail = normalizeEmail(pick("notifyEmail"));

  return {
    registrationOpen: pick("registrationOpen") !== false,
    institutions: cleanList(pick("institutions")),
    professions: professions.length ? professions : [...DEFAULT_PROFESSIONS],
    directoryVisibility: VISIBILITY_VALUES.includes(pick("directoryVisibility"))
      ? pick("directoryVisibility")
      : DEFAULT_ALUMNI_SETTINGS.directoryVisibility,
    boardVisibility: VISIBILITY_VALUES.includes(pick("boardVisibility"))
      ? pick("boardVisibility")
      : DEFAULT_ALUMNI_SETTINGS.boardVisibility,
    postsNeedApproval: pick("postsNeedApproval") !== false,
    repliesNeedApproval: pick("repliesNeedApproval") === true,
    memberPostTypes,
    meetupEventTag:
      cleanLine(pick("meetupEventTag"), LIMITS.tag).toLowerCase() ||
      DEFAULT_ALUMNI_SETTINGS.meetupEventTag,
    notifyEmail: isValidEmail(notifyEmail) ? notifyEmail : "",
    portalPath: normalizePortalPath(pick("portalPath")),
  };
}

/** What any visitor's browser may know about the settings. */
export function toPublicSettings(settings) {
  const s = normalizeSettings(settings);
  return {
    registrationOpen: s.registrationOpen,
    institutions: s.institutions,
    professions: s.professions,
    countries: COUNTRIES,
    directoryVisibility: s.directoryVisibility,
    boardVisibility: s.boardVisibility,
    postsNeedApproval: s.postsNeedApproval,
    repliesNeedApproval: s.repliesNeedApproval,
    memberPostTypes: s.memberPostTypes,
    portalPath: s.portalPath,
    minBatchYear: MIN_BATCH_YEAR,
    maxBatchYear: getMaxBatchYear(),
  };
}

// ---------------------------------------------------------------------------
// Visibility
// ---------------------------------------------------------------------------

/**
 * `viewer` is `{ signedIn, member }`: `member` means an approved profile.
 */
export function canViewDirectory(settings, viewer = {}) {
  const s = normalizeSettings(settings);
  return s.directoryVisibility === "public" || viewer.member === true;
}

/** Stories are always public; the other post types follow the board setting. */
export function canViewPostType(type, settings, viewer = {}) {
  if (type === "story") return true;
  const s = normalizeSettings(settings);
  return s.boardVisibility === "public" || viewer.member === true;
}

export function canMemberPostType(type, settings) {
  return normalizeSettings(settings).memberPostTypes.includes(type);
}

/** Search engines only index stories; profiles and the rest stay out. */
export function isIndexablePostType(type) {
  return type === "story";
}

/** A job whose closing date is before today is closed (still opens by link). */
export function isJobClosed(post, now = new Date()) {
  const closesAt = post?.job?.closesAt ? new Date(post.job.closesAt) : null;
  if (!closesAt || Number.isNaN(closesAt.getTime())) return false;
  const endOfDay = new Date(closesAt);
  endOfDay.setHours(23, 59, 59, 999);
  return endOfDay.getTime() < now.getTime();
}

// ---------------------------------------------------------------------------
// Profiles
// ---------------------------------------------------------------------------

/**
 * Cleans a member's own profile form. Returns `{ value, errors }`; `errors`
 * maps field names to a message the form can show next to the field.
 */
export function normalizeProfileInput(input = {}, settings = {}, now = new Date()) {
  const s = normalizeSettings(settings);
  const source = input && typeof input === "object" ? input : {};
  const errors = {};

  const fullName = cleanLine(source.fullName, LIMITS.fullName);
  if (fullName.length < 2) errors.fullName = "Enter your full name.";
  else if (!isValidPersonName(fullName)) errors.fullName = "Enter your name without numbers or symbols.";

  let institution = cleanLine(source.institution, LIMITS.institution);
  if (s.institutions.length) {
    institution = pickFromList(institution, s.institutions);
    if (!institution) errors.institution = "Choose your school, college or programme.";
  } else if (!institution) {
    errors.institution = "Enter your school, college or programme.";
  }

  const batchYear = Number(source.batchYear);
  const maxYear = getMaxBatchYear(now);
  const validYear =
    Number.isInteger(batchYear) && batchYear >= MIN_BATCH_YEAR && batchYear <= maxYear;
  if (!validYear) errors.batchYear = `Enter the year you finished (${MIN_BATCH_YEAR} to ${maxYear}).`;

  const country = pickFromList(source.country, COUNTRIES);
  if (!country) errors.country = "Choose your country.";

  const profession = pickFromList(source.profession, s.professions);
  if (!profession) errors.profession = "Choose your field of work.";

  const phoneRaw = String(source.phone ?? "").trim();
  const phone = cleanPhone(phoneRaw);
  if (phoneRaw && !phone) errors.phone = `${PHONE_ERROR}. You can also leave it empty.`;

  const linkedinRaw = String(source.linkedinUrl ?? "").trim();
  const linkedinUrl = cleanLinkedInUrl(linkedinRaw);
  if (linkedinRaw && !linkedinUrl) {
    errors.linkedinUrl = "Enter a LinkedIn link (linkedin.com/in/...), or leave it empty.";
  }

  if (source.consent !== true) {
    errors.consent = "Please agree so we can list you in the alumni network.";
  }

  return {
    errors,
    value: {
      fullName,
      phone,
      institution,
      batchYear: validYear ? batchYear : null,
      course: cleanLine(source.course, LIMITS.course),
      country,
      city: cleanLine(source.city, LIMITS.city),
      profession,
      jobTitle: cleanLine(source.jobTitle, LIMITS.jobTitle),
      organisation: cleanLine(source.organisation, LIMITS.organisation),
      bio: cleanText(source.bio, LIMITS.bio),
      linkedinUrl,
      showInDirectory: source.showInDirectory !== false,
      showEmailToMembers: source.showEmailToMembers === true,
    },
  };
}

/**
 * Card and profile fields anyone allowed to see the directory may see.
 * Email is added only when `includeEmail` is true (a member looking at a
 * profile whose owner chose to share it). Phone, admin notes, status reasons
 * and the consent record never leave the server.
 */
export function toPublicProfile(doc = {}, { includeEmail = false, includeBio = true } = {}) {
  const profile = {
    slug: String(doc.slug || ""),
    fullName: String(doc.fullName || ""),
    photoUrl: String(doc?.photo?.url || ""),
    institution: String(doc.institution || ""),
    batchYear: Number.isInteger(doc.batchYear) ? doc.batchYear : null,
    course: String(doc.course || ""),
    country: String(doc.country || ""),
    city: String(doc.city || ""),
    profession: String(doc.profession || ""),
    jobTitle: String(doc.jobTitle || ""),
    organisation: String(doc.organisation || ""),
    linkedinUrl: cleanLinkedInUrl(doc.linkedinUrl),
    featuredQuote: doc.featured ? String(doc.featuredQuote || "") : "",
  };
  if (includeBio) profile.bio = String(doc.bio || "");
  if (includeEmail && doc.showEmailToMembers === true && isValidEmail(doc.email)) {
    profile.email = normalizeEmail(doc.email);
  }
  return profile;
}

/** The signed-in member's own record, for their account page. */
export function toOwnProfile(doc = {}) {
  return {
    ...toPublicProfile(doc),
    email: normalizeEmail(doc.email),
    phone: String(doc.phone || ""),
    status: PROFILE_STATUSES.includes(doc.status) ? doc.status : "pending",
    rejectionReason: doc.status === "rejected" ? String(doc.rejectionReason || "") : "",
    showInDirectory: doc.showInDirectory !== false,
    showEmailToMembers: doc.showEmailToMembers === true,
    createdAt: doc.createdAt || null,
  };
}

/** Mongo filter: who appears in the directory, search and showcase. */
export function getListedProfileFilter() {
  return { status: "approved", showInDirectory: { $ne: false } };
}

export function buildDirectoryQuery(params = {}) {
  const filter = getListedProfileFilter();
  const q = cleanLine(params.q, 80);
  if (q) {
    const regex = new RegExp(escapeRegex(q), "i");
    filter.$or = [
      { fullName: regex },
      { organisation: regex },
      { jobTitle: regex },
      { city: regex },
      { course: regex },
    ];
  }
  const institution = cleanLine(params.institution, LIMITS.institution);
  if (institution) filter.institution = institution;
  const batch = Number(params.batch);
  if (Number.isInteger(batch) && batch >= MIN_BATCH_YEAR && batch <= getMaxBatchYear()) {
    filter.batchYear = batch;
  }
  const country = pickFromList(params.country, COUNTRIES);
  if (country) filter.country = country;
  const profession = cleanLine(params.profession, LIMITS.profession);
  if (profession) filter.profession = profession;
  return filter;
}

// ---------------------------------------------------------------------------
// Posts and replies
// ---------------------------------------------------------------------------

function parseDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Cleans a post from a member or an admin. `allowedTypes` limits the type
 * (members: the setting; admins: every type).
 */
export function normalizePostInput(input = {}, { allowedTypes = POST_TYPES, now = new Date() } = {}) {
  const source = input && typeof input === "object" ? input : {};
  const errors = {};
  const type = String(source.type || "").trim().toLowerCase();
  if (!POST_TYPES.includes(type) || !allowedTypes.includes(type)) {
    errors.type = "Choose what kind of post this is.";
  }

  const title = cleanLine(source.title, LIMITS.postTitle);
  if (title.length < 4) errors.title = "Add a title (at least 4 characters).";
  else if (!hasWords(title)) errors.title = WORDS_ERROR;
  const body = cleanText(source.body, LIMITS.postBody);
  if (body.length < 20) errors.body = "Write a little more (at least 20 characters).";
  else if (!hasWords(body)) errors.body = WORDS_ERROR;

  const value = { type, title, body, job: null, meetup: null };

  if (type === "job") {
    const organisation = cleanLine(source?.job?.organisation, LIMITS.organisation);
    if (!organisation) errors["job.organisation"] = "Add the organisation.";
    const workType = String(source?.job?.workType || "").trim();
    const applyRaw = String(source?.job?.applyUrl ?? "").trim();
    const applyUrl = cleanWebLink(applyRaw);
    if (applyRaw && !applyUrl) errors["job.applyUrl"] = "Enter a full link starting with https://";
    const applyEmail = normalizeEmail(source?.job?.applyEmail);
    if (applyEmail && !isValidEmail(applyEmail)) errors["job.applyEmail"] = "Enter a valid email.";
    if (!applyUrl && !applyEmail) {
      errors["job.applyUrl"] = errors["job.applyUrl"] || "Add a link or an email for applying.";
    }
    const closesAt = parseDate(source?.job?.closesAt);
    value.job = {
      organisation,
      location: cleanLine(source?.job?.location, LIMITS.location),
      workType: JOB_WORK_TYPE_VALUES.includes(workType) ? workType : "full_time",
      applyUrl,
      applyEmail: isValidEmail(applyEmail) ? applyEmail : "",
      closesAt,
    };
  }

  if (type === "meetup") {
    const startsAt = parseDate(source?.meetup?.startsAt);
    if (!startsAt) errors["meetup.startsAt"] = "Choose the date and time.";
    else if (startsAt.getTime() < now.getTime() - 60 * 60 * 1000) {
      errors["meetup.startsAt"] = "Choose a date in the future.";
    }
    const isOnline = source?.meetup?.isOnline === true;
    const city = cleanLine(source?.meetup?.city, LIMITS.city);
    const venue = cleanLine(source?.meetup?.venue, LIMITS.venue);
    const joinRaw = String(source?.meetup?.joinUrl ?? "").trim();
    const joinUrl = cleanWebLink(joinRaw);
    if (joinRaw && !joinUrl) errors["meetup.joinUrl"] = "Enter a full link starting with https://";
    if (!isOnline && !city) errors["meetup.city"] = "Add the city.";
    value.meetup = { startsAt, isOnline, city, venue, joinUrl };
  }

  return { value, errors };
}

export function normalizeReplyInput(input = {}) {
  const body = cleanText(input?.body, LIMITS.replyBody);
  return body.length < 2
    ? { value: null, errors: { body: "Write a reply first." } }
    : { value: { body }, errors: {} };
}

function iso(value) {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date.toISOString() : null;
}

/** First `max` characters, ended on a whole word with an ellipsis when cut. */
export function excerptOf(text, max = 220) {
  const flat = String(text || "").replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,.;:!?-]+$/, "")}…`;
}

/** Post fields for the public board. Author email is never included. */
export function toPublicPost(doc = {}, { includeBody = true, now = new Date() } = {}) {
  const type = POST_TYPES.includes(doc.type) ? doc.type : "community";
  const author = doc.authorProfile && typeof doc.authorProfile === "object" ? doc.authorProfile : null;
  const authorIsListed =
    author && author.status === "approved" && author.showInDirectory !== false && author.slug;
  const post = {
    id: String(doc._id || doc.id || ""),
    type,
    title: String(doc.title || ""),
    imageUrl: String(doc?.image?.url || ""),
    authorName:
      doc.authorType === "admin"
        ? String(doc.authorName || "MESCO Trust")
        : String(author?.fullName || doc.authorName || "Alumni member"),
    authorSlug: doc.authorType === "admin" || !authorIsListed ? "" : String(author.slug),
    authorBatch: author && Number.isInteger(author.batchYear) ? author.batchYear : null,
    authorPhotoUrl: authorIsListed ? String(author?.photo?.url || "") : "",
    publishedAt: iso(doc.publishedAt || doc.createdAt),
    replyCount: Math.max(0, Number(doc.replyCount) || 0),
    excerpt: excerptOf(doc.body, 220),
  };
  if (includeBody) post.body = String(doc.body || "");
  if (type === "job" && doc.job) {
    post.job = {
      organisation: String(doc.job.organisation || ""),
      location: String(doc.job.location || ""),
      workType: String(doc.job.workType || ""),
      workTypeLabel:
        JOB_WORK_TYPES.find((item) => item.value === doc.job.workType)?.label || "",
      applyUrl: cleanWebLink(doc.job.applyUrl),
      applyEmail: isValidEmail(doc.job.applyEmail) ? normalizeEmail(doc.job.applyEmail) : "",
      closesAt: iso(doc.job.closesAt),
      closed: isJobClosed(doc, now),
    };
  }
  if (type === "meetup" && doc.meetup) {
    post.meetup = {
      startsAt: iso(doc.meetup.startsAt),
      isOnline: doc.meetup.isOnline === true,
      city: String(doc.meetup.city || ""),
      venue: String(doc.meetup.venue || ""),
      joinUrl: cleanWebLink(doc.meetup.joinUrl),
    };
  }
  return post;
}

export function toPublicReply(doc = {}) {
  const author = doc.authorProfile && typeof doc.authorProfile === "object" ? doc.authorProfile : null;
  const listed = author && author.status === "approved" && author.showInDirectory !== false;
  return {
    id: String(doc._id || ""),
    body: String(doc.body || ""),
    authorName: String(author?.fullName || doc.authorName || "Alumni member"),
    authorSlug: listed ? String(author.slug || "") : "",
    authorPhotoUrl: listed ? String(author?.photo?.url || "") : "",
    pending: doc.status === "pending",
    createdAt: iso(doc.createdAt),
  };
}

/** Mongo filter for the public board list of one type. */
export function getBoardFilter(type, now = new Date()) {
  const filter = { status: "published", type };
  if (type === "job") {
    const startOfToday = new Date(now);
    startOfToday.setHours(0, 0, 0, 0);
    filter.$or = [{ "job.closesAt": null }, { "job.closesAt": { $gte: startOfToday } }];
  }
  if (type === "meetup") {
    filter["meetup.startsAt"] = { $gte: new Date(now.getTime() - 6 * 60 * 60 * 1000) };
  }
  return filter;
}

/** Spreadsheet cells starting with = + - @ run as formulas in Excel; prefix them. */
export function exportCell(value) {
  const text = String(value ?? "");
  return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
}

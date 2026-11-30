// Current openings for the Careers page (UAT NEW-03 / T3-09 and T3-10).
//
// The job cards in a Careers section are the single list of current openings.
// The application forms (CareersUpload for jobs, InternshipUpload for
// internships) and the public careers-upload API read their role options from
// that same list, so the cards and the dropdown can't drift apart. The role
// lists saved on the form sections are only used when the page has no Careers
// section at all.
//
// Pure (its only import is lib/visibleBlocks.js, also pure) and CommonJS on purpose: client components, route handlers
// and the offline contract test (scripts/test-careers-role-contracts.js) all
// use the same code.

const { isHiddenBlock } = require("../visibleBlocks.js");

const OPENING_KIND_JOB = "job";
const OPENING_KIND_INTERNSHIP = "internship";

// Same filter as DUMMY_OR_GENERIC_ROLES in CareersUpload, so the form and the
// server check agree on the saved-list fallback.
const GENERIC_ROLE_TITLES = new Set([
  "general application",
  "general",
  "other",
  "others",
  "select",
  "select position",
  "select role",
  "none",
  "n/a",
  "--",
]);

const INACTIVE_TITLE_PATTERN = /(\(closed\)|\[closed\]|\(inactive\)|\[inactive\]|\(expired\)|\[expired\])/i;
const CLOSED_STATUSES = new Set(["closed", "inactive", "expired", "draft"]);

function cleanText(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function getBlockName(block) {
  if (!block || typeof block !== "object") return "";
  if (typeof block.baseComponent === "string" && block.baseComponent) return block.baseComponent;
  if (typeof block.componentId === "string") return block.componentId;
  if (block.componentId && typeof block.componentId === "object") {
    return String(block.componentId.baseComponent || "");
  }
  return "";
}

function isOpenRoleTitle(title) {
  const text = cleanText(title);
  if (!text) return false;
  if (INACTIVE_TITLE_PATTERN.test(text)) return false;
  if (GENERIC_ROLE_TITLES.has(text.toLowerCase())) return false;
  return true;
}

function isClosedItem(item) {
  if (!item || typeof item !== "object") return false;
  if (item.active === false || item.isClosed || item.isExpired) return true;
  return CLOSED_STATUSES.has(cleanText(item.status).toLowerCase());
}

/**
 * Job or internship. An explicit "Opening type" set in the Careers editor wins.
 * Older items have no type, so a "Job Type" text mentioning intern counts as an
 * internship, otherwise the page decides (see getPageOpeningContext).
 */
function resolveOpeningKind(item, defaultKind) {
  const explicit = cleanText(item && item.openingType).toLowerCase();
  if (explicit === OPENING_KIND_INTERNSHIP || explicit === OPENING_KIND_JOB) return explicit;
  if (/intern/i.test(cleanText(item && item.type))) return OPENING_KIND_INTERNSHIP;
  return defaultKind === OPENING_KIND_INTERNSHIP ? OPENING_KIND_INTERNSHIP : OPENING_KIND_JOB;
}

/**
 * A page that holds the internship form and no careers form is the
 * Internships page, so untyped cards there are internships.
 */
function getDefaultOpeningKind({ hasCareersForm, hasInternshipForm }) {
  return hasInternshipForm && !hasCareersForm ? OPENING_KIND_INTERNSHIP : OPENING_KIND_JOB;
}

/**
 * Normalised, open, de-duplicated openings from a list of Careers items.
 */
function getOpeningsFromCareersItems(items, defaultKind) {
  const list = Array.isArray(items) ? items : [];
  const seen = new Set();
  const openings = [];
  for (const item of list) {
    if (!item || typeof item !== "object" || isClosedItem(item)) continue;
    const title = cleanText(item.title);
    if (!isOpenRoleTitle(title)) continue;
    const kind = resolveOpeningKind(item, defaultKind);
    const key = `${kind}:${title.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    openings.push({
      title,
      kind,
      department: cleanText(item.department),
      location: cleanText(item.location),
      type: cleanText(item.type),
    });
  }
  return openings;
}

/**
 * Everything a page's form sections need to know about the openings shown on
 * the same page. `layout` is Page.layout (a flat list of blocks).
 */
function getPageOpeningContext(layout) {
  // Blocks hidden in the Page Builder (`hidden: true`) aren't on the page.
  const blocks = (Array.isArray(layout) ? layout : []).filter((block) => !isHiddenBlock(block));
  const names = blocks.map(getBlockName);
  const hasCareersSection = names.includes("Careers");
  const hasCareersForm = names.includes("CareersUpload");
  const hasInternshipForm = names.includes("InternshipUpload");
  const defaultKind = getDefaultOpeningKind({ hasCareersForm, hasInternshipForm });

  const jobs = [];
  const internships = [];
  const seenJobs = new Set();
  const seenInternships = new Set();
  for (const block of blocks) {
    if (getBlockName(block) !== "Careers") continue;
    const items = block && block.props ? block.props.careersItems : [];
    for (const opening of getOpeningsFromCareersItems(items, defaultKind)) {
      const key = opening.title.toLowerCase();
      if (opening.kind === OPENING_KIND_INTERNSHIP) {
        if (seenInternships.has(key)) continue;
        seenInternships.add(key);
        internships.push(opening.title);
      } else {
        if (seenJobs.has(key)) continue;
        seenJobs.add(key);
        jobs.push(opening.title);
      }
    }
  }

  return {
    hasCareersSection,
    hasCareersForm,
    hasInternshipForm,
    defaultKind,
    jobs,
    internships,
  };
}

/**
 * Roles saved on a form section (array or one-per-line text), filtered the
 * same way as the Careers cards. Only used when there is no Careers section.
 */
function normalizeSavedRoles(raw) {
  let list = [];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (typeof raw === "string" && raw.trim()) {
    list = raw.includes("\n") ? raw.split("\n") : raw.split(",");
  }
  const seen = new Set();
  const roles = [];
  for (const entry of list) {
    if (entry && typeof entry === "object" && isClosedItem(entry)) continue;
    const title = cleanText(entry && typeof entry === "object" ? entry.title || entry.name : entry);
    if (!isOpenRoleTitle(title)) continue;
    const key = title.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    roles.push(title);
  }
  return roles;
}

/**
 * The role options a form should offer (before "Other" is added).
 * kind: "job" for CareersUpload, "internship" for InternshipUpload.
 */
function resolveFormRoles(context, kind, savedRoles) {
  if (context && context.hasCareersSection) {
    const roles = kind === OPENING_KIND_INTERNSHIP ? context.internships : context.jobs;
    return { roles: Array.isArray(roles) ? roles.slice() : [], source: "careers-section" };
  }
  return { roles: normalizeSavedRoles(savedRoles), source: "saved" };
}

function isRoleAllowed(roles, position) {
  const wanted = cleanText(position).toLowerCase();
  if (!wanted) return false;
  return (Array.isArray(roles) ? roles : []).some((role) => cleanText(role).toLowerCase() === wanted);
}

function slugifyRole(title) {
  return cleanText(title)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

module.exports = {
  OPENING_KIND_JOB,
  OPENING_KIND_INTERNSHIP,
  INACTIVE_TITLE_PATTERN,
  getBlockName,
  isOpenRoleTitle,
  resolveOpeningKind,
  getDefaultOpeningKind,
  getOpeningsFromCareersItems,
  getPageOpeningContext,
  normalizeSavedRoles,
  resolveFormRoles,
  isRoleAllowed,
  slugifyRole,
};

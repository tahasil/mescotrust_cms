/**
 * AlumniBoard: defaults and normalisers shared by the public section and its
 * EditForm (UAT3 T3-14). Pure module (no React, no browser APIs).
 *
 * Stored shape:
 *   alumniBoardTabs: [{ type: "job" | "community" | "story" | "meetup", label, enabled }]
 * Always holds all four types once, in the order the editor arranged them, so
 * switching a tab off and on again keeps its label and place.
 */

export const ALUMNI_BOARD_PREFIX = "alumniBoard";

export const ALUMNI_BOARD_TAB_TYPES = ["job", "community", "story", "meetup"];

/** Per tab: default label, what members-only visitors are missing, empty text. */
export const ALUMNI_BOARD_TAB_INFO = {
  job: { label: "Jobs", what: "job posts", empty: "No job posts yet." },
  community: { label: "Community", what: "community posts", empty: "No community posts yet." },
  story: { label: "Stories", what: "stories", empty: "No stories yet." },
  meetup: { label: "Meetups", what: "meetups", empty: "No meetups planned yet." },
};

export const ALUMNI_BOARD_COLUMN_OPTIONS = [
  { label: "2 per row", value: 2 },
  { label: "3 per row", value: 3 },
];

export const ALUMNI_BOARD_DEFAULT_TABS = ALUMNI_BOARD_TAB_TYPES.map((type) => ({
  type,
  label: ALUMNI_BOARD_TAB_INFO[type].label,
  enabled: true,
}));

export const ALUMNI_BOARD_DEFAULT_PROPS = {
  alumniBoardSubTitle: "From the community",
  alumniBoardMainTitle: "Jobs, stories and *meetups*",
  alumniBoardTitleEnabled: true,
  alumniBoardSubTitleEnabled: true,
  alumniBoardIntro: "Openings, news and get-togethers shared by MESCO alumni.",
  alumniBoardTabs: ALUMNI_BOARD_DEFAULT_TABS,
  alumniBoardDefaultTab: "job",
  alumniBoardColumns: 3,
  alumniBoardShowPostButton: true,
  alumniBoardWriteLabel: "Write a post",
  alumniBoardSignInLabel: "Sign in to post",
  alumniBoardTitleAlign: "left",
  alumniBoardSubTitleColorKey: "",
  alumniBoardMainTitleColorKey: "",
  alumniBoardTextColorKey: "",
};

function cleanString(value, max = 300) {
  if (value == null) return "";
  return String(value).replace(/\s+/g, " ").trim().slice(0, max);
}

function toBool(value, fallback) {
  if (value === true || value === "true") return true;
  if (value === false || value === "false") return false;
  return fallback;
}

function pickAlign(value) {
  const s = String(value || "").trim().toLowerCase();
  return ["left", "center", "right"].includes(s) ? s : "left";
}

export function normalizeAlumniBoardTabs(tabs) {
  const list = Array.isArray(tabs) ? tabs : ALUMNI_BOARD_DEFAULT_TABS;
  const seen = new Set();
  const out = [];
  list.forEach((tab) => {
    const type = String(tab?.type || "").toLowerCase();
    if (!ALUMNI_BOARD_TAB_TYPES.includes(type) || seen.has(type)) return;
    seen.add(type);
    out.push({
      type,
      label: cleanString(tab?.label, 40) || ALUMNI_BOARD_TAB_INFO[type].label,
      enabled: toBool(tab?.enabled, true),
    });
  });
  // A type missing from saved data is added at the end, switched off.
  ALUMNI_BOARD_TAB_TYPES.forEach((type) => {
    if (!seen.has(type)) out.push({ type, label: ALUMNI_BOARD_TAB_INFO[type].label, enabled: false });
  });
  // At least one tab always shows.
  if (!out.some((tab) => tab.enabled)) out[0] = { ...out[0], enabled: true };
  return out;
}

export function normalizeAlumniBoardProps(props) {
  const input = props && typeof props === "object" ? props : {};
  const d = ALUMNI_BOARD_DEFAULT_PROPS;
  const str = (key, max) => (input[key] != null ? cleanString(input[key], max) : d[key]);
  const tabs = normalizeAlumniBoardTabs(input.alumniBoardTabs);
  const enabledTypes = tabs.filter((tab) => tab.enabled).map((tab) => tab.type);
  const wantedDefault = String(input.alumniBoardDefaultTab || d.alumniBoardDefaultTab).toLowerCase();
  const align = pickAlign(input.alumniBoardTitleAlign ?? input.titleAlign ?? d.alumniBoardTitleAlign);
  const columns = Number(input.alumniBoardColumns);
  return {
    alumniBoardSubTitle: str("alumniBoardSubTitle", 120),
    alumniBoardMainTitle: str("alumniBoardMainTitle", 160),
    alumniBoardTitleEnabled: toBool(input.alumniBoardTitleEnabled, true),
    alumniBoardSubTitleEnabled: toBool(input.alumniBoardSubTitleEnabled, true),
    alumniBoardIntro: str("alumniBoardIntro", 600),
    alumniBoardTabs: tabs,
    alumniBoardDefaultTab: enabledTypes.includes(wantedDefault) ? wantedDefault : enabledTypes[0],
    alumniBoardColumns: columns === 2 || columns === 3 ? columns : d.alumniBoardColumns,
    alumniBoardShowPostButton: toBool(input.alumniBoardShowPostButton, true),
    alumniBoardWriteLabel: str("alumniBoardWriteLabel", 60) || d.alumniBoardWriteLabel,
    alumniBoardSignInLabel: str("alumniBoardSignInLabel", 60) || d.alumniBoardSignInLabel,
    alumniBoardTitleAlign: align,
    titleAlign: align,
    titleHighlightColorKey: cleanString(input.titleHighlightColorKey, 80),
    alumniBoardSubTitleColorKey: cleanString(input.alumniBoardSubTitleColorKey, 80),
    alumniBoardMainTitleColorKey: cleanString(input.alumniBoardMainTitleColorKey, 80),
    alumniBoardTextColorKey: cleanString(input.alumniBoardTextColorKey, 80),
  };
}

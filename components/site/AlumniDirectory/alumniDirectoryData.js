/**
 * AlumniDirectory: defaults and normalisers shared by the public section and
 * its EditForm (UAT3 T3-14). Pure module (no React, no browser APIs).
 *
 * The members themselves come from GET /api/public/alumni/directory; these
 * props only hold the heading, which filters show, the grid and the button.
 */

export const ALUMNI_DIRECTORY_PREFIX = "alumniDirectory";

export const ALUMNI_DIRECTORY_FILTERS = [
  { key: "institution", prop: "alumniDirectoryFilterInstitution", label: "Institution", allLabel: "All institutions", facet: "institutions" },
  { key: "batch", prop: "alumniDirectoryFilterBatch", label: "Batch", allLabel: "All batches", facet: "batches" },
  { key: "country", prop: "alumniDirectoryFilterCountry", label: "Country", allLabel: "All countries", facet: "countries" },
  { key: "profession", prop: "alumniDirectoryFilterProfession", label: "Profession", allLabel: "All professions", facet: "professions" },
];

export const ALUMNI_DIRECTORY_COLUMN_OPTIONS = [
  { label: "3 per row", value: 3 },
  { label: "4 per row", value: 4 },
];

export const ALUMNI_DIRECTORY_PAGE_SIZE_OPTIONS = [
  { label: "12 per page", value: 12 },
  { label: "24 per page", value: 24 },
  { label: "36 per page", value: 36 },
];

export const ALUMNI_DIRECTORY_DEFAULT_PROPS = {
  alumniDirectorySubTitle: "Directory",
  alumniDirectoryMainTitle: "Find your *classmates*",
  alumniDirectoryTitleEnabled: true,
  alumniDirectorySubTitleEnabled: true,
  alumniDirectoryIntro:
    "Search MESCO alumni by name, institution, batch, country or profession.",
  alumniDirectorySearchPlaceholder: "Search by name, job or city",
  alumniDirectoryFilterInstitution: true,
  alumniDirectoryFilterBatch: true,
  alumniDirectoryFilterCountry: true,
  alumniDirectoryFilterProfession: true,
  alumniDirectoryColumns: 3,
  alumniDirectoryPageSize: 24,
  alumniDirectoryShowAccountButton: true,
  alumniDirectoryJoinLabel: "Join the alumni network",
  alumniDirectoryAccountLabel: "My alumni account",
  alumniDirectoryTitleAlign: "left",
  alumniDirectorySubTitleColorKey: "",
  alumniDirectoryMainTitleColorKey: "",
  alumniDirectoryTextColorKey: "",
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

function pickNumber(value, allowed, fallback) {
  const n = Number(value);
  return allowed.includes(n) ? n : fallback;
}

function pickAlign(value) {
  const s = String(value || "").trim().toLowerCase();
  return ["left", "center", "right"].includes(s) ? s : "left";
}

export function normalizeAlumniDirectoryProps(props) {
  const input = props && typeof props === "object" ? props : {};
  const d = ALUMNI_DIRECTORY_DEFAULT_PROPS;
  const str = (key, max) => (input[key] != null ? cleanString(input[key], max) : d[key]);
  const align = pickAlign(input.alumniDirectoryTitleAlign ?? input.titleAlign ?? d.alumniDirectoryTitleAlign);
  return {
    alumniDirectorySubTitle: str("alumniDirectorySubTitle", 120),
    alumniDirectoryMainTitle: str("alumniDirectoryMainTitle", 160),
    alumniDirectoryTitleEnabled: toBool(input.alumniDirectoryTitleEnabled, true),
    alumniDirectorySubTitleEnabled: toBool(input.alumniDirectorySubTitleEnabled, true),
    alumniDirectoryIntro: str("alumniDirectoryIntro", 600),
    alumniDirectorySearchPlaceholder:
      str("alumniDirectorySearchPlaceholder", 120) || d.alumniDirectorySearchPlaceholder,
    alumniDirectoryFilterInstitution: toBool(input.alumniDirectoryFilterInstitution, true),
    alumniDirectoryFilterBatch: toBool(input.alumniDirectoryFilterBatch, true),
    alumniDirectoryFilterCountry: toBool(input.alumniDirectoryFilterCountry, true),
    alumniDirectoryFilterProfession: toBool(input.alumniDirectoryFilterProfession, true),
    alumniDirectoryColumns: pickNumber(input.alumniDirectoryColumns, [3, 4], d.alumniDirectoryColumns),
    alumniDirectoryPageSize: pickNumber(input.alumniDirectoryPageSize, [12, 24, 36], d.alumniDirectoryPageSize),
    alumniDirectoryShowAccountButton: toBool(input.alumniDirectoryShowAccountButton, true),
    alumniDirectoryJoinLabel: str("alumniDirectoryJoinLabel", 60) || d.alumniDirectoryJoinLabel,
    alumniDirectoryAccountLabel: str("alumniDirectoryAccountLabel", 60) || d.alumniDirectoryAccountLabel,
    alumniDirectoryTitleAlign: align,
    titleAlign: align,
    titleHighlightColorKey: cleanString(input.titleHighlightColorKey, 80),
    alumniDirectorySubTitleColorKey: cleanString(input.alumniDirectorySubTitleColorKey, 80),
    alumniDirectoryMainTitleColorKey: cleanString(input.alumniDirectoryMainTitleColorKey, 80),
    alumniDirectoryTextColorKey: cleanString(input.alumniDirectoryTextColorKey, 80),
  };
}

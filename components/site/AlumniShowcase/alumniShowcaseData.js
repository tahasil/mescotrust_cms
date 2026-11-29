/**
 * AlumniShowcase: defaults and normalisers shared by the public section and
 * its EditForm (UAT3 T3-14). Pure module (no React, no browser APIs).
 *
 * The people come from GET /api/public/alumni/showcase (members MESCO marked
 * as featured in Alumni → Members); these props hold the heading, how many
 * to show, the grid and the optional "See all alumni" link.
 */

export const ALUMNI_SHOWCASE_PREFIX = "alumniShowcase";
export const ALUMNI_SHOWCASE_MIN = 1;
export const ALUMNI_SHOWCASE_MAX = 12;

export const ALUMNI_SHOWCASE_COLUMN_OPTIONS = [
  { label: "2 per row", value: 2 },
  { label: "3 per row", value: 3 },
  { label: "4 per row", value: 4 },
];

export const ALUMNI_SHOWCASE_DEFAULT_PROPS = {
  alumniShowcaseSubTitle: "In their words",
  alumniShowcaseMainTitle: "Where MESCO *took them*",
  alumniShowcaseTitleEnabled: true,
  alumniShowcaseSubTitleEnabled: true,
  alumniShowcaseIntro: "",
  alumniShowcaseLimit: 4,
  alumniShowcaseColumns: 3,
  alumniShowcaseShowQuote: true,
  alumniShowcaseShowLink: true,
  alumniShowcaseLinkLabel: "See all alumni",
  alumniShowcaseLinkHref: "/alumni",
  alumniShowcaseTitleAlign: "left",
  alumniShowcaseSubTitleColorKey: "",
  alumniShowcaseMainTitleColorKey: "",
  alumniShowcaseTextColorKey: "",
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

export function normalizeAlumniShowcaseProps(props) {
  const input = props && typeof props === "object" ? props : {};
  const d = ALUMNI_SHOWCASE_DEFAULT_PROPS;
  const str = (key, max) => (input[key] != null ? cleanString(input[key], max) : d[key]);
  const limit = Math.round(Number(input.alumniShowcaseLimit));
  const columns = Number(input.alumniShowcaseColumns);
  const align = pickAlign(input.alumniShowcaseTitleAlign ?? input.titleAlign ?? d.alumniShowcaseTitleAlign);
  return {
    alumniShowcaseSubTitle: str("alumniShowcaseSubTitle", 120),
    alumniShowcaseMainTitle: str("alumniShowcaseMainTitle", 160),
    alumniShowcaseTitleEnabled: toBool(input.alumniShowcaseTitleEnabled, true),
    alumniShowcaseSubTitleEnabled: toBool(input.alumniShowcaseSubTitleEnabled, true),
    alumniShowcaseIntro: str("alumniShowcaseIntro", 600),
    alumniShowcaseLimit:
      Number.isFinite(limit) && limit >= ALUMNI_SHOWCASE_MIN && limit <= ALUMNI_SHOWCASE_MAX
        ? limit
        : d.alumniShowcaseLimit,
    alumniShowcaseColumns: [2, 3, 4].includes(columns) ? columns : d.alumniShowcaseColumns,
    alumniShowcaseShowQuote: toBool(input.alumniShowcaseShowQuote, true),
    alumniShowcaseShowLink: toBool(input.alumniShowcaseShowLink, true),
    alumniShowcaseLinkLabel: str("alumniShowcaseLinkLabel", 60) || d.alumniShowcaseLinkLabel,
    alumniShowcaseLinkHref: str("alumniShowcaseLinkHref", 300) || d.alumniShowcaseLinkHref,
    alumniShowcaseTitleAlign: align,
    titleAlign: align,
    titleHighlightColorKey: cleanString(input.titleHighlightColorKey, 80),
    alumniShowcaseSubTitleColorKey: cleanString(input.alumniShowcaseSubTitleColorKey, 80),
    alumniShowcaseMainTitleColorKey: cleanString(input.alumniShowcaseMainTitleColorKey, 80),
    alumniShowcaseTextColorKey: cleanString(input.alumniShowcaseTextColorKey, 80),
  };
}

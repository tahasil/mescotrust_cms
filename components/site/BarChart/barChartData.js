/**
 * BarChart: defaults, normalisers and number formatting shared by the public
 * component and its EditForm, so saved props and the drawer always agree.
 * Pure module (no React, no browser APIs).
 */

export const BAR_CHART_PREFIX = "barChart";
export const BAR_CHART_MAX_CHARTS = 2;
export const BAR_CHART_MAX_ROWS = 30;

export const BAR_CHART_TYPE_OPTIONS = [
  { label: "Vertical bars", value: "vertical" },
  { label: "Horizontal bars", value: "horizontal" },
  { label: "100% stacked bar (with legend)", value: "stacked" },
];

export const BAR_CHART_NUMBER_FORMAT_OPTIONS = [
  { label: "Indian grouping (4,17,00,000)", value: "indian" },
  { label: "International grouping (41,700,000)", value: "international" },
  { label: "No grouping (41700000)", value: "plain" },
];

/**
 * Theme colour keys used in order when a chart needs several colours
 * (stacked bars, or "different colour per bar"). Resolved with getColor().
 */
export const BAR_CHART_SERIES_COLOR_KEYS = [
  "primary",
  "black",
  "primarySoft",
  "blackMuted",
  "primaryDark",
  "primaryPale",
  "blackLight",
  "dark",
];

export const BAR_CHART_DEFAULT_ROW = {
  label: "",
  value: 0,
  displayText: "",
  colorKey: "",
};

export const BAR_CHART_DEFAULT_CHART = {
  title: "Programme spend (example)",
  subtitle: "Replace these rows with your own figures",
  type: "vertical",
  numberFormat: "indian",
  decimals: 0,
  prefix: "₹",
  suffix: "",
  unitLabel: "",
  sourceNote: "Example data. Edit this chart in the admin panel.",
  barColorKey: "",
  multiColor: false,
  showValues: true,
  showGridlines: true,
  height: 320,
  rows: [
    { label: "Education", value: 41700000, displayText: "₹4.17 Cr", colorKey: "" },
    { label: "Healthcare", value: 23500000, displayText: "₹2.35 Cr", colorKey: "" },
    { label: "Livelihood", value: 12800000, displayText: "₹1.28 Cr", colorKey: "" },
    { label: "Relief", value: 6400000, displayText: "₹64 L", colorKey: "" },
  ],
};

export const BAR_CHART_DEFAULT_PROPS = {
  barChartSubTitle: "In numbers",
  barChartMainTitle: "Where the money *goes*",
  barChartTitleEnabled: true,
  barChartSubTitleEnabled: true,
  barChartIntro: "",
  barChartSideBySide: true,
  barChartSubTitleColorKey: "",
  barChartMainTitleColorKey: "",
  barChartTextColorKey: "",
  barChartCardBgColorKey: "",
  barChartCardBorderColorKey: "",
  barChartCharts: [BAR_CHART_DEFAULT_CHART],
};

function cleanString(value, max = 300) {
  if (value == null) return "";
  return String(value).replace(/\s+/g, " ").trim().slice(0, max);
}

function cleanKey(value) {
  return cleanString(value, 80);
}

function toNumber(value, fallback = 0) {
  if (value === null || value === undefined || value === "") return fallback;
  const n = Number(String(value).replace(/,/g, ""));
  return Number.isFinite(n) ? n : fallback;
}

function toBool(value, fallback) {
  if (value === true || value === "true") return true;
  if (value === false || value === "false") return false;
  return fallback;
}

export function normalizeBarChartRow(row) {
  const input = row && typeof row === "object" ? row : {};
  return {
    label: cleanString(input.label, 120),
    // Bars cannot be negative; a negative entry is shown as zero.
    value: Math.max(0, toNumber(input.value, 0)),
    displayText: cleanString(input.displayText, 40),
    colorKey: cleanKey(input.colorKey),
  };
}

export function normalizeBarChartChart(chart) {
  const input = chart && typeof chart === "object" ? chart : {};
  const type = ["vertical", "horizontal", "stacked"].includes(input.type)
    ? input.type
    : BAR_CHART_DEFAULT_CHART.type;
  const numberFormat = ["indian", "international", "plain"].includes(input.numberFormat)
    ? input.numberFormat
    : "indian";
  const rows = Array.isArray(input.rows)
    ? input.rows.slice(0, BAR_CHART_MAX_ROWS).map(normalizeBarChartRow)
    : [];
  return {
    title: cleanString(input.title, 160),
    subtitle: cleanString(input.subtitle, 240),
    type,
    numberFormat,
    decimals: Math.min(4, Math.max(0, Math.round(toNumber(input.decimals, 0)))),
    prefix: cleanString(input.prefix, 12),
    suffix: cleanString(input.suffix, 16),
    unitLabel: cleanString(input.unitLabel, 80),
    sourceNote: cleanString(input.sourceNote, 300),
    barColorKey: cleanKey(input.barColorKey),
    multiColor: toBool(input.multiColor, false),
    showValues: toBool(input.showValues, true),
    showGridlines: toBool(input.showGridlines, true),
    height: Math.min(560, Math.max(200, Math.round(toNumber(input.height, 320)))),
    rows,
  };
}

/** Full, safe prop set for the component and the drawer. */
export function normalizeBarChartProps(props) {
  const input = props && typeof props === "object" ? props : {};
  const charts = Array.isArray(input.barChartCharts)
    ? input.barChartCharts.slice(0, BAR_CHART_MAX_CHARTS).map(normalizeBarChartChart)
    : BAR_CHART_DEFAULT_PROPS.barChartCharts.map(normalizeBarChartChart);
  return {
    barChartSubTitle:
      input.barChartSubTitle != null
        ? cleanString(input.barChartSubTitle, 120)
        : BAR_CHART_DEFAULT_PROPS.barChartSubTitle,
    barChartMainTitle:
      input.barChartMainTitle != null
        ? cleanString(input.barChartMainTitle, 160)
        : BAR_CHART_DEFAULT_PROPS.barChartMainTitle,
    barChartTitleEnabled: toBool(input.barChartTitleEnabled, true),
    barChartSubTitleEnabled: toBool(input.barChartSubTitleEnabled, true),
    barChartIntro: input.barChartIntro != null ? cleanString(input.barChartIntro, 600) : "",
    barChartSideBySide: toBool(input.barChartSideBySide, true),
    barChartSubTitleColorKey: cleanKey(input.barChartSubTitleColorKey),
    barChartMainTitleColorKey: cleanKey(input.barChartMainTitleColorKey),
    barChartTextColorKey: cleanKey(input.barChartTextColorKey),
    barChartCardBgColorKey: cleanKey(input.barChartCardBgColorKey),
    barChartCardBorderColorKey: cleanKey(input.barChartCardBorderColorKey),
    barChartCharts: charts,
  };
}

function localeFor(format) {
  return format === "international" ? "en-US" : "en-IN";
}

/** Full number, e.g. 41700000 -> "4,17,00,000" (Indian) or "41,700,000". */
export function formatChartNumber(value, { numberFormat = "indian", decimals = 0 } = {}) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "";
  return n.toLocaleString(localeFor(numberFormat), {
    maximumFractionDigits: decimals,
    minimumFractionDigits: 0,
    useGrouping: numberFormat !== "plain",
  });
}

/**
 * Short axis tick label. Written by hand (not Intl compact notation) so the
 * server and every browser print exactly the same text.
 */
export function formatChartTick(value, { numberFormat = "indian" } = {}) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "";
  const trim = (x) => {
    const fixed = x >= 100 ? x.toFixed(0) : x >= 10 ? x.toFixed(1) : x.toFixed(2);
    return fixed.replace(/\.?0+$/, "");
  };
  if (numberFormat === "indian") {
    if (n >= 1e7) return `${trim(n / 1e7)} Cr`;
    if (n >= 1e5) return `${trim(n / 1e5)} L`;
    if (n >= 1e4) return `${trim(n / 1e3)}K`;
  } else {
    if (n >= 1e9) return `${trim(n / 1e9)}B`;
    if (n >= 1e6) return `${trim(n / 1e6)}M`;
    if (n >= 1e4) return `${trim(n / 1e3)}K`;
  }
  return formatChartNumber(n, { numberFormat, decimals: n < 10 ? 2 : 0 });
}

/** What a bar shows: the admin's display text, or prefix + number + suffix. */
export function formatRowValue(row, chart) {
  if (row.displayText) return row.displayText;
  return `${chart.prefix || ""}${formatChartNumber(row.value, chart)}${chart.suffix || ""}`;
}

/** Rounded-up axis maximum and evenly spaced ticks (0 .. max). */
export function getNiceScale(maxValue) {
  const max = Number(maxValue);
  if (!Number.isFinite(max) || max <= 0) {
    return { max: 1, ticks: [0, 0.25, 0.5, 0.75, 1] };
  }
  // Try 4, 5 and 3 intervals and keep the tightest round maximum, so the
  // longest bar fills most of the plot instead of stopping halfway.
  let best = null;
  [4, 5, 3].forEach((tickCount) => {
    const rawStep = max / tickCount;
    const magnitude = 10 ** Math.floor(Math.log10(rawStep));
    const step =
      [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= rawStep) ||
      10 * magnitude;
    const niceMax = step * tickCount;
    if (!best || niceMax < best.max - 1e-9) best = { max: niceMax, step, tickCount };
  });
  const ticks = Array.from({ length: best.tickCount + 1 }, (_, i) =>
    Number((best.step * i).toPrecision(12)),
  );
  return { max: Number(best.max.toPrecision(12)), ticks };
}

export function formatPercent(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "0%";
  const rounded = n >= 10 ? Math.round(n) : Math.round(n * 10) / 10;
  return `${rounded}%`;
}

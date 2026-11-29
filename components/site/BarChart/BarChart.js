"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import styled from "styled-components";
import { FullWidthBackground, PageContainer, getColor } from "@/styles/Theme";
import { renderHighlightedTitle } from "@/components/site/HighlightedTitle";
import {
  getTitleAlign,
  getTitleAlignStyles,
  getSubtitleAlignStyles,
  getHeaderAlignStyles,
} from "@/components/site/titleUtils";
import { sanitizePlainText } from "@/lib/security/sanitize";
import {
  BAR_CHART_PREFIX,
  BAR_CHART_SERIES_COLOR_KEYS,
  formatChartTick,
  formatPercent,
  formatRowValue,
  getNiceScale,
  normalizeBarChartProps,
} from "./barChartData";

const PREFIX = BAR_CHART_PREFIX;

// useLayoutEffect warns during server render; fall back to useEffect there.
const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

const Root = styled.div`
  --bc-card-bg: var(--fable-white, #fff);
  --bc-card-border: var(--fable-border, rgba(42, 40, 62, 0.14));
  --bc-text: var(--fable-ink-soft, rgba(42, 40, 62, 0.76));
  --bc-muted: var(--fable-ink-muted, rgba(42, 40, 62, 0.52));
  --bc-grid: color-mix(in srgb, var(--fable-ink, #2a283e) 10%, transparent);

  .bc-header {
    margin-bottom: clamp(28px, 4vw, 48px);
  }
  .bc-header .fable-heading {
    max-width: 100%;
    margin-bottom: 0;
  }
  .bc-intro {
    max-width: 68ch;
    margin: 16px 0 0;
    color: var(--bc-text);
    font-size: 17px;
  }

  .bc-charts {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: clamp(18px, 2.4vw, 32px);
  }
  .bc-charts.is-two {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .bc-card {
    position: relative;
    min-width: 0;
    margin: 0;
    padding: clamp(18px, 2.4vw, 32px);
    border: 1px solid var(--bc-card-border);
    border-radius: 20px;
    background: var(--bc-card-bg);
    color: var(--bc-text);
  }
  .bc-card-title {
    margin: 0;
    color: var(--fable-ink, #2a283e);
    font-family: var(--fable-display);
    font-size: clamp(19px, 1.8vw, 24px);
    font-weight: 600;
    line-height: 1.25;
  }
  .bc-card-subtitle {
    margin: 6px 0 0;
    color: var(--bc-muted);
    font-size: 15px;
    line-height: 1.5;
  }
  .bc-unit {
    margin: 14px 0 0;
    color: var(--bc-muted);
    font-size: 12.5px;
    font-weight: 650;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }
  .bc-visual {
    margin-top: 20px;
    border-radius: 10px;
    outline: none;
  }
  .bc-visual:focus-visible {
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--fable-primary, #e03c33) 45%, transparent);
  }
  .bc-source {
    margin: 18px 0 0;
    padding-top: 12px;
    border-top: 1px solid var(--bc-card-border);
    color: var(--bc-muted);
    font-size: 13px;
    line-height: 1.5;
  }
  .bc-empty {
    margin: 20px 0 0;
    padding: 28px 16px;
    border: 1px dashed var(--bc-card-border);
    border-radius: 12px;
    color: var(--bc-muted);
    font-size: 14px;
    text-align: center;
  }

  .bc-bar {
    position: relative;
    background: var(--bc-color);
    transition: filter 0.2s ease, opacity 0.2s ease;
  }
  .bc-bar.is-active {
    filter: brightness(0.9) saturate(1.1);
  }
  .bc-visual.has-active .bc-bar:not(.is-active) {
    opacity: 0.55;
  }

  /* Vertical */
  .bc-v {
    --bc-plot-h: var(--bc-plot-h-base, 320px);
    --bc-col-min: var(--bc-col-min-lg, 44px);
    --bc-col-gap: 14px;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: start;
  }
  .bc-v-axis {
    position: relative;
    height: var(--bc-plot-h);
  }
  .bc-v-axis-area,
  .bc-v-area {
    position: absolute;
    inset: 26px 0 0 0;
  }
  .bc-v-tick {
    position: absolute;
    right: 8px;
    transform: translateY(50%);
    color: var(--bc-muted);
    font-size: 11.5px;
    font-variant-numeric: tabular-nums;
    line-height: 1;
    white-space: nowrap;
  }
  .bc-v-scroll {
    min-width: 0;
    overflow-x: auto;
    overflow-y: hidden;
    overscroll-behavior-x: contain;
    scrollbar-width: thin;
  }
  .bc-v-inner {
    min-width: calc(var(--bc-cols, 1) * (var(--bc-col-min) + var(--bc-col-gap)) + 12px);
  }
  .bc-v-plot {
    position: relative;
    height: var(--bc-plot-h);
  }
  .bc-v-area {
    display: flex;
    gap: var(--bc-col-gap, 14px);
    padding: 0 6px;
    border-bottom: 1px solid color-mix(in srgb, var(--fable-ink, #2a283e) 28%, transparent);
  }
  .bc-gridline {
    position: absolute;
    left: 0;
    right: 0;
    height: 0;
    border-top: 1px dashed var(--bc-grid);
    pointer-events: none;
  }
  .bc-v-col {
    position: relative;
    flex: 1 1 0;
    min-width: var(--bc-col-min, 44px);
    height: 100%;
  }
  .bc-v-col .bc-bar {
    position: absolute;
    left: 12%;
    right: 12%;
    bottom: 0;
    max-width: 72px;
    margin: 0 auto;
    border-radius: 8px 8px 2px 2px;
    transform-origin: 50% 100%;
    cursor: pointer;
  }
  .bc-v-value {
    position: absolute;
    left: 50%;
    transform: translateX(-50%);
    color: var(--fable-ink, #2a283e);
    font-size: 12.5px;
    font-weight: 650;
    font-variant-numeric: tabular-nums;
    line-height: 1.2;
    white-space: nowrap;
    pointer-events: none;
  }
  .bc-v-labels {
    display: flex;
    gap: var(--bc-col-gap, 14px);
    padding: 10px 6px 2px;
  }
  .bc-v-labels span {
    flex: 1 1 0;
    min-width: var(--bc-col-min, 44px);
    color: var(--bc-text);
    font-size: 13px;
    font-weight: 600;
    line-height: 1.3;
    text-align: center;
    overflow-wrap: break-word;
    hyphens: auto;
  }

  /* Horizontal */
  .bc-h {
    position: relative;
    --bc-label-w: min(34%, var(--bc-label-max, 200px));
  }
  .bc-h-rows {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .bc-h-grid {
    position: absolute;
    top: -4px;
    bottom: -4px;
    left: calc(var(--bc-label-w) + 14px);
    right: calc(var(--bc-value-w, 64px) + 14px);
    pointer-events: none;
  }
  .bc-h-grid .bc-gridline-v {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 0;
    border-left: 1px dashed var(--bc-grid);
  }
  .bc-h-row {
    display: grid;
    grid-template-columns: var(--bc-label-w) minmax(0, 1fr) var(--bc-value-w, 64px);
    align-items: center;
    column-gap: 14px;
  }
  .bc-h-label {
    color: var(--bc-text);
    font-size: 14px;
    font-weight: 600;
    line-height: 1.3;
    overflow-wrap: anywhere;
  }
  .bc-h-track {
    position: relative;
    height: 26px;
  }
  .bc-h-track .bc-bar {
    height: 100%;
    min-width: 2px;
    border-radius: 2px 8px 8px 2px;
    transform-origin: 0 50%;
    cursor: pointer;
  }
  .bc-h-value {
    color: var(--fable-ink, #2a283e);
    font-size: 13px;
    font-weight: 650;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .bc-h-ticks {
    position: relative;
    height: 18px;
    margin: 10px calc(var(--bc-value-w, 64px) + 14px) 0 calc(var(--bc-label-w) + 14px);
  }
  .bc-h-ticks span {
    position: absolute;
    top: 0;
    transform: translateX(-50%);
    color: var(--bc-muted);
    font-size: 11.5px;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  /* 100% stacked */
  .bc-s-track {
    display: flex;
    height: 44px;
    overflow: hidden;
    border-radius: 10px;
    background: color-mix(in srgb, var(--fable-ink, #2a283e) 6%, transparent);
    transform-origin: 0 50%;
  }
  .bc-s-track .bc-bar {
    height: 100%;
    min-width: 2px;
    cursor: pointer;
  }
  .bc-s-track .bc-bar + .bc-bar {
    box-shadow: inset 2px 0 0 var(--bc-card-bg);
  }
  .bc-legend {
    display: flex;
    flex-wrap: wrap;
    gap: 10px 22px;
    margin: 18px 0 0;
    padding: 0;
    list-style: none;
  }
  .bc-legend li {
    display: flex;
    align-items: baseline;
    gap: 8px;
    min-width: 0;
    color: var(--bc-text);
    font-size: 14px;
    line-height: 1.4;
  }
  .bc-swatch {
    flex: 0 0 auto;
    width: 12px;
    height: 12px;
    border-radius: 3px;
    background: var(--bc-color);
    transform: translateY(1px);
  }
  .bc-legend strong {
    color: var(--fable-ink, #2a283e);
    font-weight: 650;
    font-variant-numeric: tabular-nums;
  }

  /* Tooltip */
  .bc-tip {
    position: absolute;
    z-index: 5;
    max-width: 220px;
    padding: 8px 11px;
    border-radius: 8px;
    background: var(--fable-ink, #2a283e);
    color: var(--fable-white, #fff);
    font-size: 13px;
    line-height: 1.35;
    box-shadow: 0 10px 24px rgba(0, 0, 0, 0.18);
    transform: translate(-50%, calc(-100% - 8px));
    pointer-events: none;
  }
  .bc-tip strong {
    display: block;
    font-weight: 650;
  }
  .bc-tip span {
    opacity: 0.85;
    font-variant-numeric: tabular-nums;
  }

  .bc-sr {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: -1px;
    padding: 0;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }

  /* Reveal once: bars grow in when the chart first scrolls into view. */
  .is-armed .bc-v-col .bc-bar {
    transform: scaleY(0);
  }
  .is-armed .bc-h-track .bc-bar,
  .is-armed .bc-s-track {
    transform: scaleX(0);
  }
  .is-armed .bc-v-value,
  .is-armed .bc-h-value {
    opacity: 0;
  }
  .is-revealed .bc-bar,
  .is-revealed .bc-s-track {
    transition:
      transform 0.9s cubic-bezier(0.16, 1, 0.3, 1) var(--bc-delay, 0ms),
      filter 0.2s ease,
      opacity 0.2s ease;
  }
  .is-revealed .bc-v-value,
  .is-revealed .bc-h-value {
    transition: opacity 0.4s ease calc(var(--bc-delay, 0ms) + 450ms);
  }

  @media (max-width: 991px) {
    .bc-charts.is-two {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  @media (max-width: 600px) {
    .bc-v {
      --bc-plot-h: min(var(--bc-plot-h-base, 320px), 260px);
      --bc-col-min: var(--bc-col-min-sm, 34px);
      --bc-col-gap: 6px;
      grid-template-columns: minmax(0, 1fr);
    }
    /* Values sit on the bars, so the y-axis gives way to the bars on phones. */
    .bc-v-axis {
      display: none;
    }
    .bc-v-value {
      font-size: 10.5px;
    }
    .bc-v-labels span {
      font-size: 11px;
      letter-spacing: -0.01em;
    }
    .bc-v-tick {
      right: 5px;
      font-size: 10.5px;
    }
    .bc-card {
      padding: 16px;
      border-radius: 16px;
    }
  }

  @media (max-width: 480px) {
    .bc-h-row {
      grid-template-columns: minmax(0, 1fr) var(--bc-value-w, 64px);
      row-gap: 6px;
    }
    .bc-h-label {
      grid-column: 1 / -1;
    }
    .bc-h-grid,
    .bc-h-ticks {
      display: none;
    }
    .bc-legend {
      flex-direction: column;
      gap: 8px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .is-armed .bc-bar,
    .is-armed .bc-s-track,
    .is-armed .bc-v-value,
    .is-armed .bc-h-value {
      transform: none;
      opacity: 1;
    }
    .bc-bar,
    .bc-s-track,
    .bc-v-value,
    .bc-h-value {
      transition: none !important;
    }
  }
`;

function safeText(value) {
  return sanitizePlainText(value == null ? "" : String(value));
}

function managedNumber(props, key) {
  const raw = props?.[PREFIX + key];
  if (raw === null || raw === undefined || raw === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** Same Manage Section contract as the other site components. */
function buildManagedStyles(props) {
  const sectionBgType = String(props?.[PREFIX + "SectionBgType"] ?? "default");
  const sectionBgImage = String(props?.[PREFIX + "SectionBgImage"] ?? "").trim();
  const sectionBgColorKey = String(props?.[PREFIX + "SectionBgColorKey"] ?? "").trim();
  const sectionBgClassName = sectionBgType === "default" ? "defaultBackground" : undefined;
  const sectionBgStyle = {
    ...(sectionBgType === "image" && sectionBgImage
      ? {
          backgroundImage: `url(${JSON.stringify(sectionBgImage)})`,
          backgroundSize: "cover",
          backgroundPosition: "center center",
          backgroundRepeat: "no-repeat",
        }
      : sectionBgType === "color" && sectionBgColorKey
        ? { backgroundColor: getColor(sectionBgColorKey), backgroundImage: "none" }
        : {}),
  };
  [
    ["SectionPaddingTop", "paddingTop"],
    ["SectionPaddingBottom", "paddingBottom"],
    ["SectionMarginTop", "marginTop"],
    ["SectionMarginBottom", "marginBottom"],
  ].forEach(([key, css]) => {
    const n = managedNumber(props, key);
    if (n != null) sectionBgStyle[css] = `${n}px`;
  });

  const containerBgType = String(props?.[PREFIX + "PageContainerBgType"] ?? "default");
  const containerBgImage = String(props?.[PREFIX + "PageContainerBgImage"] ?? "").trim();
  const containerBgColorKey = String(props?.[PREFIX + "PageContainerBgColorKey"] ?? "").trim();
  const pageContainerBgStyle = {
    ...(containerBgType === "image" && containerBgImage
      ? {
          backgroundImage: `url(${JSON.stringify(containerBgImage)})`,
          backgroundSize: "cover",
          backgroundPosition: "center",
          backgroundRepeat: "no-repeat",
        }
      : containerBgType === "color" && containerBgColorKey
        ? { backgroundColor: getColor(containerBgColorKey), backgroundImage: "none" }
        : {}),
  };
  [
    ["PageContainerPaddingTop", "paddingTop"],
    ["PageContainerPaddingRight", "paddingRight"],
    ["PageContainerPaddingBottom", "paddingBottom"],
    ["PageContainerPaddingLeft", "paddingLeft"],
    ["PageContainerMarginTop", "marginTop"],
    ["PageContainerMarginBottom", "marginBottom"],
  ].forEach(([key, css]) => {
    const n = managedNumber(props, key);
    if (n != null) pageContainerBgStyle[css] = `${n}px`;
  });

  return {
    sectionBgClassName,
    sectionBgStyle: Object.keys(sectionBgStyle).length ? sectionBgStyle : undefined,
    pageContainerBgStyle: Object.keys(pageContainerBgStyle).length
      ? pageContainerBgStyle
      : undefined,
  };
}

/**
 * "static" until mounted (server HTML shows full bars, so nothing is lost
 * without JS), then "armed" (bars collapsed) and "revealed" the first time the
 * chart scrolls into view. Reduced-motion users stay on "static".
 */
function useRevealOnce(ref) {
  const [state, setState] = useState("static");
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof window === "undefined") return undefined;
    if (typeof IntersectionObserver === "undefined") return undefined;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return undefined;
    let frame = 0;
    setState("armed");
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        // Two frames so the collapsed state is painted before growing.
        frame = window.requestAnimationFrame(() => {
          frame = window.requestAnimationFrame(() => setState("revealed"));
        });
      },
      { threshold: 0.2 },
    );
    observer.observe(element);
    return () => {
      observer.disconnect();
      window.cancelAnimationFrame(frame);
    };
  }, [ref]);
  return state;
}

function resolveRowColor(row, index, chart) {
  if (row.colorKey) return getColor(row.colorKey);
  if (chart.type === "stacked" || chart.multiColor) {
    return getColor(BAR_CHART_SERIES_COLOR_KEYS[index % BAR_CHART_SERIES_COLOR_KEYS.length]);
  }
  return getColor(chart.barColorKey || "primary");
}

const TYPE_LABELS = {
  vertical: "Vertical bar chart",
  horizontal: "Horizontal bar chart",
  stacked: "100% stacked bar chart",
};

function ChartCard({ chart, revealState }) {
  const cardRef = useRef(null);
  const barRefs = useRef([]);
  const pointerTypeRef = useRef("mouse");
  const headingId = `bar-chart-${useId().replace(/:/g, "")}`;
  const [active, setActive] = useState(null);
  const [tip, setTip] = useState(null);

  const rows = useMemo(
    () =>
      chart.rows.map((row, index) => ({
        ...row,
        label: safeText(row.label) || `Item ${index + 1}`,
        displayText: safeText(row.displayText),
        color: resolveRowColor(row, index, chart),
      })),
    [chart],
  );
  const title = safeText(chart.title);
  const subtitle = safeText(chart.subtitle);
  const unitLabel = safeText(chart.unitLabel);
  const sourceNote = safeText(chart.sourceNote);
  const formatChart = useMemo(
    () => ({ ...chart, prefix: safeText(chart.prefix), suffix: safeText(chart.suffix) }),
    [chart],
  );
  const values = rows.map((row) => formatRowValue(row, formatChart));
  const total = rows.reduce((sum, row) => sum + row.value, 0);
  const maxValue = rows.reduce((max, row) => Math.max(max, row.value), 0);
  const scale = getNiceScale(maxValue);
  const percents = rows.map((row) => (total > 0 ? (row.value / total) * 100 : 0));
  const typeLabel = TYPE_LABELS[chart.type] || TYPE_LABELS.vertical;

  const summary = useMemo(() => {
    const parts = rows.slice(0, 12).map((row, index) =>
      chart.type === "stacked"
        ? `${row.label} ${values[index]} (${formatPercent(percents[index])})`
        : `${row.label} ${values[index]}`,
    );
    const more = rows.length > 12 ? `, and ${rows.length - 12} more` : "";
    return `${title || typeLabel}. ${typeLabel} with ${rows.length} ${
      rows.length === 1 ? "item" : "items"
    }: ${parts.join("; ")}${more}. Use the arrow keys to step through the values.`;
  }, [chart.type, percents, rows, title, typeLabel, values]);

  useIsoLayoutEffect(() => {
    if (active == null) {
      setTip(null);
      return;
    }
    const bar = barRefs.current[active];
    const card = cardRef.current;
    if (!bar || !card) return;
    const barBox = bar.getBoundingClientRect();
    const cardBox = card.getBoundingClientRect();
    const rawLeft =
      chart.type === "horizontal"
        ? barBox.right - cardBox.left
        : barBox.left + barBox.width / 2 - cardBox.left;
    const half = Math.min(110, cardBox.width / 2);
    setTip({
      left: Math.min(Math.max(rawLeft, half), cardBox.width - half),
      top: barBox.top - cardBox.top,
    });
  }, [active, chart.type]);

  const clearActive = useCallback(() => setActive(null), []);

  const handleKeyDown = (event) => {
    if (!rows.length) return;
    const forward = ["ArrowRight", "ArrowDown"].includes(event.key);
    const backward = ["ArrowLeft", "ArrowUp"].includes(event.key);
    if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      setActive(event.key === "Home" ? 0 : rows.length - 1);
      return;
    }
    if (event.key === "Escape") {
      setActive(null);
      return;
    }
    if (!forward && !backward) return;
    event.preventDefault();
    setActive((current) => {
      if (current == null) return forward ? 0 : rows.length - 1;
      return (current + (forward ? 1 : -1) + rows.length) % rows.length;
    });
  };

  // Mouse: hover shows the tooltip. Touch/pen: tap shows it, a second tap hides it.
  const barHandlers = (index) => ({
    ref: (node) => {
      barRefs.current[index] = node;
    },
    onPointerEnter: (event) => {
      if (event.pointerType === "mouse") setActive(index);
    },
    onPointerDown: (event) => {
      pointerTypeRef.current = event.pointerType || "mouse";
    },
    onClick: () =>
      setActive((current) =>
        current === index && pointerTypeRef.current !== "mouse" ? null : index,
      ),
  });

  const barClass = (index) => `bc-bar${active === index ? " is-active" : ""}`;
  const delay = (index) => `${Math.min(index, 12) * 70}ms`;

  const ticks = chart.showGridlines ? scale.ticks : [];
  const tickLabels = ticks.map((tick) => formatChartTick(tick, chart));

  let visual = null;
  if (!rows.length) {
    visual = null;
  } else if (chart.type === "stacked") {
    visual = (
      <>
        <div className="bc-s-track">
          {rows.map((row, index) => (
            <div
              key={index}
              className={barClass(index)}
              style={{ flex: `0 0 ${percents[index]}%`, "--bc-color": row.color }}
              {...barHandlers(index)}
            />
          ))}
        </div>
        <ul className="bc-legend" aria-hidden="true">
          {rows.map((row, index) => (
            <li key={index}>
              <span className="bc-swatch" style={{ "--bc-color": row.color }} />
              <span>
                {row.label} <strong>{values[index]}</strong> ({formatPercent(percents[index])})
              </span>
            </li>
          ))}
        </ul>
      </>
    );
  } else if (chart.type === "horizontal") {
    const longestLabel = rows.reduce((max, row) => Math.max(max, row.label.length), 0);
    const longestValue = values.reduce((max, value) => Math.max(max, value.length), 0);
    visual = (
      <div
        className="bc-h"
        style={{
          "--bc-label-max": `${Math.min(220, Math.max(70, longestLabel * 7.5 + 8))}px`,
          "--bc-value-w": chart.showValues
            ? `${Math.max(36, Math.ceil(longestValue * 7.6) + 6)}px`
            : "0px",
        }}
      >
        <div className="bc-h-rows">
          {ticks.length ? (
            <div className="bc-h-grid" aria-hidden="true">
              {ticks.map((tick) => (
                <span
                  key={tick}
                  className="bc-gridline-v"
                  style={{ left: `${(tick / scale.max) * 100}%` }}
                />
              ))}
            </div>
          ) : null}
          {rows.map((row, index) => (
            <div className="bc-h-row" key={index}>
              <span className="bc-h-label">{row.label}</span>
              <div className="bc-h-track">
                <div
                  className={barClass(index)}
                  style={{
                    width: `${(row.value / scale.max) * 100}%`,
                    "--bc-color": row.color,
                    "--bc-delay": delay(index),
                  }}
                  {...barHandlers(index)}
                />
              </div>
              <span className="bc-h-value" style={{ "--bc-delay": delay(index) }}>
                {chart.showValues ? values[index] : null}
              </span>
            </div>
          ))}
        </div>
        {ticks.length ? (
          <div className="bc-h-ticks" aria-hidden="true">
            {ticks.map((tick, index) => (
              <span key={tick} style={{ left: `${(tick / scale.max) * 100}%` }}>
                {tickLabels[index]}
              </span>
            ))}
          </div>
        ) : null}
      </div>
    );
  } else {
    const longestValue = chart.showValues
      ? values.reduce((max, value) => Math.max(max, value.length), 0)
      : 0;
    // Column width only has to fit the value label above the bar; phones use
    // a smaller label font, so they get their own (narrower) minimum.
    const colMin = Math.min(120, Math.max(44, Math.ceil(longestValue * 7.2) + 6));
    const colMinSm = Math.min(96, Math.max(34, Math.ceil(longestValue * 5.8) + 2));
    const longestTick = tickLabels.reduce((max, label) => Math.max(max, label.length), 0);
    visual = (
      <div
        className="bc-v"
        style={{
          "--bc-plot-h-base": `${chart.height}px`,
          "--bc-col-min-lg": `${colMin}px`,
          "--bc-col-min-sm": `${colMinSm}px`,
          "--bc-cols": rows.length,
        }}
      >
        <div
          className="bc-v-axis"
          aria-hidden="true"
          style={{ width: ticks.length ? `${Math.ceil(longestTick * 6.8) + 12}px` : 0 }}
        >
          <div className="bc-v-axis-area">
            {ticks.map((tick, index) => (
              <span
                key={tick}
                className="bc-v-tick"
                style={{ bottom: `${(tick / scale.max) * 100}%` }}
              >
                {tickLabels[index]}
              </span>
            ))}
          </div>
        </div>
        <div className="bc-v-scroll" onScroll={clearActive}>
          <div className="bc-v-inner">
            <div className="bc-v-plot">
              <div className="bc-v-area">
                {ticks.slice(1).map((tick) => (
                  <span
                    key={tick}
                    className="bc-gridline"
                    aria-hidden="true"
                    style={{ bottom: `${(tick / scale.max) * 100}%` }}
                  />
                ))}
                {rows.map((row, index) => {
                  const pct = (row.value / scale.max) * 100;
                  return (
                    <div className="bc-v-col" key={index}>
                      {chart.showValues ? (
                        <span
                          className="bc-v-value"
                          style={{ bottom: `calc(${pct}% + 6px)`, "--bc-delay": delay(index) }}
                        >
                          {values[index]}
                        </span>
                      ) : null}
                      <div
                        className={barClass(index)}
                        style={{
                          height: `${pct}%`,
                          minHeight: row.value > 0 ? 2 : 0,
                          "--bc-color": row.color,
                          "--bc-delay": delay(index),
                        }}
                        {...barHandlers(index)}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="bc-v-labels">
              {rows.map((row, index) => (
                <span key={index}>{row.label}</span>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const activeRow = active != null ? rows[active] : null;
  const activeText = activeRow
    ? `${activeRow.label}: ${values[active]}${
        chart.type === "stacked" ? `, ${formatPercent(percents[active])} of total` : ""
      }`
    : "";

  return (
    <figure
      className={`bc-card is-${revealState}`}
      ref={cardRef}
      aria-labelledby={title ? headingId : undefined}
      onMouseLeave={clearActive}
    >
      {title || subtitle ? (
        <figcaption>
          {title ? (
            <h3 className="bc-card-title" id={headingId}>
              {title}
            </h3>
          ) : null}
          {subtitle ? <p className="bc-card-subtitle">{subtitle}</p> : null}
        </figcaption>
      ) : null}
      {unitLabel && rows.length ? <p className="bc-unit">{unitLabel}</p> : null}

      {rows.length ? (
        <div
          className={`bc-visual${active != null ? " has-active" : ""}`}
          role="img"
          aria-label={summary}
          tabIndex={0}
          onKeyDown={handleKeyDown}
          onBlur={clearActive}
        >
          {visual}
        </div>
      ) : (
        <p className="bc-empty">No figures added yet.</p>
      )}

      <p className="bc-sr" aria-live="polite">
        {activeText}
      </p>

      {rows.length ? (
        <table className="bc-sr">
          <caption>{title || typeLabel}</caption>
          <thead>
            <tr>
              <th scope="col">Item</th>
              <th scope="col">Value</th>
              {chart.type === "stacked" ? <th scope="col">Share</th> : null}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={index}>
                <th scope="row">{row.label}</th>
                <td>{values[index]}</td>
                {chart.type === "stacked" ? <td>{formatPercent(percents[index])}</td> : null}
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}

      {sourceNote ? <p className="bc-source">{sourceNote}</p> : null}

      {tip && activeRow ? (
        <div className="bc-tip" aria-hidden="true" style={{ left: tip.left, top: tip.top }}>
          <strong>{activeRow.label}</strong>
          <span>
            {values[active]}
            {chart.type === "stacked" ? ` · ${formatPercent(percents[active])}` : ""}
          </span>
        </div>
      ) : null}
    </figure>
  );
}

/**
 * Site component: BarChart (T3-08).
 * Vertical, horizontal or 100% stacked bar charts drawn with plain HTML/CSS.
 * One or two charts per section; every value is edited row by row in the drawer.
 */
export default function BarChart(props) {
  const data = useMemo(() => normalizeBarChartProps(props), [props]);
  const chartsRef = useRef(null);
  const revealState = useRevealOnce(chartsRef);
  const { sectionBgClassName, sectionBgStyle, pageContainerBgStyle } = buildManagedStyles(props);

  const titleAlign = getTitleAlign(props, "left", PREFIX);
  const subTitle = safeText(data.barChartSubTitle);
  const mainTitle = safeText(data.barChartMainTitle);
  const intro = safeText(data.barChartIntro);
  const subTitleColor = data.barChartSubTitleColorKey
    ? getColor(data.barChartSubTitleColorKey)
    : undefined;
  const mainTitleColor = data.barChartMainTitleColorKey
    ? getColor(data.barChartMainTitleColorKey)
    : undefined;
  const rootStyle = {
    ...(data.barChartTextColorKey ? { "--bc-text": getColor(data.barChartTextColorKey) } : {}),
    ...(data.barChartCardBgColorKey ? { "--bc-card-bg": getColor(data.barChartCardBgColorKey) } : {}),
    ...(data.barChartCardBorderColorKey
      ? { "--bc-card-border": getColor(data.barChartCardBorderColorKey) }
      : {}),
  };
  const charts = data.barChartCharts;
  const showHeader =
    (data.barChartSubTitleEnabled && subTitle) || (data.barChartTitleEnabled && mainTitle) || intro;

  if (!charts.length && !showHeader) return null;

  return (
    <FullWidthBackground className={sectionBgClassName} $managedStyle={sectionBgStyle}>
      <PageContainer $managedStyle={pageContainerBgStyle}>
        <div className="fable-section fable-scheme">
          <Root style={rootStyle}>
            {showHeader ? (
              <div className="bc-header" style={getHeaderAlignStyles(titleAlign)}>
                {data.barChartSubTitleEnabled && subTitle ? (
                  <p
                    className="fable-eyebrow"
                    style={{
                      ...(subTitleColor ? { color: subTitleColor } : {}),
                      ...getSubtitleAlignStyles(titleAlign),
                    }}
                  >
                    {subTitle}
                  </p>
                ) : null}
                {data.barChartTitleEnabled && mainTitle ? (
                  <h2
                    className="fable-heading"
                    style={{
                      ...(mainTitleColor ? { color: mainTitleColor } : {}),
                      ...getTitleAlignStyles(titleAlign),
                    }}
                  >
                    {renderHighlightedTitle(mainTitle, props)}
                  </h2>
                ) : null}
                {intro ? (
                  <p className="bc-intro" style={getSubtitleAlignStyles(titleAlign)}>
                    {intro}
                  </p>
                ) : null}
              </div>
            ) : null}
            <div
              ref={chartsRef}
              className={`bc-charts${charts.length === 2 && data.barChartSideBySide ? " is-two" : ""}`}
            >
              {charts.map((chart, index) => (
                <ChartCard key={index} chart={chart} revealState={revealState} />
              ))}
            </div>
          </Root>
        </div>
      </PageContainer>
    </FullWidthBackground>
  );
}

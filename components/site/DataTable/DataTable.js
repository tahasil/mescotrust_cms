"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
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
  DATA_TABLE_PREFIX,
  formatDataTableCell,
  normalizeDataTableProps,
} from "./dataTableData";

const PREFIX = DATA_TABLE_PREFIX;

const Root = styled.div`
  --dt-text: var(--fable-ink-soft, rgba(42, 40, 62, 0.76));
  --dt-ink: var(--fable-ink, #2a283e);
  --dt-muted: var(--fable-ink-muted, rgba(42, 40, 62, 0.68));
  --dt-border: var(--fable-border, rgba(42, 40, 62, 0.14));
  --dt-card-bg: var(--fable-white, #fff);
  --dt-stripe-bg: color-mix(in srgb, var(--fable-surface, #f2f0ea) 70%, var(--dt-card-bg));
  --dt-head-bg: var(--fable-primary, #e03c33);
  --dt-head-text: var(--fable-white, #fff);
  --dt-emphasis-bg: color-mix(in srgb, var(--fable-primary, #e03c33) 8%, var(--dt-card-bg));

  .dt-header {
    margin-bottom: clamp(24px, 3.4vw, 40px);
  }
  .dt-header .fable-heading {
    max-width: 100%;
    margin-bottom: 0;
  }
  .dt-intro {
    max-width: 68ch;
    margin: 16px 0 0;
    color: var(--dt-text);
    font-size: 17px;
  }

  .dt-frame {
    position: relative;
    overflow: hidden;
    border: 1px solid var(--dt-border);
    border-radius: 16px;
    background: var(--dt-card-bg);
  }
  .dt-scroll {
    overflow-x: auto;
    overscroll-behavior-x: contain;
    scrollbar-width: thin;
    outline: none;
  }
  .dt-scroll:focus-visible {
    box-shadow: inset 0 0 0 3px color-mix(in srgb, var(--fable-primary, #e03c33) 45%, transparent);
  }
  .dt-table {
    width: 100%;
    min-width: 100%;
    border-collapse: separate;
    border-spacing: 0;
    color: var(--dt-text);
    font-size: 15px;
    line-height: 1.45;
  }
  .dt-table th,
  .dt-table td {
    padding: 13px 18px;
    border-bottom: 1px solid var(--dt-border);
    background: var(--dt-row-bg, var(--dt-card-bg));
    text-align: left;
    vertical-align: top;
    overflow-wrap: break-word;
  }
  .dt-table thead th {
    background: var(--dt-card-bg);
    color: var(--dt-ink);
    font-size: 13px;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    white-space: nowrap;
    border-bottom: 2px solid var(--dt-ink);
  }
  .dt-table.has-head-highlight thead th {
    background: var(--dt-head-bg);
    color: var(--dt-head-text);
    border-bottom-color: transparent;
  }
  .dt-table tbody th {
    color: var(--dt-ink);
    font-weight: 650;
  }
  .dt-table tbody tr:last-child > * {
    border-bottom: 0;
  }
  .dt-table.is-striped tbody tr:nth-child(even) {
    --dt-row-bg: var(--dt-stripe-bg);
  }
  .dt-table tbody tr.is-emphasis {
    --dt-row-bg: var(--dt-emphasis-bg);
  }
  .dt-table tbody tr.is-emphasis > * {
    color: var(--dt-ink);
    font-weight: 700;
  }
  .dt-table th:first-child,
  .dt-table td:first-child {
    min-width: 7.5em;
  }
  .dt-table .is-number {
    text-align: right;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .dt-table.has-sticky th:first-child,
  .dt-table.has-sticky td:first-child {
    position: sticky;
    left: 0;
    z-index: 1;
  }
  .dt-frame.is-scrolled .dt-table.has-sticky th:first-child,
  .dt-frame.is-scrolled .dt-table.has-sticky td:first-child {
    box-shadow: 6px 0 10px -6px rgba(0, 0, 0, 0.22);
  }
  .dt-hint {
    margin: 10px 0 0;
    color: var(--dt-muted);
    font-size: 12.5px;
  }
  .dt-source {
    margin: 14px 0 0;
    color: var(--dt-muted);
    font-size: 13px;
    line-height: 1.5;
  }
  .dt-empty {
    padding: 28px 16px;
    color: var(--dt-muted);
    font-size: 14px;
    text-align: center;
  }

  @media (max-width: 640px) {
    .dt-table th,
    .dt-table td {
      padding: 11px 14px;
      font-size: 14px;
    }

    /* Stacked cards on phones (optional layout). */
    .dt-frame.is-cards {
      overflow: visible;
      border: 0;
      background: transparent;
    }
    .is-cards .dt-scroll {
      overflow: visible;
    }
    .is-cards .dt-table,
    .is-cards .dt-table tbody,
    .is-cards .dt-table tr,
    .is-cards .dt-table th,
    .is-cards .dt-table td {
      display: block;
      width: 100%;
    }
    .is-cards .dt-table thead {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      white-space: nowrap;
    }
    .is-cards .dt-table tbody tr {
      --dt-row-bg: var(--dt-card-bg);
      margin-bottom: 12px;
      overflow: hidden;
      border: 1px solid var(--dt-border);
      border-radius: 14px;
      background: var(--dt-card-bg);
    }
    .is-cards .dt-table tbody tr.is-emphasis {
      --dt-row-bg: var(--dt-emphasis-bg);
    }
    .is-cards .dt-table tbody tr > * {
      position: static;
      min-width: 0;
      display: grid;
      grid-template-columns: minmax(0, 42%) minmax(0, 1fr);
      gap: 12px;
      border-bottom: 1px solid var(--dt-border);
      text-align: left;
      white-space: normal;
      box-shadow: none !important;
    }
    .is-cards .dt-table tbody tr > *:last-child {
      border-bottom: 0;
    }
    .is-cards .dt-table tbody tr > *::before {
      content: attr(data-label);
      color: var(--dt-muted);
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 0.04em;
      text-transform: uppercase;
    }
    .is-cards .dt-table tbody tr > .is-number {
      text-align: right;
    }
    .is-cards .dt-table tbody tr > th.dt-row-title {
      display: block;
      background: var(--dt-head-bg);
      color: var(--dt-head-text);
    }
    .is-cards .dt-table:not(.has-head-highlight) tbody tr > th.dt-row-title {
      background: var(--dt-row-bg);
      color: var(--dt-ink);
      border-bottom: 2px solid var(--dt-ink);
    }
    .is-cards .dt-table tbody tr > th.dt-row-title::before {
      content: none;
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
 * Site component: DataTable (T3-08).
 * Title, intro, and a table whose columns and rows are edited row by row in
 * the drawer. Scrolls sideways on narrow screens with the first column kept in
 * view, or stacks each row as a card when the admin picks that layout.
 */
export default function DataTable(props) {
  const data = useMemo(() => normalizeDataTableProps(props), [props]);
  const scrollRef = useRef(null);
  const [overflowing, setOverflowing] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const titleId = `data-table-${useId().replace(/:/g, "")}`;

  const { sectionBgClassName, sectionBgStyle, pageContainerBgStyle } = buildManagedStyles(props);
  const titleAlign = getTitleAlign(props, "left", PREFIX);
  const subTitle = safeText(data.dataTableSubTitle);
  const mainTitle = safeText(data.dataTableMainTitle);
  const intro = safeText(data.dataTableIntro);
  const sourceNote = safeText(data.dataTableSourceNote);
  const columns = data.dataTableColumns.map((column, index) => ({
    ...column,
    label: safeText(column.label) || `Column ${index + 1}`,
  }));
  const rows = data.dataTableRows;
  const isCards = data.dataTableMobileLayout === "cards";

  useEffect(() => {
    const element = scrollRef.current;
    if (!element || typeof ResizeObserver === "undefined") return undefined;
    const update = () => {
      setOverflowing(element.scrollWidth > element.clientWidth + 1);
      setScrolled(element.scrollLeft > 2);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    if (element.firstElementChild) observer.observe(element.firstElementChild);
    return () => observer.disconnect();
  }, [columns.length, rows.length]);

  const color = (key) => (key ? getColor(key) : undefined);
  const rootStyle = Object.fromEntries(
    [
      ["--dt-text", color(data.dataTableTextColorKey)],
      ["--dt-head-bg", color(data.dataTableHeaderBgColorKey)],
      ["--dt-head-text", color(data.dataTableHeaderTextColorKey)],
      ["--dt-stripe-bg", color(data.dataTableStripeBgColorKey)],
      ["--dt-border", color(data.dataTableBorderColorKey)],
      ["--dt-card-bg", color(data.dataTableCardBgColorKey)],
    ].filter(([, value]) => value),
  );
  const subTitleColor = color(data.dataTableSubTitleColorKey);
  const mainTitleColor = color(data.dataTableMainTitleColorKey);
  const showTitle = data.dataTableTitleEnabled && mainTitle;
  const showHeader = (data.dataTableSubTitleEnabled && subTitle) || showTitle || intro;

  if (!columns.length && !showHeader) return null;

  const tableClass = [
    "dt-table",
    data.dataTableHeaderHighlight ? "has-head-highlight" : "",
    data.dataTableStriped ? "is-striped" : "",
    data.dataTableStickyFirstColumn && columns.length > 1 ? "has-sticky" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <FullWidthBackground className={sectionBgClassName} $managedStyle={sectionBgStyle}>
      <PageContainer $managedStyle={pageContainerBgStyle}>
        <div className="fable-section fable-scheme">
          <Root style={rootStyle}>
            {showHeader ? (
              <div className="dt-header" style={getHeaderAlignStyles(titleAlign)}>
                {data.dataTableSubTitleEnabled && subTitle ? (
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
                {showTitle ? (
                  <h2
                    id={titleId}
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
                  <p className="dt-intro" style={getSubtitleAlignStyles(titleAlign)}>
                    {intro}
                  </p>
                ) : null}
              </div>
            ) : null}

            {columns.length ? (
              <>
                <div
                  className={`dt-frame${isCards ? " is-cards" : ""}${scrolled ? " is-scrolled" : ""}`}
                >
                  <div
                    ref={scrollRef}
                    className="dt-scroll"
                    role="region"
                    aria-labelledby={showTitle ? titleId : undefined}
                    aria-label={showTitle ? undefined : "Data table"}
                    tabIndex={overflowing ? 0 : undefined}
                    onScroll={(event) => setScrolled(event.currentTarget.scrollLeft > 2)}
                  >
                    <table
                      className={tableClass}
                      aria-labelledby={showTitle ? titleId : undefined}
                    >
                      <thead>
                        <tr>
                          {columns.map((column) => (
                            <th
                              key={column.id}
                              scope="col"
                              className={column.type === "number" ? "is-number" : undefined}
                            >
                              {column.label}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {rows.length ? (
                          rows.map((row, rowIndex) => (
                            <tr key={rowIndex} className={row.emphasis ? "is-emphasis" : undefined}>
                              {columns.map((column, columnIndex) => {
                                const text = formatDataTableCell(
                                  safeText(row.cells[column.id]),
                                  column,
                                  data.dataTableFormatNumbers,
                                );
                                const isRowHeader =
                                  columnIndex === 0 && data.dataTableFirstColumnIsHeader;
                                const className = [
                                  column.type === "number" ? "is-number" : "",
                                  isRowHeader ? "dt-row-title" : "",
                                ]
                                  .filter(Boolean)
                                  .join(" ") || undefined;
                                return isRowHeader ? (
                                  <th
                                    key={column.id}
                                    scope="row"
                                    className={className}
                                    data-label={column.label}
                                  >
                                    {text}
                                  </th>
                                ) : (
                                  <td key={column.id} className={className} data-label={column.label}>
                                    {text}
                                  </td>
                                );
                              })}
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={columns.length} className="dt-empty">
                              No rows added yet.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
                {overflowing ? (
                  <p className="dt-hint" aria-hidden="true">
                    Scroll sideways to see all columns.
                  </p>
                ) : null}
              </>
            ) : null}

            {sourceNote ? <p className="dt-source">{sourceNote}</p> : null}
          </Root>
        </div>
      </PageContainer>
    </FullWidthBackground>
  );
}

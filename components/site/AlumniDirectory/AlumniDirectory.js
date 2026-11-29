"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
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
  AlumniStyles,
  MembersOnlyNotice,
  Notice,
  Pager,
  ProfileCard,
  SkeletonGrid,
} from "@/components/alumni/AlumniUi";
import { ACCOUNT_PATH, alumniFetch } from "@/components/alumni/alumniClient";
import {
  ALUMNI_DIRECTORY_FILTERS,
  ALUMNI_DIRECTORY_PREFIX,
  normalizeAlumniDirectoryProps,
} from "./alumniDirectoryData";

const PREFIX = ALUMNI_DIRECTORY_PREFIX;
const SEARCH_DELAY_MS = 350;
const EMPTY_FILTERS = { institution: "", batch: "", country: "", profession: "" };

const Root = styled.div`
  .ad-header {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    justify-content: space-between;
    gap: 16px 24px;
    margin-bottom: clamp(24px, 3.4vw, 40px);
  }
  .ad-header.is-center {
    flex-direction: column;
    align-items: center;
  }
  .ad-header.is-right {
    flex-direction: row-reverse;
  }
  .ad-heading {
    flex: 1 1 420px;
    min-width: 0;
  }
  .ad-heading .fable-heading {
    max-width: 100%;
    margin-bottom: 0;
  }
  .ad-intro {
    max-width: 68ch;
    margin: 16px 0 0;
    color: var(--ad-text, var(--fable-ink-soft));
    font-size: 17px;
  }
  .ad-header.is-center .ad-heading {
    flex: 0 0 auto;
    width: 100%;
  }
  .ad-header.is-center .ad-intro {
    margin-left: auto;
    margin-right: auto;
  }
  .ad-account {
    flex: 0 0 auto;
  }

  /* Only as many filter columns as there are filters shown. */
  @media (min-width: 1024px) {
    .al-filters.ad-filters {
      grid-template-columns: 2fr repeat(var(--ad-filter-count, 4), minmax(0, 1fr));
    }
    .al-filters.ad-filters.is-search-only {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  .ad-filters .is-search input {
    padding-left: 44px;
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='18' height='18' viewBox='0 0 24 24' fill='none' stroke='%23888' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='11' cy='11' r='7'/%3E%3Cpath d='m20 20-3.5-3.5'/%3E%3C/svg%3E");
    background-repeat: no-repeat;
    background-position: 16px center;
  }
  .ad-filters input[type="search"]::-webkit-search-cancel-button {
    cursor: pointer;
  }

  .ad-result-row {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 6px 16px;
    margin-bottom: 16px;
  }
  .ad-result-row .al-result-line {
    margin: 0;
  }
  .ad-empty p {
    margin: 0 0 12px;
  }
  .ad-empty p:last-child {
    margin-bottom: 0;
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

function resultLine(total, hasSearch) {
  // With no search, the empty state below already says nobody is listed yet.
  if (!total) return hasSearch ? "No alumni match your search" : "";
  return `${total.toLocaleString("en-IN")} ${total === 1 ? "alumni member" : "alumni"}`;
}

/** Scrolls the section top into view after a page change, if it's off screen. */
function bringIntoView(element) {
  if (!element || typeof window === "undefined") return;
  const top = element.getBoundingClientRect().top;
  if (top >= 0 && top < window.innerHeight * 0.4) return;
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  element.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
}

/**
 * Site component: AlumniDirectory (UAT3 T3-14).
 * Search and filter approved alumni (institution, batch, country,
 * profession). Members-only when MESCO sets the directory to signed-in
 * alumni only, in which case visitors see a sign-in notice instead.
 */
export default function AlumniDirectory(props) {
  const data = useMemo(() => normalizeAlumniDirectoryProps(props), [props]);
  const uid = useId().replace(/:/g, "");
  const rootRef = useRef(null);

  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);
  const [state, setState] = useState({ loading: true, error: "", result: null });
  const [facets, setFacets] = useState(null);
  const [viewer, setViewer] = useState(null);

  const pageSize = data.alumniDirectoryPageSize;
  const columns = data.alumniDirectoryColumns;
  const showAccountButton = data.alumniDirectoryShowAccountButton;

  // A new search or filter starts again from the first page. Both updates are
  // batched, so each change makes one request.
  const searchedRef = useRef("");
  const runSearch = useCallback((value) => {
    if (searchedRef.current === value) return;
    searchedRef.current = value;
    setDebouncedQuery(value);
    setPage(1);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => runSearch(query.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [query, runSearch]);

  // The editor changed the page size: page 3 of 12 may not exist at 36.
  const lastPageSizeRef = useRef(pageSize);
  useEffect(() => {
    if (lastPageSizeRef.current === pageSize) return;
    lastPageSizeRef.current = pageSize;
    setPage(1);
  }, [pageSize]);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams();
    if (debouncedQuery) params.set("q", debouncedQuery);
    Object.entries(filters).forEach(([key, value]) => {
      if (value) params.set(key, value);
    });
    params.set("page", String(page));
    params.set("pageSize", String(pageSize));
    setState((prev) => ({ ...prev, loading: true, error: "" }));
    alumniFetch(`directory?${params.toString()}`, { signal: controller.signal }).then((res) => {
      if (res.aborted) return;
      if (!res.ok) {
        setState({ loading: false, error: res.error, result: null });
        return;
      }
      if (res.data?.facets) setFacets(res.data.facets);
      setState({ loading: false, error: "", result: res.data || {} });
    });
    return () => controller.abort();
  }, [debouncedQuery, filters, page, pageSize, reloadKey]);

  useEffect(() => {
    if (!showAccountButton) return undefined;
    const controller = new AbortController();
    alumniFetch("config", { signal: controller.signal }).then((res) => {
      if (res.ok) setViewer(res.data?.viewer || null);
    });
    return () => controller.abort();
  }, [showAccountButton]);

  const changePage = useCallback((next) => {
    setPage(next);
    bringIntoView(rootRef.current);
  }, []);

  const setFilter = (key, value) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
    setPage(1);
  };
  const hasSearch = Boolean(debouncedQuery) || Object.values(filters).some(Boolean);
  const clearAll = () => {
    setQuery("");
    searchedRef.current = "";
    setDebouncedQuery("");
    setFilters(EMPTY_FILTERS);
    setPage(1);
  };

  const { sectionBgClassName, sectionBgStyle, pageContainerBgStyle } = buildManagedStyles(props);
  const titleAlign = getTitleAlign(props, "left", PREFIX);
  const subTitle = safeText(data.alumniDirectorySubTitle);
  const mainTitle = safeText(data.alumniDirectoryMainTitle);
  const intro = safeText(data.alumniDirectoryIntro);
  const color = (key) => (key ? getColor(key) : undefined);
  const subTitleColor = color(data.alumniDirectorySubTitleColorKey);
  const mainTitleColor = color(data.alumniDirectoryMainTitleColorKey);
  const textColor = color(data.alumniDirectoryTextColorKey);
  const showSubTitle = data.alumniDirectorySubTitleEnabled && subTitle;
  const showTitle = data.alumniDirectoryTitleEnabled && mainTitle;

  const result = state.result;
  const restricted = result?.restricted === true;
  const items = Array.isArray(result?.items) ? result.items : [];
  const total = Number(result?.total) || 0;
  const signedIn = viewer?.signedIn === true || result?.signedIn === true;
  const accountLabel = safeText(signedIn ? data.alumniDirectoryAccountLabel : data.alumniDirectoryJoinLabel);

  // A filter shows only when the editor left it on and there is something to pick.
  const visibleFilters = ALUMNI_DIRECTORY_FILTERS.filter((filter) => {
    if (!data[filter.prop]) return false;
    const options = facets?.[filter.facet];
    return Array.isArray(options) && options.length > 0;
  });
  const showControls = !restricted && Boolean(result || facets);
  const firstLoad = state.loading && !result;

  const headerClass = `ad-header${titleAlign === "center" ? " is-center" : titleAlign === "right" ? " is-right" : ""}`;
  const showHeading = showSubTitle || showTitle || intro;
  const accountButton =
    showAccountButton && accountLabel ? (
      <div className="ad-account">
        <Link href={ACCOUNT_PATH} className="fable-button" prefetch={false}>
          {accountLabel}
        </Link>
      </div>
    ) : null;

  return (
    <FullWidthBackground className={sectionBgClassName} $managedStyle={sectionBgStyle}>
      <PageContainer $managedStyle={pageContainerBgStyle}>
        <div className="fable-section fable-scheme">
          <AlumniStyles>
            <Root ref={rootRef} style={textColor ? { "--ad-text": textColor } : undefined}>
              {showHeading || accountButton ? (
                <div className={headerClass}>
                  {showHeading ? (
                    <div className="ad-heading" style={getHeaderAlignStyles(titleAlign)}>
                      {showSubTitle ? (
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
                          id={`${uid}-title`}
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
                        <p className="ad-intro" style={getSubtitleAlignStyles(titleAlign)}>
                          {intro}
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                  {accountButton}
                </div>
              ) : null}

              {showControls ? (
                <form
                  role="search"
                  aria-label="Search the alumni directory"
                  className={`al-filters ad-filters${visibleFilters.length ? "" : " is-search-only"}`}
                  style={{ "--ad-filter-count": visibleFilters.length || 1 }}
                  onSubmit={(event) => {
                    event.preventDefault();
                    runSearch(query.trim());
                  }}
                >
                  <div className="is-search">
                    <label htmlFor={`${uid}-q`} className="sr-only">
                      Search alumni
                    </label>
                    <input
                      id={`${uid}-q`}
                      type="search"
                      value={query}
                      maxLength={80}
                      autoComplete="off"
                      enterKeyHint="search"
                      placeholder={safeText(data.alumniDirectorySearchPlaceholder)}
                      onChange={(event) => setQuery(event.target.value)}
                    />
                  </div>
                  {visibleFilters.map((filter) => (
                    <div key={filter.key}>
                      <label htmlFor={`${uid}-${filter.key}`} className="sr-only">
                        {filter.label}
                      </label>
                      <select
                        id={`${uid}-${filter.key}`}
                        value={filters[filter.key]}
                        onChange={(event) => setFilter(filter.key, event.target.value)}
                      >
                        <option value="">{filter.allLabel}</option>
                        {facets[filter.facet].map((option) => {
                          const text = safeText(option);
                          return (
                            <option key={text} value={text}>
                              {filter.key === "batch" ? `Batch of ${text}` : text}
                            </option>
                          );
                        })}
                      </select>
                    </div>
                  ))}
                </form>
              ) : null}

              {firstLoad ? (
                <SkeletonGrid count={Math.min(pageSize, columns * 2)} cols={columns} />
              ) : state.error && !result ? (
                <Notice
                  tone="bad"
                  title="The directory didn't load"
                  action={
                    <button
                      type="button"
                      className="fable-button al-button-ghost"
                      onClick={() => setReloadKey((n) => n + 1)}
                    >
                      Try again
                    </button>
                  }
                >
                  {state.error}
                </Notice>
              ) : restricted ? (
                <MembersOnlyNotice signedIn={signedIn} what="the alumni directory" />
              ) : (
                <div aria-busy={state.loading ? "true" : undefined}>
                  <div className="ad-result-row">
                    <p
                      className={`al-result-line${!state.loading && !total ? " sr-only" : ""}`}
                      role="status"
                      aria-live="polite"
                    >
                      {state.loading ? "Searching…" : resultLine(total, hasSearch)}
                    </p>
                    {hasSearch ? (
                      <button type="button" className="al-link-button" onClick={clearAll}>
                        Clear search
                      </button>
                    ) : null}
                  </div>

                  {state.error ? (
                    <Notice tone="bad">{state.error}</Notice>
                  ) : state.loading ? (
                    <SkeletonGrid count={Math.min(pageSize, columns * 2)} cols={columns} />
                  ) : items.length ? (
                    <>
                      <ul
                        className="al-grid is-people"
                        style={{ "--al-cols": columns, listStyle: "none", margin: 0, padding: 0 }}
                        aria-labelledby={showTitle ? `${uid}-title` : undefined}
                        aria-label={showTitle ? undefined : "Alumni"}
                      >
                        {items.map((profile) => (
                          <li key={profile.slug} style={{ minWidth: 0 }}>
                            <ProfileCard profile={profile} />
                          </li>
                        ))}
                      </ul>
                      <Pager page={Number(result?.page) || page} totalPages={Number(result?.totalPages) || 1} onChange={changePage} />
                    </>
                  ) : (
                    <div className="al-empty ad-empty">
                      {hasSearch ? (
                        <>
                          <p>No alumni match your search. Try a shorter name or fewer filters.</p>
                          <p>
                            <button type="button" className="al-link-button" onClick={clearAll}>
                              Show all alumni
                            </button>
                          </p>
                        </>
                      ) : (
                        <p>No alumni are listed in the directory yet.</p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </Root>
          </AlumniStyles>
        </div>
      </PageContainer>
    </FullWidthBackground>
  );
}

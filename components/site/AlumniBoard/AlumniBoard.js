"use client";

import { useCallback, useEffect, useId, useMemo, useReducer, useRef, useState } from "react";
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
  EventCard,
  MembersOnlyNotice,
  Notice,
  Pager,
  PostList,
  SkeletonGrid,
} from "@/components/alumni/AlumniUi";
import { ACCOUNT_PATH, alumniFetch } from "@/components/alumni/alumniClient";
import {
  ALUMNI_BOARD_PREFIX,
  ALUMNI_BOARD_TAB_INFO,
  normalizeAlumniBoardProps,
} from "./alumniBoardData";

const PREFIX = ALUMNI_BOARD_PREFIX;
const PAGE_SIZE = 12;

const Root = styled.div`
  .ab-header {
    margin-bottom: clamp(24px, 3.4vw, 40px);
  }
  .ab-header .fable-heading {
    max-width: 100%;
    margin-bottom: 0;
  }
  .ab-intro {
    max-width: 68ch;
    margin: 16px 0 0;
    color: var(--ab-text, var(--fable-ink-soft));
    font-size: 17px;
  }
  .ab-header.is-center .ab-intro {
    margin-left: auto;
    margin-right: auto;
  }

  .ab-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px 20px;
    margin-bottom: clamp(20px, 2.6vw, 32px);
  }
  .ab-toolbar .fable-filters {
    margin-bottom: 0;
  }
  .ab-toolbar.is-center {
    justify-content: center;
  }
  .ab-tab:focus-visible {
    outline: 2px solid var(--fable-primary);
    outline-offset: 2px;
  }
  .ab-action {
    margin-left: auto;
  }
  .ab-toolbar.is-center .ab-action {
    margin-left: 0;
  }

  .ab-panel:focus-visible {
    outline: 2px solid var(--fable-primary);
    outline-offset: 4px;
    border-radius: 12px;
  }
  .ab-list {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .ab-list > li {
    min-width: 0;
  }
  .ab-group + .ab-group {
    margin-top: clamp(28px, 3.4vw, 44px);
  }
  .ab-group-title {
    margin: 0 0 14px;
    color: var(--fable-ink-muted);
    font-size: 13px;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  @media (max-width: 599px) {
    .ab-toolbar .fable-filters {
      flex-wrap: nowrap;
      width: 100%;
      overflow-x: auto;
      padding: 2px 2px 6px;
      scrollbar-width: none;
    }
    .ab-toolbar .fable-filters::-webkit-scrollbar {
      display: none;
    }
    .ab-toolbar .fable-filter {
      flex: 0 0 auto;
    }
    .ab-action,
    .ab-toolbar.is-center .ab-action {
      margin-left: 0;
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

/** Scrolls the section top into view after a page change, if it's off screen. */
function bringIntoView(element) {
  if (!element || typeof window === "undefined") return;
  const top = element.getBoundingClientRect().top;
  if (top >= 0 && top < window.innerHeight * 0.4) return;
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  element.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
}

function listPath(type, page) {
  if (type === "meetup") return "meetups";
  return `posts?type=${encodeURIComponent(type)}&page=${page}&pageSize=${PAGE_SIZE}`;
}

/**
 * Site component: AlumniBoard (UAT3 T3-14).
 * Tabs for job, community, story and meetup posts. Each tab loads its own
 * list once and keeps it, so going back to a tab is instant. Meetups show
 * MESCO events tagged for alumni first, then meetups posted by members.
 */
export default function AlumniBoard(props) {
  const data = useMemo(() => normalizeAlumniBoardProps(props), [props]);
  const uid = useId().replace(/:/g, "");
  const rootRef = useRef(null);
  const tabRefs = useRef({});
  const cacheRef = useRef(new Map());
  const [, rerender] = useReducer((n) => n + 1, 0);
  const [reloadKey, setReloadKey] = useState(0);
  const [pages, setPages] = useState({});
  const [config, setConfig] = useState(null);

  const tabs = data.alumniBoardTabs.filter((tab) => tab.enabled);
  const defaultTab = data.alumniBoardDefaultTab;
  const [selected, setSelected] = useState(defaultTab);
  // Set once the visitor picks a tab themselves; until then a members-only
  // first tab gives way to one they can read (see the fetch below).
  const pickedRef = useRef(false);
  const pickTab = (type) => {
    pickedRef.current = true;
    setSelected(type);
  };

  // The editor preview follows a change of the default tab.
  useEffect(() => {
    setSelected(defaultTab);
  }, [defaultTab]);

  const active = tabs.some((tab) => tab.type === selected) ? selected : defaultTab;
  const storyShown = tabs.some((tab) => tab.type === "story");
  const page = pages[active] || 1;
  const cacheKey = active === "meetup" ? "meetup" : `${active}:${page}`;

  useEffect(() => {
    if (!active) return undefined;
    if (cacheRef.current.get(cacheKey)?.data) return undefined;
    const controller = new AbortController();
    const pending = { loading: true };
    cacheRef.current.set(cacheKey, pending);
    rerender();
    alumniFetch(listPath(active, page), { signal: controller.signal }).then((res) => {
      if (res.aborted) {
        // Left the tab before it loaded: forget it so the next visit asks again.
        if (cacheRef.current.get(cacheKey) === pending) cacheRef.current.delete(cacheKey);
        return;
      }
      cacheRef.current.set(cacheKey, res.ok ? { data: res.data || {} } : { error: res.error });
      // A visitor's first view shouldn't be a sign-in wall: when the opening
      // tab is members-only, show Stories (always public) instead.
      if (res.ok && res.data?.restricted && !pickedRef.current) {
        if (storyShown && active !== "story") {
          pickedRef.current = true;
          setSelected("story");
          return;
        }
      }
      rerender();
    });
    return () => controller.abort();
  }, [active, page, cacheKey, reloadKey, storyShown]);

  useEffect(() => {
    if (!data.alumniBoardShowPostButton) return undefined;
    const controller = new AbortController();
    alumniFetch("config", { signal: controller.signal }).then((res) => {
      if (res.ok) setConfig(res.data || null);
    });
    return () => controller.abort();
  }, [data.alumniBoardShowPostButton]);

  const changePage = useCallback(
    (next) => {
      setPages((prev) => ({ ...prev, [active]: next }));
      bringIntoView(rootRef.current);
    },
    [active],
  );

  const onTabKeyDown = (event) => {
    const index = tabs.findIndex((tab) => tab.type === active);
    let next = -1;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") next = (index + 1) % tabs.length;
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = tabs.length - 1;
    if (next < 0) return;
    event.preventDefault();
    const type = tabs[next].type;
    pickTab(type);
    tabRefs.current[type]?.focus();
  };

  const { sectionBgClassName, sectionBgStyle, pageContainerBgStyle } = buildManagedStyles(props);
  const titleAlign = getTitleAlign(props, "left", PREFIX);
  const subTitle = safeText(data.alumniBoardSubTitle);
  const mainTitle = safeText(data.alumniBoardMainTitle);
  const intro = safeText(data.alumniBoardIntro);
  const color = (key) => (key ? getColor(key) : undefined);
  const subTitleColor = color(data.alumniBoardSubTitleColorKey);
  const mainTitleColor = color(data.alumniBoardMainTitleColorKey);
  const textColor = color(data.alumniBoardTextColorKey);
  const showSubTitle = data.alumniBoardSubTitleEnabled && subTitle;
  const showTitle = data.alumniBoardTitleEnabled && mainTitle;
  const showHeader = showSubTitle || showTitle || intro;
  const columns = data.alumniBoardColumns;
  const isCenter = titleAlign === "center";

  const entry = cacheRef.current.get(cacheKey);
  const loading = !entry || entry.loading;
  const result = entry?.data || null;
  const restricted = result?.restricted === true;
  const info = ALUMNI_BOARD_TAB_INFO[active] || ALUMNI_BOARD_TAB_INFO.job;
  const signedIn = config?.viewer?.signedIn === true || result?.signedIn === true;

  // "Write a post" when the list says this member may post here; "Sign in to
  // post" for visitors, only for types members are allowed to post.
  let postAction = null;
  if (data.alumniBoardShowPostButton && result && !restricted) {
    const memberTypes = config?.settings?.memberPostTypes;
    const membersMayPost = Array.isArray(memberTypes) ? memberTypes.includes(active) : false;
    const canPost =
      active === "meetup" ? config?.viewer?.member === true && membersMayPost : result.canPost === true;
    if (canPost) {
      postAction = (
        <Link
          href={`${ACCOUNT_PATH}?compose=${encodeURIComponent(active)}`}
          className="fable-button"
          prefetch={false}
        >
          {safeText(data.alumniBoardWriteLabel)}
        </Link>
      );
    } else if (config && !signedIn && membersMayPost) {
      postAction = (
        <Link href={ACCOUNT_PATH} className="fable-button al-button-ghost" prefetch={false}>
          {safeText(data.alumniBoardSignInLabel)}
        </Link>
      );
    }
  }

  const gridStyle = { "--al-cols": columns };
  // Each kind in the layout the site already uses for it: jobs and community
  // as rows, stories as blog-style cards, meetups as event cards.
  const renderPosts = (posts) => <PostList posts={posts} columns={columns} />;

  let panelBody;
  if (loading) {
    panelBody = <SkeletonGrid count={columns * 2} cols={columns} />;
  } else if (entry?.error) {
    panelBody = (
      <Notice
        tone="bad"
        title="This list didn't load"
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
        {entry.error}
      </Notice>
    );
  } else if (restricted) {
    panelBody = <MembersOnlyNotice signedIn={signedIn} what={info.what} />;
  } else if (active === "meetup") {
    const events = Array.isArray(result?.events) ? result.events : [];
    const posts = Array.isArray(result?.posts) ? result.posts : [];
    panelBody =
      events.length || posts.length ? (
        <>
          {events.length ? (
            <section className="ab-group" aria-labelledby={`${uid}-from-mesco`}>
              <h3 id={`${uid}-from-mesco`} className="ab-group-title">
                From MESCO
              </h3>
              <ul className="al-grid ab-list" style={gridStyle}>
                {events.map((event) => (
                  <li key={event.slug}>
                    <EventCard event={event} />
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {posts.length ? (
            <section className="ab-group" aria-labelledby={`${uid}-by-alumni`}>
              <h3 id={`${uid}-by-alumni`} className="ab-group-title">
                Organised by alumni
              </h3>
              {renderPosts(posts)}
            </section>
          ) : null}
        </>
      ) : (
        <p className="al-empty">{info.empty}</p>
      );
  } else {
    const items = Array.isArray(result?.items) ? result.items : [];
    panelBody = items.length ? (
      <>
        {renderPosts(items)}
        <Pager
          page={Number(result?.page) || page}
          totalPages={Number(result?.totalPages) || 1}
          onChange={changePage}
        />
      </>
    ) : (
      <p className="al-empty">{info.empty}</p>
    );
  }

  const showTabs = tabs.length > 1;
  const activeLabel = safeText(tabs.find((tab) => tab.type === active)?.label) || info.label;

  return (
    <FullWidthBackground className={sectionBgClassName} $managedStyle={sectionBgStyle}>
      <PageContainer $managedStyle={pageContainerBgStyle}>
        <div className="fable-section fable-scheme">
          <AlumniStyles>
            <Root ref={rootRef} style={textColor ? { "--ab-text": textColor } : undefined}>
              {showHeader ? (
                <div
                  className={`ab-header${isCenter ? " is-center" : ""}`}
                  style={getHeaderAlignStyles(titleAlign)}
                >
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
                    <p className="ab-intro" style={getSubtitleAlignStyles(titleAlign)}>
                      {intro}
                    </p>
                  ) : null}
                </div>
              ) : null}

              {showTabs || postAction ? (
                <div className={`ab-toolbar${isCenter ? " is-center" : ""}`}>
                  {showTabs ? (
                    <div
                      className="fable-filters"
                      role="tablist"
                      aria-label={showTitle ? `${mainTitle.replace(/\*/g, "")} sections` : "Alumni board sections"}
                      onKeyDown={onTabKeyDown}
                    >
                      {tabs.map((tab) => {
                        const isActive = tab.type === active;
                        return (
                          <button
                            key={tab.type}
                            ref={(node) => {
                              tabRefs.current[tab.type] = node;
                            }}
                            id={`${uid}-tab-${tab.type}`}
                            type="button"
                            role="tab"
                            aria-selected={isActive}
                            aria-controls={isActive ? `${uid}-panel` : undefined}
                            tabIndex={isActive ? 0 : -1}
                            className={`fable-filter ab-tab${isActive ? " is-active" : ""}`}
                            onClick={() => pickTab(tab.type)}
                          >
                            {safeText(tab.label) || ALUMNI_BOARD_TAB_INFO[tab.type].label}
                          </button>
                        );
                      })}
                    </div>
                  ) : null}
                  {postAction ? <div className="ab-action">{postAction}</div> : null}
                </div>
              ) : null}

              <div
                id={`${uid}-panel`}
                className="ab-panel"
                role={showTabs ? "tabpanel" : "region"}
                aria-labelledby={showTabs ? `${uid}-tab-${active}` : undefined}
                aria-label={showTabs ? undefined : activeLabel}
                aria-busy={loading ? "true" : undefined}
                tabIndex={showTabs ? 0 : undefined}
              >
                {panelBody}
              </div>
            </Root>
          </AlumniStyles>
        </div>
      </PageContainer>
    </FullWidthBackground>
  );
}

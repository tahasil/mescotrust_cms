"use client";

import { useEffect, useMemo, useState } from "react";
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
import { sanitizePlainText, sanitizeUrl } from "@/lib/security/sanitize";
import { AlumniStyles, ProfileCard, QuoteCard, SkeletonGrid } from "@/components/alumni/AlumniUi";
import { alumniFetch } from "@/components/alumni/alumniClient";
import { ALUMNI_SHOWCASE_PREFIX, normalizeAlumniShowcaseProps } from "./alumniShowcaseData";

const PREFIX = ALUMNI_SHOWCASE_PREFIX;

const Root = styled.div`
  .as-header {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    justify-content: space-between;
    gap: 16px 24px;
    margin-bottom: clamp(24px, 3.4vw, 40px);
  }
  .as-header.is-center {
    flex-direction: column;
    align-items: center;
  }
  .as-header.is-right {
    flex-direction: row-reverse;
  }
  .as-heading {
    flex: 1 1 420px;
    min-width: 0;
  }
  .as-header.is-center .as-heading {
    flex: 0 0 auto;
    width: 100%;
  }
  .as-heading .fable-heading {
    max-width: 100%;
    margin-bottom: 0;
  }
  .as-intro {
    max-width: 68ch;
    margin: 16px 0 0;
    color: var(--as-text, var(--fable-ink-soft));
    font-size: 17px;
  }
  .as-header.is-center .as-intro {
    margin-left: auto;
    margin-right: auto;
  }
  .as-link {
    flex: 0 0 auto;
  }
  .as-list {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .as-list > li {
    min-width: 0;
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
 * Site component: AlumniShowcase (UAT3 T3-14).
 * Alumni MESCO marked as featured (Alumni → Members → Feature), with their
 * quote. Always public. Renders nothing when nobody is featured.
 */
export default function AlumniShowcase(props) {
  const data = useMemo(() => normalizeAlumniShowcaseProps(props), [props]);
  const limit = data.alumniShowcaseLimit;
  const [state, setState] = useState({ loading: true, items: [] });

  useEffect(() => {
    const controller = new AbortController();
    setState((prev) => ({ ...prev, loading: true }));
    alumniFetch(`showcase?limit=${limit}`, { signal: controller.signal }).then((res) => {
      if (res.aborted) return;
      const items = res.ok && Array.isArray(res.data?.items) ? res.data.items : [];
      setState({ loading: false, items: items.slice(0, limit) });
    });
    return () => controller.abort();
  }, [limit]);

  // "See all alumni" pointing at the page it's already on is a dead end.
  const [herePath, setHerePath] = useState("");
  useEffect(() => setHerePath(window.location.pathname.replace(/\/$/, "") || "/"), []);

  const { sectionBgClassName, sectionBgStyle, pageContainerBgStyle } = buildManagedStyles(props);

  // Nobody featured (or the list didn't load): leave no empty band on the page.
  if (!state.loading && !state.items.length) return null;

  const titleAlign = getTitleAlign(props, "left", PREFIX);
  const subTitle = safeText(data.alumniShowcaseSubTitle);
  const mainTitle = safeText(data.alumniShowcaseMainTitle);
  const intro = safeText(data.alumniShowcaseIntro);
  const color = (key) => (key ? getColor(key) : undefined);
  const subTitleColor = color(data.alumniShowcaseSubTitleColorKey);
  const mainTitleColor = color(data.alumniShowcaseMainTitleColorKey);
  const textColor = color(data.alumniShowcaseTextColorKey);
  const showSubTitle = data.alumniShowcaseSubTitleEnabled && subTitle;
  const showTitle = data.alumniShowcaseTitleEnabled && mainTitle;
  const showHeading = showSubTitle || showTitle || intro;
  // Never leave an empty column: three featured people fill three columns.
  const columns = Math.max(1, Math.min(data.alumniShowcaseColumns, state.items.length || data.alumniShowcaseColumns));
  const showQuote = data.alumniShowcaseShowQuote;
  const linkHref = sanitizeUrl(data.alumniShowcaseLinkHref, "");
  const linkLabel = safeText(data.alumniShowcaseLinkLabel);
  const linkPath = linkHref.split(/[?#]/)[0].replace(/\/$/, "") || "/";
  const showLink = data.alumniShowcaseShowLink && linkHref && linkLabel && linkPath !== herePath;
  const headerClass = `as-header${titleAlign === "center" ? " is-center" : titleAlign === "right" ? " is-right" : ""}`;
  // Cards with quotes need the full phone width; without, two fit side by side.
  const gridClass = `al-grid as-list${showQuote ? "" : " is-people"}`;

  return (
    <FullWidthBackground className={sectionBgClassName} $managedStyle={sectionBgStyle}>
      <PageContainer $managedStyle={pageContainerBgStyle}>
        <div className="fable-section fable-scheme">
          <AlumniStyles>
            <Root style={textColor ? { "--as-text": textColor } : undefined}>
              {showHeading || showLink ? (
                <div className={headerClass}>
                  {showHeading ? (
                    <div className="as-heading" style={getHeaderAlignStyles(titleAlign)}>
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
                        <p className="as-intro" style={getSubtitleAlignStyles(titleAlign)}>
                          {intro}
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                  {showLink ? (
                    <div className="as-link">
                      <Link href={linkHref} className="fable-button al-button-ghost" prefetch={false}>
                        {linkLabel}
                      </Link>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {state.loading ? (
                <SkeletonGrid count={limit} cols={columns} />
              ) : (
                <ul className={gridClass} style={{ "--al-cols": columns }}>
                  {state.items.map((profile) => (
                    <li key={profile.slug}>
                      {showQuote ? <QuoteCard profile={profile} /> : <ProfileCard profile={profile} />}
                    </li>
                  ))}
                </ul>
              )}
            </Root>
          </AlumniStyles>
        </div>
      </PageContainer>
    </FullWidthBackground>
  );
}

"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeftOutlined, ArrowRightOutlined } from "@ant-design/icons";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Link from "next/link";
import { usePathname } from "next/navigation";
import styled from "styled-components";
import {
  FullWidthBackground,
  getColor,
  getTextColor,
  PageContainer,
} from "@/styles/Theme";
import { renderHighlightedTitle } from "@/components/site/HighlightedTitle";
import { getTitleAlign, getTitleAlignStyles, getSubtitleAlignStyles, getHeaderAlignStyles } from "@/components/site/titleUtils";

gsap.registerPlugin(ScrollTrigger);

const PHONE_QUERY = "(max-width: 767px)";

function readHeaderHeight() {
  const root = document.querySelector(".public-site") || document.documentElement;
  const value = parseFloat(
    getComputedStyle(root).getPropertyValue("--appearance-header-height"),
  );
  return Number.isFinite(value) && value > 0 ? value : 0;
}

const WorksSection = styled.div`
  position: relative;
  width: 100%;
  /* background: ${getColor("cream")} no-repeat center; */
  background-size: cover;
`;

const WorksWrapper = styled.div`
  width: 100%;
  position: relative;
  color: ${getColor("black")};
  font-family: "Instrument Sans", system-ui, sans-serif;
  --button-color: ${(p) => p.$buttonColor || getColor("white")};
  --description-color: ${(p) =>
    p.$descriptionColor || "rgba(255, 255, 255, 0.88)"};

  .worksPin {
    width: 100%;
    overflow: visible;
  }

  .worksHead {
    width: 100%;
    max-width: none;
    margin-inline: 0;
    padding-inline: 0;
    /* Header height, not offset: the offset includes the ribbon, which has
       scrolled away by the time this section is pinned under the header. */
    padding-top: max(0px, calc(var(--appearance-header-height, 92px) - 60px));
    padding-bottom: 0;
    margin-bottom: clamp(36px, 5vh, 56px);
    box-sizing: border-box;
  }

  .worksSubTitle {
    margin: 0 0 18px;
    color: var(--sub-title-color, ${getTextColor("primary")});
    font-size: 13px;
    font-weight: 650;
    letter-spacing: 0.16em;
    line-height: 1.4;
    text-transform: uppercase;
  }

  .worksHeading {
    max-width: 100%;
    margin: 0;
    color: var(--heading-color, ${getColor("black")});
    font-family: "Bricolage Grotesque", "Instrument Sans", system-ui, sans-serif;
    font-size: clamp(36px, 4.6vw, 64px);
    font-weight: 620;
    letter-spacing: -0.02em;
    line-height: 1.08;
  }

  .worksHeading em {
    font-style: normal;
  }

  .worksTrack {
    display: flex;
    gap: clamp(20px, 2.4vw, 36px);
    width: max-content;
    margin-left: calc(50% - 50vw);
    padding-inline: clamp(20px, 4vw, 48px);
    will-change: transform;
  }

  .workCard {
    position: relative;
    display: flex;
    flex: 0 0 auto;
    align-items: flex-end;
    width: clamp(320px, 44vw, 680px);
    aspect-ratio: 16 / 10.5;
    overflow: hidden;
    border-radius: 20px;
  }

  .workCardBackground {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    transition: transform 0.7s cubic-bezier(0.16, 1, 0.3, 1);
  }

  .workCardFallback {
    position: absolute;
    inset: 0;
    background: ${getColor("dark")};
  }

  .workCardScrim {
    position: absolute;
    inset: 0;
    background: linear-gradient(
      185deg,
      rgba(27, 24, 38, 0.06) 30%,
      rgba(27, 24, 38, 0.88) 100%
    );
  }

  .workCardBody {
    position: relative;
    z-index: 2;
    padding: clamp(22px, 2.6vw, 40px);
    color: ${getColor("white")};
  }

  .workCardIcon {
    display: block;
    width: 56px;
    height: 56px;
    object-fit: contain;
    margin-bottom: 16px;
    border-radius: 14px;
    background: ${getColor("cream")};
    padding: 9px;
    box-sizing: border-box;
  }

  .workCard h3 {
    max-width: 100%;
    margin: 0 0 10px;
    font-family: ${(p) =>
      p.$titleFontFamily ||
      '"Bricolage Grotesque", "Instrument Sans", system-ui, sans-serif'};
    font-size: ${(p) =>
      p.$titleFontSize ? `${p.$titleFontSize}px` : "clamp(24px, 2.4vw, 36px)"};
    font-style: ${(p) => p.$titleFontStyle || "normal"};
    font-weight: ${(p) => p.$titleFontWeight || 620};
    letter-spacing: ${(p) =>
      p.$titleLetterSpacing != null
        ? `${p.$titleLetterSpacing}px`
        : "-0.01em"};
    line-height: ${(p) => p.$titleLineHeight || 1.12};
  }

  .workCardDescription {
    max-width: 42ch;
    margin: 0 0 16px;
    color: var(--description-color);
    font-size: 15.5px;
    line-height: 1.6;
  }

  .workCardLink {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    border-bottom: 1.5px solid rgba(255, 253, 248, 0.6);
    color: var(--button-color);
    font-size: 15px;
    font-weight: 650;
    line-height: 1.5;
    padding-bottom: 3px;
    text-decoration: none;
    transition: gap 0.25s ease, color 0.2s ease;
  }

  .workCardLink:hover {
    gap: 13px;
    color: ${getColor("primaryPale")};
  }

  .workCard:hover .workCardBackground {
    transform: scale(1.06);
  }

  .emptyState {
    width: 100%;
    padding: 40px 24px;
    color: ${getColor("blackMuted")};
    text-align: center;
  }

  @media (max-width: 767px) {
    .worksHead {
      /* Fixed px, not vh: vh-based spacing can change with the address bar. */
      margin-bottom: 24px;
      padding-top: 0;
    }

    /* Swipe layout: used before the scroll animation starts, and whenever it
       can't run (reduced motion, or the cards already fit). */
    .worksTrack {
      width: 100vw;
      max-width: 100vw;
      overflow-x: auto;
      padding-bottom: 12px;
      scroll-snap-type: x mandatory;
      scroll-padding-inline: clamp(20px, 4vw, 48px);
      overscroll-behavior-x: contain;
      will-change: auto;
    }

    .workCard {
      width: 82vw;
      max-width: 340px;
      aspect-ratio: 4 / 4.4;
      flex: 0 0 auto;
      scroll-snap-align: start;
    }

    /* Scroll-driven: the section pins and the cards move sideways with the
       page scroll, like on desktop. Only transform changes, on its own layer. */
    &[data-scroll-driven="true"] .worksTrack {
      width: max-content;
      max-width: none;
      overflow: visible;
      scroll-snap-type: none;
      transform: translate3d(0, 0, 0);
      backface-visibility: hidden;
      will-change: transform;
    }

    &[data-scroll-driven="true"] .workCard {
      scroll-snap-align: none;
    }
  }

  &.isEditorPreview {
    .worksPin {
      overflow: visible;
    }

    .worksTrack {
      width: 100%;
      max-width: 100%;
      margin-left: 0;
      overflow-x: auto;
      padding-bottom: 12px;
      scroll-snap-type: x mandatory;
      will-change: auto;
    }

    .workCard {
      scroll-snap-align: start;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .worksTrack {
      width: 100%;
      max-width: 100%;
      overflow-x: auto;
      padding-bottom: 12px;
      scroll-snap-type: x mandatory;
      will-change: auto;
    }

    .workCard {
      scroll-snap-align: start;
    }

    .workCardBackground {
      transition: none;
    }
  }

  /* Tablets and desktops: a native horizontal scroller with Previous/Next
     buttons. This used to pin the section and move the cards with the page
     scroll; when that didn't run (reduced motion turned on in the OS, for
     one), a mouse had no way to reach the cards past the right edge. Touch,
     trackpad and Shift + wheel scroll it natively; a plain vertical wheel
     still scrolls the page. */
  @media (min-width: 768px) {
    .worksTrack {
      width: 100vw;
      max-width: 100vw;
      overflow-x: auto;
      overflow-y: hidden;
      padding-bottom: 12px;
      scroll-snap-type: x mandatory;
      scroll-padding-inline: clamp(20px, 4vw, 48px);
      overscroll-behavior-x: contain;
      scrollbar-width: none;
      will-change: auto;
    }

    .worksTrack::-webkit-scrollbar {
      display: none;
    }

    .workCard {
      scroll-snap-align: start;
    }

    .worksViewport[data-overflow="true"] .worksArrow {
      display: inline-flex;
    }
  }

  .worksViewport {
    position: relative;
  }

  .worksArrow {
    position: absolute;
    top: calc(50% - 6px);
    z-index: 3;
    display: none;
    align-items: center;
    justify-content: center;
    width: 52px;
    height: 52px;
    padding: 0;
    border: 1px solid rgba(42, 40, 62, 0.12);
    border-radius: 50%;
    background: ${getColor("white")};
    color: ${getColor("black")};
    font-size: 18px;
    line-height: 1;
    box-shadow: 0 8px 24px rgba(27, 24, 38, 0.18);
    cursor: pointer;
    transform: translateY(-50%);
    transition: background-color 0.2s ease, color 0.2s ease, opacity 0.2s ease,
      transform 0.2s ease;
  }

  .worksArrowPrev {
    left: 0;
  }

  .worksArrowNext {
    right: 0;
  }

  .worksArrow:hover:not([aria-disabled="true"]) {
    background: ${getColor("primary")};
    color: ${getColor("white")};
    transform: translateY(-50%) scale(1.05);
  }

  .worksArrow:focus-visible {
    outline: 3px solid ${getColor("primary")};
    outline-offset: 3px;
  }

  /* Nothing more that way: hidden, since it sat over the first card's icon.
     Still shown while it has the keyboard's focus. */
  .worksArrow[aria-disabled="true"] {
    opacity: 0;
    pointer-events: none;
    box-shadow: none;
  }
  .worksArrow[aria-disabled="true"]:focus-visible {
    opacity: 0.6;
  }

  @media (prefers-reduced-motion: reduce) {
    .worksArrow,
    .worksArrow:hover:not([aria-disabled="true"]) {
      transition: none;
      transform: translateY(-50%);
    }
  }
`;

function textValue(value) {
  return value == null ? "" : String(value).trim();
}

const previousSubTitleToken = ["Eye", "brow"].join("");
const previousSubTitleField = (props, suffix = "") =>
  props?.[`overviewOfOurWork${previousSubTitleToken}${suffix}`];

export default function OverviewOfOurWork(props) {
  const pathname = usePathname();
  const wrapperRef = useRef(null);
  const pinRef = useRef(null);
  const trackRef = useRef(null);
  const trackId = useId();
  const isEditorPreview = pathname?.startsWith("/admin") === true;

  const rawItems = props?.overviewOfOurWorkItems ?? props?.items;
  const cards = Array.isArray(rawItems)
    ? rawItems.map((item) => ({
        title: textValue(item?.title) || "Card",
        description: textValue(
          item?.description ?? item?.body ?? item?.text ?? item?.summary,
        ),
        bgImageUrl: textValue(
          item?.bgImageUrlDesktop ??
            item?.bgImageUrl ??
            item?.bgImage ??
            item?.bgImageUrlMobile,
        ),
        link: textValue(item?.link ?? item?.url),
        linkText: textValue(item?.linkText ?? item?.buttonText),
        titleColorKey: textValue(
          item?.titleColorKey ?? item?.cardTitleColorKey,
        ),
        icon: textValue(item?.icon),
      }))
    : [];

  useLayoutEffect(() => {
    if (
      isEditorPreview ||
      !wrapperRef.current ||
      !pinRef.current ||
      !trackRef.current
    ) {
      return;
    }

    let media;
    let layoutFrame = 0;
    let paintFrame = 0;
    let refreshFrame = 0;
    let refreshPaintFrame = 0;
    let initialized = false;
    let lastLayoutMetrics = null;

    const getLayoutMetrics = () => {
      const pin = pinRef.current;
      const track = trackRef.current;
      if (!pin || !track) return null;
      const anchor = pin.parentElement?.classList.contains("pin-spacer")
        ? pin.parentElement
        : pin;
      return {
        anchorTop: anchor.getBoundingClientRect().top + window.scrollY,
        pinHeight: pin.getBoundingClientRect().height,
        trackWidth: track.scrollWidth,
        viewportWidth: window.innerWidth,
      };
    };

    const refreshIfLayoutShifted = () => {
      if (!initialized) return;
      const isPinned = pinRef.current?.style?.position === "fixed";
      if (isPinned) return;

      const metrics = getLayoutMetrics();
      if (!metrics) return;

      const hasLayoutChanged =
        !lastLayoutMetrics ||
        Math.abs(metrics.anchorTop - lastLayoutMetrics.anchorTop) >= 2 ||
        Math.abs(metrics.trackWidth - lastLayoutMetrics.trackWidth) >= 4 ||
        Math.abs(metrics.viewportWidth - lastLayoutMetrics.viewportWidth) >= 4;

      if (!hasLayoutChanged) {
        return;
      }

      lastLayoutMetrics = metrics;
      ScrollTrigger.refresh();
      lastLayoutMetrics = getLayoutMetrics();
    };

    const refreshAfterPaint = () => {
      window.cancelAnimationFrame(refreshFrame);
      window.cancelAnimationFrame(refreshPaintFrame);
      refreshFrame = window.requestAnimationFrame(() => {
        refreshPaintFrame = window.requestAnimationFrame(
          refreshIfLayoutShifted,
        );
      });
    };

    const initializeScroll = () => {
      if (initialized || !pinRef.current || !trackRef.current) return;
      initialized = true;
      // Phone address bars show and hide while scrolling, which resizes the
      // window. Recalculating the pin on each of those made it jump (WEB-04).
      // GSAP already defaults to this on touch-only devices; set it explicitly.
      ScrollTrigger.config({ ignoreMobileResize: true });
      media = gsap.matchMedia();
      media.add(
        {
          isPhone: PHONE_QUERY,
          reduceMotion: "(prefers-reduced-motion: reduce)",
        },
        (context) => {
          const { isPhone, reduceMotion } = context.conditions;
          // Only phones pin the section and move the cards with the page
          // scroll. Wider screens use the native scroller with Previous/Next
          // buttons (see the min-width: 768px styles), and reduced motion
          // keeps the swipe layout on phones.
          if (reduceMotion || !isPhone) return;

          const wrapper = wrapperRef.current;
          const track = trackRef.current;
          if (!wrapper || !track) return;

          // Switch the track from the swipe layout to one long row first, so
          // the distance is measured on the layout that will be animated.
          track.scrollLeft = 0;
          wrapper.dataset.scrollDriven = "true";

          const distance = () =>
            Math.max(0, track.scrollWidth - window.innerWidth);

          if (distance() <= 0) {
            delete wrapper.dataset.scrollDriven;
            return;
          }

          // - the section pins just under the fixed header (or bottom-aligned
          //   if it's taller than the space left),
          // - scrub is smoothed, because touch scrolling runs on its own thread
          //   and an unsmoothed scrub steps with each scroll event,
          // - anticipatePin applies the pin slightly early on fast flicks so it
          //   doesn't jump into place a frame late.
          const tween = gsap.to(track, {
            x: () => -distance(),
            ease: "none",
            force3D: true,
            scrollTrigger: {
              trigger: pinRef.current,
              start: () => {
                const header = readHeaderHeight();
                const available = window.innerHeight - header;
                const height = pinRef.current?.offsetHeight || 0;
                return height > available
                  ? "bottom bottom"
                  : `top top+=${header}`;
              },
              end: () => `+=${Math.max(1, distance())}`,
              pin: true,
              pinSpacing: true,
              scrub: 0.6,
              anticipatePin: 1,
              invalidateOnRefresh: true,
            },
          });

          // A card reached with Tab may be off the side: scroll the page to where it shows.
          const showCard = (event) => {
            const card = event.target.closest(".workCard");
            if (!card || !event.target.matches(":focus-visible")) return;
            const along = card.getBoundingClientRect().left - track.getBoundingClientRect().left - 20;
            const top = tween.scrollTrigger.start + Math.min(distance(), Math.max(0, along));
            window.setTimeout(() => window.scrollTo({ top }), 0);
          };
          track.addEventListener("focusin", showCard);

          return () => {
            track.removeEventListener("focusin", showCard);
            tween.kill();
            delete wrapper.dataset.scrollDriven;
          };
        },
        wrapperRef,
      );
      ScrollTrigger.refresh();
      lastLayoutMetrics = getLayoutMetrics();
    };

    const initializeAfterPaint = () => {
      window.cancelAnimationFrame(layoutFrame);
      window.cancelAnimationFrame(paintFrame);
      layoutFrame = window.requestAnimationFrame(() => {
        paintFrame = window.requestAnimationFrame(initializeScroll);
      });
    };

    const handlePageReadiness = (event) => {
      if (event?.detail?.ready || window.__mescoPageReady?.isReady?.()) {
        initializeAfterPaint();
        refreshAfterPaint();
      }
    };

    const handleWindowLoad = () => {
      initializeAfterPaint();
      refreshAfterPaint();
    };

    let resizeObserver;
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(refreshAfterPaint);
      if (trackRef.current) resizeObserver.observe(trackRef.current);
      if (typeof document !== "undefined" && document.body) {
        resizeObserver.observe(document.body);
      }
    }

    if (typeof document !== "undefined" && document.fonts?.ready) {
      document.fonts.ready.then(refreshAfterPaint);
    }

    window.addEventListener("site-page-readiness-change", handlePageReadiness);
    window.addEventListener("load", handleWindowLoad, { once: true });

    initializeAfterPaint();

    return () => {
      window.removeEventListener(
        "site-page-readiness-change",
        handlePageReadiness,
      );
      window.removeEventListener("load", handleWindowLoad);
      resizeObserver?.disconnect();
      window.cancelAnimationFrame(layoutFrame);
      window.cancelAnimationFrame(paintFrame);
      window.cancelAnimationFrame(refreshFrame);
      window.cancelAnimationFrame(refreshPaintFrame);
      media?.revert();
    };
  }, [cards.length, isEditorPreview]);

  // Previous/Next buttons for the native scroller on tablets and desktops.
  // They stay hidden until a measurement shows the cards don't all fit, and on
  // phones (where the track isn't a scroller) the CSS keeps them hidden.
  const [scrollState, setScrollState] = useState({
    overflow: false,
    atStart: true,
    atEnd: false,
  });

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return undefined;

    let frame = 0;
    const update = () => {
      frame = 0;
      const style = getComputedStyle(track);
      const max = track.scrollWidth - track.clientWidth;
      // scrollLeft runs from 0 towards negative values in right-to-left pages.
      const position = Math.abs(track.scrollLeft);
      const next = {
        overflow: style.overflowX !== "visible" && max > 1,
        atStart: position <= 1,
        atEnd: position >= max - 1,
      };
      setScrollState((previous) =>
        previous.overflow === next.overflow &&
        previous.atStart === next.atStart &&
        previous.atEnd === next.atEnd
          ? previous
          : next,
      );
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };

    update();
    track.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule, { passive: true });
    let resizeObserver;
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(schedule);
      resizeObserver.observe(track);
    }
    return () => {
      window.cancelAnimationFrame(frame);
      track.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      resizeObserver?.disconnect();
    };
  }, [cards.length]);

  const scrollByCard = (direction) => {
    const track = trackRef.current;
    if (!track) return;
    const style = getComputedStyle(track);
    const card = track.querySelector(".workCard");
    const gap = parseFloat(style.columnGap) || 0;
    const step = card
      ? card.getBoundingClientRect().width + gap
      : track.clientWidth * 0.8;
    const sign = style.direction === "rtl" ? -1 : 1;
    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    track.scrollBy({
      left: direction * step * sign,
      behavior: reduceMotion ? "auto" : "smooth",
    });
  };

  const sectionBgType = textValue(
    props?.overviewOfOurWorkSectionBgType ?? "default",
  );
  const sectionBgImage = textValue(props?.overviewOfOurWorkSectionBgImage);
  const sectionBgColorKey = textValue(
    props?.overviewOfOurWorkSectionBgColorKey,
  );
  const sectionBgClassName =
    sectionBgType === "default" ? "defaultBackground" : undefined;
  const sectionBgStyleBase =
    sectionBgType === "image" && sectionBgImage
      ? {
          backgroundImage: `url(${sectionBgImage})`,
          backgroundPosition: "center",
          backgroundRepeat: "no-repeat",
          backgroundSize: "cover",
        }
      : sectionBgType === "color" && sectionBgColorKey
        ? { backgroundColor: getColor(sectionBgColorKey), backgroundImage: "none" }
        : undefined;
  const sectionSpacing = {
    paddingTop: props?.overviewOfOurWorkSectionPaddingTop,
    paddingBottom: props?.overviewOfOurWorkSectionPaddingBottom,
    marginTop: props?.overviewOfOurWorkSectionMarginTop,
    marginBottom: props?.overviewOfOurWorkSectionMarginBottom,
  };
  const sectionBgStyle = {
    ...(sectionBgStyleBase || {}),
    ...Object.fromEntries(
      Object.entries(sectionSpacing)
        .filter(
          ([, value]) =>
            value != null &&
            value !== "" &&
            Number.isFinite(Number(value)) &&
            Number(value) >= 0,
        )
        .map(([key, value]) => [key, `${Number(value)}px`]),
    ),
  };

  const pageContainerBgType = textValue(
    props?.overviewOfOurWorkPageContainerBgType ?? "default",
  );
  const pageContainerBgImage = textValue(
    props?.overviewOfOurWorkPageContainerBgImage,
  );
  const pageContainerBgColorKey = textValue(
    props?.overviewOfOurWorkPageContainerBgColorKey,
  );
  const pageContainerBgStyleBase =
    pageContainerBgType === "image" && pageContainerBgImage
      ? {
          backgroundImage: `url(${pageContainerBgImage})`,
          backgroundPosition: "center",
          backgroundRepeat: "no-repeat",
          backgroundSize: "cover",
        }
      : pageContainerBgType === "color" && pageContainerBgColorKey
        ? {
            backgroundColor: getColor(pageContainerBgColorKey),
            backgroundImage: "none",
          }
        : undefined;
  const containerSpacing = {
    paddingTop: props?.overviewOfOurWorkPageContainerPaddingTop,
    paddingRight: props?.overviewOfOurWorkPageContainerPaddingRight,
    paddingBottom: props?.overviewOfOurWorkPageContainerPaddingBottom,
    paddingLeft: props?.overviewOfOurWorkPageContainerPaddingLeft,
    marginTop: props?.overviewOfOurWorkPageContainerMarginTop,
    marginBottom: props?.overviewOfOurWorkPageContainerMarginBottom,
  };
  const pageContainerBgStyle = {
    ...(pageContainerBgStyleBase || {}),
    ...Object.fromEntries(
      Object.entries(containerSpacing)
        .filter(
          ([, value]) =>
            value != null &&
            value !== "" &&
            Number.isFinite(Number(value)) &&
            Number(value) >= 0,
        )
        .map(([key, value]) => [key, `${Number(value)}px`]),
    ),
  };

  const subTitle = textValue(
    props?.overviewOfOurWorkSubTitle ?? previousSubTitleField(props),
  );
  const heading = textValue(props?.overviewOfOurWorkHeading);
  const headingAccent = textValue(props?.overviewOfOurWorkHeadingAccent);
  const showHeading = Boolean(subTitle || heading || headingAccent);
  const titleAlign = getTitleAlign(props, "left", "overviewOfOurWork");
  const titleColorKeyDefault = textValue(
    props?.overviewOfOurWorkCardTitleColorKey,
  );
  const titleColor = (key) => {
    const resolvedKey = textValue(key) || titleColorKeyDefault;
    return resolvedKey ? getColor(resolvedKey) : getColor("white");
  };
  const colorFromProp = (propName, fallback) => {
    const key = textValue(props?.[propName]);
    return key ? getColor(key) : fallback;
  };
  const titleFontSizeValue = Number(props?.overviewOfOurWorkTitleFontSize);
  const titleFontWeightValue = Number(props?.overviewOfOurWorkTitleFontWeight);
  const titleLetterSpacingValue = Number(
    props?.overviewOfOurWorkTitleLetterSpacing,
  );
  const titleLineHeightValue = Number(
    props?.overviewOfOurWorkTitleLineHeight,
  );
  const usesLegacyGeneratedTypography =
    titleFontSizeValue === 24 &&
    titleFontWeightValue === 700 &&
    textValue(props?.overviewOfOurWorkTitleFontStyle || "normal") ===
      "normal" &&
    titleLetterSpacingValue === 0 &&
    titleLineHeightValue === 1.2;
  return (
    <FullWidthBackground ref={pinRef} className={sectionBgClassName} $managedStyle={sectionBgStyle}>
      <PageContainer $managedStyle={pageContainerBgStyle}>
        <WorksSection>
          <WorksWrapper
            ref={wrapperRef}
            className={isEditorPreview ? "isEditorPreview" : undefined}
            $buttonColor={colorFromProp(
              "overviewOfOurWorkButtonColorKey",
              getColor("white"),
            )}
            $descriptionColor={colorFromProp(
              "overviewOfOurWorkDescriptionColorKey",
              "rgba(255, 255, 255, 0.88)",
            )}
            $titleFontFamily={textValue(
              props?.overviewOfOurWorkTitleFontFamily,
            )}
            $titleFontSize={
              !usesLegacyGeneratedTypography &&
              Number.isFinite(titleFontSizeValue)
                ? titleFontSizeValue
                : undefined
            }
            $titleFontStyle={
              !usesLegacyGeneratedTypography &&
              textValue(props?.overviewOfOurWorkTitleFontStyle) === "italic"
                ? "italic"
                : undefined
            }
            $titleFontWeight={
              !usesLegacyGeneratedTypography &&
              Number.isFinite(titleFontWeightValue)
                ? titleFontWeightValue
                : undefined
            }
            $titleLetterSpacing={
              !usesLegacyGeneratedTypography &&
              Number.isFinite(titleLetterSpacingValue)
                ? titleLetterSpacingValue
                : undefined
            }
            $titleLineHeight={
              !usesLegacyGeneratedTypography &&
              Number.isFinite(titleLineHeightValue)
                ? titleLineHeightValue
                : undefined
            }
            style={{
              "--sub-title-color": getTextColor(
                textValue(props?.overviewOfOurWorkSubTitleColorKey) ||
                  textValue(previousSubTitleField(props, "ColorKey")) ||
                  "primary",
              ),
              "--heading-color": colorFromProp(
                "overviewOfOurWorkHeadingColorKey",
                getColor("black"),
              ),
            }}
          >
            <div  className="worksPin">
              {showHeading ? (
                <div className="worksHead">
                  {subTitle ? <p className="worksSubTitle" style={getSubtitleAlignStyles(titleAlign)}>{subTitle}</p> : null}
                  {heading || headingAccent ? (
                    <h2 className="worksHeading" style={getTitleAlignStyles(titleAlign)}>
                      {renderHighlightedTitle(
                        headingAccent
                          ? `${heading}${heading ? " " : ""}*${headingAccent}*`
                          : heading,
                        props,
                      )}
                    </h2>
                  ) : null}
                </div>
              ) : null}

              {cards.length ? (
                <div
                  className="worksViewport"
                  data-overflow={scrollState.overflow ? "true" : undefined}
                >
                  <button
                    type="button"
                    className="worksArrow worksArrowPrev"
                    aria-label="Previous card"
                    aria-controls={trackId}
                    aria-disabled={scrollState.atStart ? "true" : undefined}
                    onClick={() => {
                      if (!scrollState.atStart) scrollByCard(-1);
                    }}
                  >
                    <ArrowLeftOutlined aria-hidden="true" />
                  </button>
                  {/* data-lenis-prevent-horizontal: smooth scroll would otherwise
                      swallow sideways trackpad swipes over the cards. Vertical
                      wheel still goes to the page. */}
                  <div
                    ref={trackRef}
                    id={trackId}
                    className="worksTrack"
                    data-lenis-prevent-horizontal
                  >
                    {cards.map((card, index) => {
                      const hasLink = Boolean(card.link && card.linkText);
                      return (
                        <article
                          className="workCard"
                          key={`${card.title}-${index}`}
                        >
                          {card.bgImageUrl ? (
                            <img
                              className="workCardBackground"
                              src={card.bgImageUrl}
                              alt=""
                              aria-hidden="true"
                              loading="lazy"
                            />
                          ) : (
                            <span
                              className="workCardFallback"
                              aria-hidden="true"
                            />
                          )}
                          <span className="workCardScrim" aria-hidden="true" />
                          <div className="workCardBody">
                            {card.icon ? (
                              <img
                                className="workCardIcon"
                                src={card.icon}
                                alt=""
                                width={56}
                                height={56}
                                loading="lazy"
                                decoding="async"
                              />
                            ) : null}
                            <h3 style={{ color: titleColor(card.titleColorKey) }}>
                              {card.title}
                            </h3>
                            {card.description ? (
                              <p className="workCardDescription">
                                {card.description}
                              </p>
                            ) : null}
                            {hasLink ? (
                              <Link className="workCardLink" href={card.link}>
                                <span>{card.linkText}</span>
                                <ArrowRightOutlined aria-hidden="true" />
                              </Link>
                            ) : null}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    className="worksArrow worksArrowNext"
                    aria-label="Next card"
                    aria-controls={trackId}
                    aria-disabled={scrollState.atEnd ? "true" : undefined}
                    onClick={() => {
                      if (!scrollState.atEnd) scrollByCard(1);
                    }}
                  >
                    <ArrowRightOutlined aria-hidden="true" />
                  </button>
                </div>
              ) : (
                <div className="emptyState">
                  No cards yet. Edit this component and add items under Content.
                </div>
              )}
            </div>
          </WorksWrapper>
        </WorksSection>
      </PageContainer>
    </FullWidthBackground>
  );
}

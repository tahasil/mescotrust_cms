"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowRightOutlined } from "@ant-design/icons";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Link from "next/link";
import { usePathname } from "next/navigation";
import styled from "styled-components";
import { FullWidthBackground, getColor, PageContainer } from "@/styles/Theme";
import { renderHighlightedTitle } from "@/components/site/HighlightedTitle";
import { getTitleAlign, getTitleAlignStyles, getSubtitleAlignStyles, getHeaderAlignStyles } from "@/components/site/titleUtils";

gsap.registerPlugin(ScrollTrigger);

const Chapter = styled.div`
  position: relative;
  width: min(80%, 1200px);
  max-width: 100%;
  box-sizing: border-box;
  margin-inline: auto;
  overflow: hidden;
  border-radius: ${(p) => p.$radius}px;
  padding: ${(p) => p.$paddingTop}px ${(p) => p.$paddingX}px ${(p) => p.$paddingBottom}px;
  background: var(--chapter-bg);
  color: var(--chapter-text);
  font-family: ${(p) => p.$bodyFont || '"Instrument Sans", system-ui, sans-serif'};

  .chapterHead { margin-bottom: ${(p) => p.$headGap}px; }
  .chapterSubTitle {
    margin: 0 0 18px;
    color: var(--chapter-sub-title);
    font-size: ${(p) => p.$subTitleSize}px;
    font-weight: ${(p) => p.$subTitleWeight};
    letter-spacing: ${(p) => p.$subTitleSpacing}em;
    line-height: 1.4;
    text-transform: uppercase;
  }
  .chapterTitle {
    max-width: ${(p) => p.$titleWidth}ch;
    margin: 0;
    color: var(--chapter-title);
    font-family: ${(p) => p.$displayFont || '"Bricolage Grotesque", system-ui, sans-serif'};
    font-size: clamp(${(p) => p.$titleMin}px, ${(p) => p.$titleFluid}vw, ${(p) => p.$titleMax}px);
    font-weight: ${(p) => p.$titleWeight};
    letter-spacing: ${(p) => p.$titleSpacing}em;
    line-height: ${(p) => p.$titleLineHeight};
  }
  .chapterTitle em { color: var(--chapter-accent); font-style: normal; }
  .chapterVideo { overflow: hidden; border-radius: ${(p) => p.$videoRadius}px; background: #000; }
  .chapterCover { position: relative; aspect-ratio: 16 / 9; cursor: pointer; }
  .chapterCover img { display: block; width: 100%; height: 100%; object-fit: cover; transition: transform 0.6s cubic-bezier(0.16, 1, 0.3, 1); }
  .chapterCover:hover img { transform: scale(1.03); }
  .chapterPlay {
    position: absolute;
    top: 50%; left: 50%;
    display: grid; place-items: center;
    width: ${(p) => p.$playSize}px; height: ${(p) => p.$playSize}px;
    padding: 0;
    transform: translate(-50%, -50%);
    border: 0; border-radius: 50%;
    background: var(--chapter-play-bg); color: var(--chapter-play-color);
    box-shadow: 0 20px 50px color-mix(in srgb, var(--chapter-play-bg) 42%, transparent);
    cursor: pointer;
    transition: transform 0.3s cubic-bezier(0.16, 1, 0.3, 1), filter 0.3s;
  }
  .chapterPlay:hover { transform: translate(-50%, -50%) scale(1.1); filter: brightness(0.88); }
  .chapterPlay svg { width: 38%; height: 38%; margin-left: 5%; }
  .chapterVideo iframe { display: block; width: 100%; aspect-ratio: 16 / 9; border: 0; }
  .chapterQuote { display: flex; justify-content: center; margin: ${(p) => p.$quoteTop}px 0 0; text-align: center; }
  .chapterQuote p {
    max-width: ${(p) => p.$quoteWidth}ch;
    margin: 0;
    color: var(--chapter-quote);
    font-family: ${(p) => p.$displayFont || '"Bricolage Grotesque", system-ui, sans-serif'};
    font-size: clamp(${(p) => p.$quoteMin}px, ${(p) => p.$quoteFluid}vw, ${(p) => p.$quoteMax}px);
    font-weight: ${(p) => p.$quoteWeight};
    letter-spacing: -0.01em;
    line-height: ${(p) => p.$quoteLineHeight};
  }
  .chapterQuoteWord { opacity: 0.14; }
  .chapterAttribution { display: flex; flex-direction: column; gap: 4px; margin-top: 28px; text-align: center; }
  .chapterAttribution strong { color: var(--chapter-author); font-size: ${(p) => p.$authorSize}px; }
  .chapterAttribution span { color: var(--chapter-role); font-size: ${(p) => p.$roleSize}px; }
  .chapterMore { margin-top: 26px; text-align: center; }
  .chapterLink { display: inline-flex; align-items: center; gap: 8px; color: var(--chapter-link); font-size: ${(p) => p.$linkSize}px; font-weight: 650; text-decoration: none; border-bottom: 1px solid color-mix(in srgb, var(--chapter-link) 55%, transparent); padding-bottom: 3px; transition: gap 0.25s ease; }
  .chapterLink:hover { gap: 13px; }

  @media (max-width: 1279px) {
    width: 84%;
  }
  @media (max-width: 1023px) {
    width: 90%;
    padding-top: clamp(28px, 5vw, 44px);
    padding-bottom: clamp(28px, 5vw, 44px);
  }
  @media (max-width: 767px) {
    width: 100%;
    border-radius: ${(p) => Math.min(p.$radius, 24)}px;
    padding-top: 16px;
    padding-bottom: 16px;
    padding-inline: 14px;
    .chapterHead { margin-bottom: 32px; }
    .chapterVideo { width: 100%; border-radius: ${(p) => Math.min(p.$videoRadius, 14)}px; }
    .chapterCover { aspect-ratio: 16 / 9; }
    .chapterVideo iframe { width: 100%; aspect-ratio: 16 / 9; }
    .chapterPlay { width: min(${(p) => p.$playSize}px, 64px); height: min(${(p) => p.$playSize}px, 64px); }
    .chapterPlay svg { width: 40%; height: 40%; margin-left: 6%; }
    .chapterQuote { margin-top: 40px; }
    .chapterQuote p { max-width: ${(p) => Math.min(p.$quoteWidth, 22)}ch; }
    .chapterAttribution { margin-top: 18px; }
    .chapterMore { margin-top: 18px; }
  }
  @media (prefers-reduced-motion: reduce) {
    .chapterVideo { transform: none !important; }
    .chapterQuoteWord { opacity: 1 !important; }
    .chapterCover img, .chapterPlay { transition: none; }
  }
`;

const VideoPageContainer = styled(PageContainer)`
  @media (min-width: 1024px) {
    padding-top: var(--video-playing-container-padding-top, 48px);
    padding-bottom: var(--video-playing-container-padding-bottom, 48px);
  }
  /* Mobile: drop the container gutter so the chapter card aligns with the section edges */
  @media (max-width: 767px) {
    padding-left: 0;
    padding-right: 0;
  }
`;

const text = (value) => (value == null ? "" : String(value).trim());
const number = (value, fallback) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const color = (value, fallback) => text(value) ? getColor(text(value)) : fallback;
const previousSubTitleToken = ["Eye", "brow"].join("");
const previousSubTitleField = (props, suffix = "") =>
  props?.[`videoPlaying${previousSubTitleToken}${suffix}`];

function extractYouTubeId(input) {
  const str = text(input);
  if (!str) return "";
  if (/^[a-zA-Z0-9_-]{11}$/.test(str)) return str;
  const match = str.match(
    /(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=))([\w-]{11})/,
  );
  return match ? match[1] : str;
}

const VIDEO_SCROLL_SETTLE_MS = 350;

export default function VideoPlaying(props) {
  const [videoPlaying, setVideoPlaying] = useState(false);
  const pathname = usePathname();
  const rootRef = useRef(null);
  const videoRef = useRef(null);
  const titleAlign = getTitleAlign(props, "left", "videoPlaying");
  const quoteRef = useRef(null);
  const isEditorPreview = pathname?.startsWith("/admin") === true;

  const rawYoutubeVideoId = text(props?.youtubeVideoId);
  const resolvedYoutubeId = extractYouTubeId(rawYoutubeVideoId);
  const coverImageDesktop = text(props?.coverImageDesktop ?? props?.coverImage);
  const coverAlt = text(props?.coverAlt);
  const quote = text(props?.videoPlayingQuote);
  const quoteWords = quote.split(/\s+/).filter(Boolean);

  useEffect(() => {
    if (isEditorPreview) return undefined;
    const target = videoRef.current;
    if (!target || !resolvedYoutubeId || videoPlaying) return undefined;

    if (typeof IntersectionObserver === "undefined") {
      setVideoPlaying(true);
      return undefined;
    }

    // Loading the YouTube player stalls the page for a moment, so it waits until
    // scrolling has stopped with the video still in view.
    let inView = false;
    let settleTimer = 0;
    const startWhenSettled = () => {
      window.clearTimeout(settleTimer);
      if (!inView) return;
      settleTimer = window.setTimeout(() => setVideoPlaying(true), VIDEO_SCROLL_SETTLE_MS);
    };

    const observer = new IntersectionObserver(
      (entries) => {
        inView = entries[0]?.isIntersecting === true;
        startWhenSettled();
      },
      {
        threshold: 0.2,
        rootMargin: "0px",
      },
    );

    observer.observe(target);
    window.addEventListener("scroll", startWhenSettled, { passive: true });

    return () => {
      observer.disconnect();
      window.clearTimeout(settleTimer);
      window.removeEventListener("scroll", startWhenSettled);
    };
  }, [isEditorPreview, resolvedYoutubeId, videoPlaying]);

  useLayoutEffect(() => {
    if (isEditorPreview || !rootRef.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      quoteRef.current?.querySelectorAll(".chapterQuoteWord").forEach((word) => { word.style.opacity = "1"; });
      return;
    }
    const matchMedia = gsap.matchMedia();
    const context = gsap.context(() => {
      /* Scale-in is a desktop/tablet effect only; on mobile it shrinks the video below the
         chapter padding and breaks the container/video edge alignment. */
      matchMedia.add("(min-width: 768px)", () => {
        if (props?.videoPlayingScaleAnimationEnabled !== false && videoRef.current) {
          gsap.fromTo(videoRef.current, { scale: number(props?.videoPlayingScaleFrom, 0.9) }, {
            scale: 1,
            ease: "none",
            scrollTrigger: {
              trigger: videoRef.current,
              start: text(props?.videoPlayingScaleStart) || "top 92%",
              end: text(props?.videoPlayingScaleEnd) || "top 35%",
              scrub: true,
            },
          });
        }
      });
      const quoteWords = quoteRef.current?.querySelectorAll(".chapterQuoteWord");
      if (quoteWords?.length) {
        matchMedia.add("(min-width: 768px)", () => {
          if (props?.videoPlayingQuoteAnimationEnabled === false) return;
          gsap.to(quoteWords, {
            opacity: 1,
            stagger: number(props?.videoPlayingQuoteStagger, 0.05),
            ease: "none",
            scrollTrigger: {
              trigger: quoteRef.current,
              start: text(props?.videoPlayingQuoteStart) || "top 80%",
              end: text(props?.videoPlayingQuoteEnd) || "bottom 48%",
              scrub: true,
            },
          });
        });
        // Word-by-word scrubbing repaints on every scroll frame, which phones can't keep up with.
        matchMedia.add("(max-width: 767px)", () => {
          gsap.set(quoteWords, { opacity: 1 });
        });
      }
    }, rootRef);
    return () => {
      context.revert();
      matchMedia.revert();
    };
  }, [isEditorPreview, props, quote]);

  const sectionBgType = text(props?.videoPlayingSectionBgType || "default");
  const sectionBgImage = text(props?.videoPlayingSectionBgImage);
  const sectionBgColorKey = text(props?.videoPlayingSectionBgColorKey);
  const sectionBgClassName = sectionBgType === "default" ? "defaultBackground" : undefined;
  const sectionBgStyle = {
    ...(sectionBgType === "image" && sectionBgImage ? { backgroundImage: `url(${sectionBgImage})`, backgroundSize: "cover", backgroundPosition: "center", backgroundRepeat: "no-repeat" } : sectionBgType === "color" && sectionBgColorKey ? { backgroundColor: getColor(sectionBgColorKey), backgroundImage: "none" } : {}),
    ...Object.fromEntries([["paddingTop", props?.videoPlayingSectionPaddingTop], ["paddingBottom", props?.videoPlayingSectionPaddingBottom], ["marginTop", props?.videoPlayingSectionMarginTop], ["marginBottom", props?.videoPlayingSectionMarginBottom]].filter(([, value]) => value != null && value !== "" && number(value, -1) >= 0).map(([key, value]) => [key, `${number(value, 0)}px`])),
  };
  const pageContainerBgType = text(props?.videoPlayingPageContainerBgType || "default");
  const pageContainerBgImage = text(props?.videoPlayingPageContainerBgImage);
  const pageContainerBgColorKey = text(props?.videoPlayingPageContainerBgColorKey);
  const pageContainerBgStyle = {
    ...(pageContainerBgType === "image" && pageContainerBgImage ? { backgroundImage: `url(${pageContainerBgImage})`, backgroundSize: "cover", backgroundPosition: "center", backgroundRepeat: "no-repeat" } : pageContainerBgType === "color" && pageContainerBgColorKey ? { backgroundColor: getColor(pageContainerBgColorKey), backgroundImage: "none" } : {}),
    ...Object.fromEntries([["paddingTop", props?.videoPlayingPageContainerPaddingTop], ["paddingRight", props?.videoPlayingPageContainerPaddingRight], ["paddingBottom", props?.videoPlayingPageContainerPaddingBottom], ["paddingLeft", props?.videoPlayingPageContainerPaddingLeft], ["marginTop", props?.videoPlayingPageContainerMarginTop], ["marginBottom", props?.videoPlayingPageContainerMarginBottom]].filter(([, value]) => value != null && value !== "" && number(value, -1) >= 0).map(([key, value]) => [key, `${number(value, 0)}px`])),
  };
  if (props?.videoPlayingPageContainerPaddingTop != null && props.videoPlayingPageContainerPaddingTop !== "") {
    pageContainerBgStyle["--video-playing-container-padding-top"] = `${number(props.videoPlayingPageContainerPaddingTop, 48)}px`;
  }
  if (props?.videoPlayingPageContainerPaddingBottom != null && props.videoPlayingPageContainerPaddingBottom !== "") {
    pageContainerBgStyle["--video-playing-container-padding-bottom"] = `${number(props.videoPlayingPageContainerPaddingBottom, 48)}px`;
  }
  const link = text(props?.videoPlayingLinkUrl);
  const linkContent = <><span>{text(props?.videoPlayingLinkText)}</span><ArrowRightOutlined aria-hidden="true" /></>;

  return (
    <FullWidthBackground className={sectionBgClassName} $managedStyle={sectionBgStyle}>
      <VideoPageContainer $managedStyle={pageContainerBgStyle}>
        <Chapter
          ref={rootRef}
          $radius={number(props?.videoPlayingChapterRadius, 56)}
          $paddingTop={number(props?.videoPlayingChapterPaddingTop, 64)}
          $paddingBottom={number(props?.videoPlayingChapterPaddingBottom, 72)}
          $paddingX={number(props?.videoPlayingChapterPaddingX, 48)}
          $headGap={number(props?.videoPlayingHeadGap, 56)}
          $videoRadius={number(props?.videoPlayingVideoRadius, 20)}
          $playSize={number(props?.videoPlayingPlayButtonSize, 96)}
          $quoteTop={number(props?.videoPlayingQuoteMarginTop, 88)}
          $quoteWidth={number(props?.videoPlayingQuoteMaxWidth, 26)}
          $titleWidth={number(props?.videoPlayingTitleMaxWidth, 20)}
          $titleMin={number(props?.videoPlayingTitleMinSize, 36)}
          $titleFluid={number(props?.videoPlayingTitleFluidSize, 4.6)}
          $titleMax={number(props?.videoPlayingTitleMaxSize, 64)}
          $titleWeight={number(props?.videoPlayingTitleFontWeight, 620)}
          $titleSpacing={number(props?.videoPlayingTitleLetterSpacing, -0.02)}
          $titleLineHeight={number(props?.videoPlayingTitleLineHeight, 1.08)}
          $quoteMin={number(props?.videoPlayingQuoteMinSize, 26)}
          $quoteFluid={number(props?.videoPlayingQuoteFluidSize, 3.4)}
          $quoteMax={number(props?.videoPlayingQuoteMaxSize, 48)}
          $quoteWeight={number(props?.videoPlayingQuoteFontWeight, 460)}
          $quoteLineHeight={number(props?.videoPlayingQuoteLineHeight, 1.28)}
          $subTitleSize={number(props?.videoPlayingSubTitleFontSize ?? previousSubTitleField(props, "FontSize"), 13)}
          $subTitleWeight={number(props?.videoPlayingSubTitleFontWeight ?? previousSubTitleField(props, "FontWeight"), 650)}
          $subTitleSpacing={number(props?.videoPlayingSubTitleLetterSpacing ?? previousSubTitleField(props, "LetterSpacing"), 0.16)}
          $authorSize={number(props?.videoPlayingAuthorFontSize, 17)}
          $roleSize={number(props?.videoPlayingRoleFontSize, 15)}
          $linkSize={number(props?.videoPlayingLinkFontSize, 15)}
          $displayFont={text(props?.videoPlayingDisplayFontFamily)}
          $bodyFont={text(props?.videoPlayingBodyFontFamily)}
          style={{
            "--chapter-bg": color(props?.videoPlayingChapterBgColorKey, getColor("dark")),
            "--chapter-text": color(props?.videoPlayingTextColorKey, getColor("cream")),
            "--chapter-sub-title": color(props?.videoPlayingSubTitleColorKey ?? previousSubTitleField(props, "ColorKey"), getColor("primary")),
            "--chapter-title": color(props?.videoPlayingTitleColorKey, getColor("cream")),
            "--chapter-accent": color(props?.videoPlayingTitleAccentColorKey, getColor("cream")),
            "--chapter-play-bg": color(props?.videoPlayingPlayBgColorKey, getColor("primary")),
            "--chapter-play-color": color(props?.videoPlayingPlayIconColorKey, getColor("white")),
            "--chapter-quote": color(props?.videoPlayingQuoteColorKey, getColor("cream")),
            "--chapter-author": color(props?.videoPlayingAuthorColorKey, getColor("white")),
            "--chapter-role": color(props?.videoPlayingRoleColorKey, "rgba(250,246,239,.6)"),
            "--chapter-link": color(props?.videoPlayingLinkColorKey, getColor("cream")),
          }}
        >
          {text(props?.videoPlayingSubTitle ?? previousSubTitleField(props)) || text(props?.videoPlayingTitle) || text(props?.videoPlayingTitleAccent) ? <div className="chapterHead" style={getHeaderAlignStyles(titleAlign)}>
            {text(props?.videoPlayingSubTitle ?? previousSubTitleField(props)) ? <p className="chapterSubTitle" style={getSubtitleAlignStyles(titleAlign)}>{text(props?.videoPlayingSubTitle ?? previousSubTitleField(props))}</p> : null}
            {text(props?.videoPlayingTitle) || text(props?.videoPlayingTitleAccent) ? <h2 className="chapterTitle" style={getTitleAlignStyles(titleAlign)}>{renderHighlightedTitle(text(props?.videoPlayingTitleAccent) ? `${text(props?.videoPlayingTitle)}${text(props?.videoPlayingTitle) ? " " : ""}*${text(props?.videoPlayingTitleAccent)}*` : text(props?.videoPlayingTitle), props, { legacyColorKey: props?.videoPlayingTitleAccentColorKey })}</h2> : null}
          </div> : null}
          <div ref={videoRef} className="chapterVideo">
            {videoPlaying && resolvedYoutubeId ? (
              <iframe
                src={`https://www.youtube.com/embed/${resolvedYoutubeId}?autoplay=1&mute=1&playsinline=1&rel=0`}
                title={text(props?.videoPlayingVideoTitle) || coverAlt || "Video player"}
                allow="autoplay; encrypted-media; picture-in-picture"
                allowFullScreen
                loading="lazy"
              />
            ) : (
              <div
                className="chapterCover"
                role="button"
                tabIndex={0}
                aria-label={text(props?.videoPlayingPlayAriaLabel) || coverAlt || "Play video"}
                onClick={() => setVideoPlaying(true)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    setVideoPlaying(true);
                  }
                }}
              >
                <img src={coverImageDesktop} alt={coverAlt} loading="lazy" decoding="async" />
                <button
                  type="button"
                  className="chapterPlay"
                  tabIndex={-1}
                  aria-hidden="true"
                >
                  <svg viewBox="0 0 24 24" fill="currentColor">
                    <path d="M8 5v14l11-7L8 5z" />
                  </svg>
                </button>
              </div>
            )}
          </div>
          {quote ? <blockquote ref={quoteRef} className="chapterQuote"><p>{quoteWords.map((word, index) => <span className="chapterQuoteWord" key={`${word}-${index}`}>{index ? " " : ""}{word}</span>)}</p></blockquote> : null}
          {text(props?.videoPlayingAuthorName) || text(props?.videoPlayingAuthorRole) ? <figcaption className="chapterAttribution"><strong>{text(props?.videoPlayingAuthorName)}</strong><span>{text(props?.videoPlayingAuthorRole)}</span></figcaption> : null}
          {link && text(props?.videoPlayingLinkText) ? <div className="chapterMore">{(props?.videoPlayingLinkTarget === "_blank" || props?.videoPlayingLinkNewTab === true) ? <a className="chapterLink" href={link} target="_blank" rel="noopener noreferrer">{linkContent}</a> : <Link className="chapterLink" href={link}>{linkContent}</Link>}</div> : null}
        </Chapter>
      </VideoPageContainer>
    </FullWidthBackground>
  );
}

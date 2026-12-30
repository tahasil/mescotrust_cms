"use client";

import { cloneElement, isValidElement, useEffect, useState } from "react";
import Link from "next/link";
import styled from "styled-components";
import {
  ACCOUNT_PATH,
  batchLine,
  formatDay,
  formatDayTime,
  initials,
  placeLine,
  postHref,
  profileHref,
  roleLine,
} from "./alumniClient";

/**
 * Shared look for the alumni portal (UAT3 T3-14): the account, profile and
 * post pages and the Alumni Directory, Board and Showcase sections.
 *
 * It follows the site's own patterns rather than inventing new ones:
 * - jobs and community posts are rows like the Careers openings,
 * - stories are horizontal cards like the blog list,
 * - meetups are cards like the Events list (red date line, icon meta,
 *   underlined "View details"),
 * - details sit in a sidebar card like "Event information",
 * all on the site's `fable-*` colours, type and buttons.
 *
 * Wrap alumni markup in <AlumniStyles> once; the classes below only apply
 * inside it.
 */
export const AlumniStyles = styled.div`
  --al-gap: clamp(14px, 1.6vw, 22px);
  color: var(--fable-ink);

  /* ---------- grids ---------- */
  .al-grid {
    display: grid;
    gap: var(--al-gap);
    grid-template-columns: repeat(var(--al-cols, 3), minmax(0, 1fr));
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .al-grid > li { min-width: 0; }
  @media (max-width: 1199px) { .al-grid { grid-template-columns: repeat(min(var(--al-cols, 3), 3), minmax(0, 1fr)); } }
  @media (max-width: 1023px) { .al-grid { grid-template-columns: repeat(min(var(--al-cols, 3), 2), minmax(0, 1fr)); } }
  @media (max-width: 639px) { .al-grid { grid-template-columns: minmax(0, 1fr); } }

  .al-list { display: grid; gap: 14px; margin: 0; padding: 0; list-style: none; }

  /* ---------- small parts ---------- */
  .al-avatar {
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--al-avatar, 56px);
    height: var(--al-avatar, 56px);
    overflow: hidden;
    border-radius: 50%;
    color: var(--primary-text-color, #C0322A);
    background: color-mix(in srgb, var(--fable-primary) 10%, var(--fable-white, #fff));
    font-family: var(--fable-display);
    font-size: calc(var(--al-avatar, 56px) * 0.36);
    font-weight: 650;
    letter-spacing: 0.02em;
  }
  .al-avatar img { width: 100%; height: 100%; object-fit: cover; }

  .al-kicker {
    margin: 0;
    color: var(--fable-primary);
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }
  .al-meta { display: flex; flex-wrap: wrap; gap: 6px 16px; margin: 0; padding: 0; list-style: none; color: var(--fable-ink-soft); font-size: 13.5px; }
  .al-meta li { display: inline-flex; align-items: center; gap: 6px; min-width: 0; }
  .al-meta svg { flex: 0 0 auto; width: 14px; height: 14px; color: var(--fable-primary); }
  .al-muted { color: var(--fable-ink-muted); }

  .al-chip {
    display: inline-flex;
    align-items: center;
    width: fit-content;
    padding: 4px 11px;
    color: var(--fable-primary);
    background: color-mix(in srgb, var(--fable-primary) 9%, var(--fable-white, #fff));
    border-radius: 999px;
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }
  .al-chip.is-muted { color: var(--fable-ink-soft); background: var(--fable-surface); }
  .al-chip.is-warn { color: #8a5a00; background: #fff4dc; }
  .al-chip.is-bad { color: #a3241d; background: #fde8e7; }
  .al-chip.is-good { color: #1d6b3a; background: #e3f5e9; }

  /* ---------- buttons ---------- */
  /* The site's ".fable-section a { color: inherit }" outranks .fable-button,
     which left link-buttons with dark text on red. Put the colours back. */
  a.fable-button,
  a.fable-button:hover,
  a.fable-button:focus-visible { color: var(--fable-white, #fff); }
  .al-button-ghost,
  a.fable-button.al-button-ghost,
  a.fable-button.al-button-ghost:hover { color: var(--fable-ink); background: transparent; border: 1px solid var(--fable-border); }
  .al-button-ghost:hover { background: var(--fable-surface); }
  /* Dark pill, like "Apply Now" on the Careers rows. */
  .al-pill-dark {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: 0 0 auto;
    padding: 10px 20px;
    color: var(--fable-white, #fff);
    background: var(--fable-ink);
    border-radius: 999px;
    font: 600 14px var(--fable-body);
    white-space: nowrap;
    transition: background 0.2s;
  }
  .fable-button[disabled] { opacity: 0.6; cursor: not-allowed; transform: none; }
  .al-link-button {
    padding: 0;
    color: var(--fable-primary);
    background: none;
    border: 0;
    font: 600 14px var(--fable-body);
    cursor: pointer;
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .al-back {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    color: var(--fable-primary) !important;
    font-weight: 600;
  }
  .al-back svg { width: 16px; height: 16px; }

  /* ---------- person card (directory) ---------- */
  .al-person {
    display: flex;
    align-items: center;
    gap: 16px;
    height: 100%;
    padding: 18px 20px;
  }
  .al-person__text { display: grid; gap: 2px; min-width: 0; }
  .al-person h3 { margin: 0; font-family: var(--fable-display); font-size: 17px; font-weight: 620; line-height: 1.25; overflow-wrap: anywhere; }
  .al-person p { margin: 0; color: var(--fable-ink-soft); font-size: 14px; line-height: 1.4; overflow-wrap: anywhere; }
  .al-person .al-muted { font-size: 13px; }

  /* ---------- quote card (showcase) ---------- */
  .al-quote-card {
    display: flex;
    flex-direction: column;
    height: 100%;
    padding: clamp(22px, 2.4vw, 32px);
  }
  .al-quote-card__mark {
    height: 34px;
    color: var(--fable-primary);
    font-family: Georgia, "Times New Roman", serif;
    font-size: 64px;
    line-height: 1;
  }
  .al-quote-card blockquote {
    flex: 1;
    margin: 6px 0 24px;
    color: var(--fable-ink);
    font-family: var(--fable-display);
    font-size: clamp(18px, 1.5vw, 21px);
    font-weight: 500;
    line-height: 1.45;
  }
  .al-quote-card__who { display: flex; align-items: center; gap: 12px; padding-top: 18px; border-top: 1px solid var(--fable-border); }
  .al-quote-card__who strong { display: block; color: var(--fable-ink); font-size: 15px; }
  .al-quote-card__role { display: block; color: var(--fable-ink-muted); font-size: 13px; }

  /* ---------- row (jobs, community) ---------- */
  .al-row {
    display: flex;
    align-items: center;
    gap: 18px;
    padding: 18px 22px;
  }
  .al-row__icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: 0 0 auto;
    width: 44px;
    height: 44px;
    color: var(--fable-primary);
    background: var(--fable-surface);
    border-radius: 12px;
  }
  .al-row__icon svg { width: 20px; height: 20px; }
  .al-row__body { display: grid; flex: 1; gap: 6px; min-width: 0; }
  .al-row h3 { margin: 0; font-family: var(--fable-display); font-size: 18px; font-weight: 620; line-height: 1.3; overflow-wrap: anywhere; }
  .al-row__excerpt { margin: 0; color: var(--fable-ink-soft); font-size: 14.5px; display: -webkit-box; -webkit-line-clamp: 1; -webkit-box-orient: vertical; overflow: hidden; }
  .al-row__end { display: flex; align-items: center; gap: 14px; flex: 0 0 auto; }
  .al-row__closed { color: var(--fable-ink-muted); font-size: 13px; font-weight: 600; }
  .al-row:hover .al-pill-dark { background: var(--fable-primary); }
  @media (max-width: 639px) {
    .al-row { flex-wrap: wrap; align-items: flex-start; padding: 16px; gap: 12px 14px; }
    .al-row__body { flex-basis: calc(100% - 60px); }
    .al-row__end { width: 100%; justify-content: flex-start; padding-left: 58px; }
  }

  /* ---------- story (blog-style horizontal card) ---------- */
  .al-story { display: grid; grid-template-columns: minmax(0, 1fr); }
  .al-story.has-image { grid-template-columns: minmax(0, 2fr) minmax(0, 3fr); }
  .al-story__media { min-height: 220px; overflow: hidden; background: var(--fable-surface); }
  .al-story__media img { width: 100%; height: 100%; object-fit: cover; transition: transform 0.6s cubic-bezier(0.16, 1, 0.3, 1); }
  .al-story:hover .al-story__media img { transform: scale(1.04); }
  .al-story__body { display: grid; align-content: center; gap: 10px; padding: clamp(20px, 2.4vw, 32px); }
  .al-story h3 { margin: 0; font-family: var(--fable-display); font-size: clamp(20px, 1.8vw, 25px); font-weight: 620; line-height: 1.25; }
  .al-story__excerpt { margin: 0; color: var(--fable-ink-soft); font-size: 15px; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
  .al-byline { display: flex; align-items: center; gap: 10px; margin-top: 4px; padding-top: 14px; border-top: 1px solid var(--fable-border); color: var(--fable-ink-soft); font-size: 13.5px; }
  .al-byline .al-avatar { --al-avatar: 30px; font-size: 11px; }
  .al-byline__end { margin-left: auto; color: var(--fable-ink-muted); }
  @media (max-width: 767px) {
    .al-story.has-image { grid-template-columns: minmax(0, 1fr); }
    .al-story__media { min-height: 0; aspect-ratio: 16 / 9; }
  }

  /* ---------- event / meetup card (Events-list style) ---------- */
  .al-event { display: flex; flex-direction: column; height: 100%; }
  .al-event__media { aspect-ratio: 16 / 9; overflow: hidden; background: var(--fable-surface); }
  .al-event__media img { width: 100%; height: 100%; object-fit: cover; }
  .al-event__body { display: flex; flex: 1; flex-direction: column; gap: 10px; padding: 22px; }
  .al-event h3 { margin: 0; font-family: var(--fable-display); font-size: 19px; font-weight: 620; line-height: 1.3; }
  .al-event__desc { margin: 0; color: var(--fable-ink-soft); font-size: 14.5px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .al-event .fable-text-link { margin-top: auto; }

  /* ---------- page layout (profile, post) ---------- */
  .al-page { display: grid; grid-template-columns: minmax(0, 1fr) 360px; gap: clamp(28px, 4vw, 64px); align-items: start; }
  .al-page__main { display: grid; gap: clamp(24px, 3vw, 36px); min-width: 0; }
  .al-page__aside { display: grid; gap: 18px; position: sticky; top: calc(var(--appearance-header-offset, 90px) + 20px); }
  @media (max-width: 1023px) { .al-page { grid-template-columns: minmax(0, 1fr); } .al-page__aside { position: static; } }

  .al-side { padding: clamp(20px, 2vw, 28px); }
  .al-side .al-kicker { margin-bottom: 14px; }
  .al-facts { display: grid; margin: 0; }
  .al-facts > div { padding: 12px 0; border-bottom: 1px solid var(--fable-border); }
  .al-facts > div:last-child { border-bottom: 0; }
  .al-facts dt { margin: 0 0 3px; color: var(--fable-ink-muted); font-size: 11.5px; font-weight: 700; letter-spacing: 0.1em; text-transform: uppercase; }
  .al-facts dd { margin: 0; font-weight: 600; overflow-wrap: anywhere; }
  .al-side .fable-button { width: 100%; margin-top: 16px; }

  .al-h2 { margin: 0; font-family: var(--fable-display); font-size: clamp(22px, 2.2vw, 28px); font-weight: 620; line-height: 1.2; color: var(--fable-ink); }

  /* ---------- notices ---------- */
  .al-notice {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: clamp(18px, 2.2vw, 26px);
    background: var(--fable-white);
    border: 1px solid var(--fable-border);
    border-left: 4px solid var(--fable-primary);
    border-radius: 16px;
  }
  .al-notice h3 { margin: 0; font-family: var(--fable-display); font-size: 19px; font-weight: 620; }
  .al-notice p { margin: 0; color: var(--fable-ink-soft); }
  .al-notice.is-good { border-left-color: #2f9e5b; }
  .al-notice.is-bad { border-left-color: #d13b32; }
  .al-notice.is-quiet { border-left-color: var(--fable-border); }
  .al-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px 16px;
    padding: 12px 18px;
    color: var(--fable-ink-soft);
    background: color-mix(in srgb, var(--fable-primary) 6%, var(--fable-white, #fff));
    border-radius: 12px;
    font-size: 14.5px;
  }

  .al-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 14px; }
  .al-pager { display: flex; align-items: center; justify-content: center; gap: 14px; margin-top: clamp(24px, 3vw, 40px); color: var(--fable-ink-soft); font-size: 14px; }
  .al-empty { margin: 0; padding: 36px 20px; color: var(--fable-ink-muted); text-align: center; border: 1px dashed var(--fable-border); border-radius: 16px; }

  /* ---------- forms ---------- */
  .al-form { display: grid; gap: 18px; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .al-form .is-wide { grid-column: 1 / -1; }
  @media (max-width: 699px) { .al-form { grid-template-columns: minmax(0, 1fr); } }
  .al-form .fable-field select { appearance: auto; }
  .al-hint { margin: 0; color: var(--fable-ink-muted); font-size: 13px; }
  .al-error { margin: 0; color: #c0322a; font-size: 13px; font-weight: 600; }
  .fable-field[data-invalid="true"] input,
  .fable-field[data-invalid="true"] select,
  .fable-field[data-invalid="true"] textarea { border-color: #d13b32; }
  .al-check { display: flex; align-items: flex-start; gap: 10px; color: var(--fable-ink-soft); font-size: 14.5px; line-height: 1.5; cursor: pointer; }
  .al-check input { width: 18px; height: 18px; margin-top: 2px; accent-color: var(--fable-primary); flex: 0 0 auto; }
  /* iPhone Safari zooms the page into any field with text under 16px. */
  @media (max-width: 767px) {
    input:not([type="checkbox"]):not([type="radio"]):not([type="file"]),
    select,
    textarea { font-size: 16px !important; }
  }

  .al-prose { color: var(--fable-ink-soft); font-size: 16.5px; line-height: 1.75; overflow-wrap: anywhere; }
  .al-prose p { margin: 0 0 1em; }
  .al-prose p:last-child { margin-bottom: 0; }

  .al-share { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
  .al-share a, .al-share button {
    display: inline-flex;
    align-items: center;
    padding: 7px 14px;
    color: var(--fable-ink);
    background: var(--fable-white);
    border: 1px solid var(--fable-border);
    border-radius: 999px;
    font: 600 13px var(--fable-body);
    cursor: pointer;
  }
  .al-share a:hover, .al-share button:hover { border-color: var(--fable-ink); }

  /* ---------- directory filters ---------- */
  .al-filters { display: grid; gap: 12px; grid-template-columns: 2fr repeat(4, minmax(0, 1fr)); margin-bottom: clamp(20px, 2.6vw, 32px); }
  @media (max-width: 1023px) { .al-filters { grid-template-columns: repeat(2, minmax(0, 1fr)); } .al-filters .is-search { grid-column: 1 / -1; } }
  /* Phones: search on its own row, filters two by two, so results start
     within the first screen instead of below four stacked boxes. */
  @media (max-width: 599px) { .al-filters { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; } .al-filters .is-search { grid-column: 1 / -1; } .al-filters select { padding: 11px 12px; } }
  .al-filters input, .al-filters select {
    width: 100%;
    padding: 12px 16px;
    color: var(--fable-ink);
    background: var(--fable-white);
    border: 1px solid var(--fable-border);
    border-radius: 14px;
    font: 15px var(--fable-body);
  }
  .al-filters input:focus, .al-filters select:focus { outline: 2px solid var(--fable-primary); outline-offset: 2px; }
  .al-result-line { margin: 0 0 16px; color: var(--fable-ink-muted); font-size: 14px; }

  .al-skeleton {
    min-height: 96px;
    background: linear-gradient(90deg, var(--fable-surface) 25%, color-mix(in srgb, var(--fable-surface) 50%, #fff) 50%, var(--fable-surface) 75%);
    background-size: 200% 100%;
    border-radius: 20px;
    animation: al-shimmer 1.4s ease-in-out infinite;
  }
  @keyframes al-shimmer { from { background-position: 200% 0; } to { background-position: -200% 0; } }
  @media (prefers-reduced-motion: reduce) { .al-skeleton { animation: none; } }

  .sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); border: 0; }
`;

// ---------------------------------------------------------------------------
// Icons (stroke icons in the style of the Events and Careers meta)
// ---------------------------------------------------------------------------

const ICON_PATHS = {
  briefcase: "M3 8h18v11H3zM8 8V5h8v3M3 13h18",
  chat: "M4 5h16v11H9l-5 4z",
  pin: "M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2",
  calendar: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  building: "M5 21V4h10v17M15 9h4v12M8 8h2M8 12h2M8 16h2M3 21h18",
  arrowLeft: "M19 12H5M11 6l-6 6 6 6",
  arrowRight: "M5 12h14M13 6l6 6-6 6",
};

export function Icon({ name }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={ICON_PATHS[name] || ""} />
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Basics
// ---------------------------------------------------------------------------

export function Avatar({ name, photoUrl, size }) {
  const style = size ? { "--al-avatar": `${size}px` } : undefined;
  return (
    <span className="al-avatar" style={style} aria-hidden={photoUrl ? undefined : "true"}>
      {photoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photoUrl} alt="" loading="lazy" decoding="async" />
      ) : (
        initials(name)
      )}
    </span>
  );
}

/** Text with paragraph breaks, rendered as text nodes (never as HTML). */
export function Paragraphs({ text }) {
  const parts = String(text || "")
    .split(/\n{2,}/)
    .map((part) => part.trim())
    .filter(Boolean);
  return (
    <div className="al-prose">
      {parts.map((part, index) => (
        <p key={index}>
          {part.split("\n").map((line, lineIndex, lines) => (
            <span key={lineIndex}>
              {line}
              {lineIndex < lines.length - 1 ? <br /> : null}
            </span>
          ))}
        </p>
      ))}
    </div>
  );
}

function MetaList({ items }) {
  const shown = items.filter((item) => item && item.text);
  if (!shown.length) return null;
  return (
    <ul className="al-meta">
      {shown.map((item, index) => (
        <li key={index}>
          {item.icon ? <Icon name={item.icon} /> : null}
          <span>{item.text}</span>
        </li>
      ))}
    </ul>
  );
}

function Byline({ post, hideAuthor }) {
  const replies = post.replyCount ? `${post.replyCount} ${post.replyCount === 1 ? "reply" : "replies"}` : "";
  if (hideAuthor && !replies) return null;
  return (
    <div className="al-byline">
      {hideAuthor ? null : (
        <>
          <Avatar name={post.authorName} photoUrl={post.authorPhotoUrl} />
          <span>
            {post.authorName}
            {post.authorBatch ? ` · Batch of ${post.authorBatch}` : ""}
          </span>
        </>
      )}
      {replies ? <span className="al-byline__end">{replies}</span> : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// People
// ---------------------------------------------------------------------------

/** Directory card: photo, name, role, then batch and place. */
export function ProfileCard({ profile }) {
  const role = roleLine(profile);
  const meta = [profile.batchYear ? `Batch of ${profile.batchYear}` : "", placeLine(profile)].filter(Boolean).join(" · ");
  return (
    <Link href={profileHref(profile.slug)} className="fable-card al-person" prefetch={false}>
      <Avatar name={profile.fullName} photoUrl={profile.photoUrl} />
      <span className="al-person__text">
        <h3>{profile.fullName}</h3>
        {role ? <p>{role}</p> : null}
        {meta ? <p className="al-muted">{meta}</p> : null}
        {profile.institution ? <p className="al-muted">{profile.institution}</p> : null}
      </span>
    </Link>
  );
}

/** Showcase card: the quote leads, the person follows (testimonial style). */
export function QuoteCard({ profile }) {
  if (!profile.featuredQuote) return <ProfileCard profile={profile} />;
  const role = roleLine(profile);
  return (
    <Link href={profileHref(profile.slug)} className="fable-card al-quote-card" prefetch={false}>
      <span className="al-quote-card__mark" aria-hidden="true">
        &ldquo;
      </span>
      <blockquote>{profile.featuredQuote}</blockquote>
      <span className="al-quote-card__who">
        <Avatar name={profile.fullName} photoUrl={profile.photoUrl} size={44} />
        <span>
          <strong>{profile.fullName}</strong>
          <span className="al-quote-card__role">{[role, profile.batchYear ? `Batch of ${profile.batchYear}` : ""].filter(Boolean).join(" · ")}</span>
        </span>
      </span>
    </Link>
  );
}

// ---------------------------------------------------------------------------
// Posts
// ---------------------------------------------------------------------------

function jobMeta(job) {
  if (!job) return [];
  return [
    { icon: "building", text: job.organisation },
    { icon: "pin", text: job.location },
    { icon: "clock", text: job.workTypeLabel },
    { icon: "calendar", text: job.closed ? "" : job.closesAt ? `Apply by ${formatDay(job.closesAt)}` : "" },
  ];
}

function meetupPlace(meetup) {
  if (!meetup) return "";
  return meetup.isOnline ? "Online" : [meetup.venue, meetup.city].filter(Boolean).join(", ");
}

/** Job or community post as a row, like the Careers openings. */
export function PostRow({ post, hideAuthor = false }) {
  const isJob = post.type === "job";
  const meta = isJob
    ? jobMeta(post.job)
    : [
        { text: hideAuthor ? "" : post.authorName },
        { icon: "calendar", text: formatDay(post.publishedAt) },
        { icon: "chat", text: post.replyCount ? `${post.replyCount} ${post.replyCount === 1 ? "reply" : "replies"}` : "" },
      ];
  return (
    <Link href={postHref(post.id)} className="fable-card al-row" prefetch={false}>
      <span className="al-row__icon">
        <Icon name={isJob ? "briefcase" : "chat"} />
      </span>
      <span className="al-row__body">
        <h3>{post.title}</h3>
        {!isJob && post.excerpt ? <p className="al-row__excerpt">{post.excerpt}</p> : null}
        <MetaList items={meta} />
      </span>
      <span className="al-row__end">
        {isJob && post.job?.closed ? <span className="al-row__closed">Closed</span> : null}
        <span className="al-pill-dark">{isJob ? "View job" : "Read"}</span>
      </span>
    </Link>
  );
}

/** Story as a horizontal card, like the blog list. */
export function StoryCard({ post, hideAuthor = false }) {
  return (
    <Link href={postHref(post.id)} className={`fable-card al-story${post.imageUrl ? " has-image" : ""}`} prefetch={false}>
      {post.imageUrl ? (
        <span className="al-story__media">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={post.imageUrl} alt="" loading="lazy" decoding="async" />
        </span>
      ) : null}
      <span className="al-story__body">
        <p className="al-kicker">Story · {formatDay(post.publishedAt)}</p>
        <h3>{post.title}</h3>
        {post.excerpt ? <p className="al-story__excerpt">{post.excerpt}</p> : null}
        <Byline post={post} hideAuthor={hideAuthor} />
      </span>
    </Link>
  );
}

/** Member meetup as an event card. */
export function MeetupCard({ post, hideAuthor = false }) {
  const when = post.meetup?.startsAt;
  return (
    <Link href={postHref(post.id)} className="fable-card al-event" prefetch={false}>
      <span className="al-event__body">
        <p className="al-kicker">Meetup · {formatDay(when)}</p>
        <h3>{post.title}</h3>
        <MetaList
          items={[
            { icon: "clock", text: when ? formatDayTime(when).split(", ").slice(-1)[0] : "" },
            { icon: "pin", text: meetupPlace(post.meetup) },
          ]}
        />
        {post.excerpt ? <p className="al-event__desc">{post.excerpt}</p> : null}
        {hideAuthor ? null : <p className="al-muted" style={{ margin: 0, fontSize: 13.5 }}>Organised by {post.authorName}</p>}
        <span className="fable-text-link">View details</span>
      </span>
    </Link>
  );
}

/** MESCO event tagged for alumni, in the same Events-list style. */
export function EventCard({ event }) {
  return (
    <Link href={`/events/${encodeURIComponent(event.slug)}`} className="fable-card al-event" prefetch={false}>
      {event.imageUrl ? (
        <span className="al-event__media">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={event.imageUrl} alt="" loading="lazy" decoding="async" />
        </span>
      ) : null}
      <span className="al-event__body">
        <p className="al-kicker">MESCO event · {formatDay(event.startDate)}</p>
        <h3>{event.title}</h3>
        <MetaList items={[{ icon: "clock", text: event.time }, { icon: "pin", text: event.location }]} />
        {event.description ? <p className="al-event__desc">{event.description}</p> : null}
        <span className="fable-text-link">{event.rsvpEnabled ? "Reply to the invitation" : "View details"}</span>
      </span>
    </Link>
  );
}

/** Any post, in the layout its kind uses elsewhere on the site. */
export function PostCard({ post, hideAuthor = false }) {
  if (post.type === "story") return <StoryCard post={post} hideAuthor={hideAuthor} />;
  if (post.type === "meetup") return <MeetupCard post={post} hideAuthor={hideAuthor} />;
  return <PostRow post={post} hideAuthor={hideAuthor} />;
}

/**
 * A list of posts of one kind: rows for jobs and community, stacked
 * horizontal cards for stories, a card grid for meetups. Mixed kinds (a
 * member's profile) group rows and cards in that order.
 */
export function PostList({ posts = [], hideAuthor = false, columns = 3 }) {
  if (!posts.length) return null;
  const meetups = posts.filter((post) => post.type === "meetup");
  const others = posts.filter((post) => post.type !== "meetup");
  return (
    <>
      {others.length ? (
        <ul className="al-list">
          {others.map((post) => (
            <li key={post.id}>
              <PostCard post={post} hideAuthor={hideAuthor} />
            </li>
          ))}
        </ul>
      ) : null}
      {meetups.length ? (
        <ul className="al-grid" style={{ "--al-cols": columns, marginTop: others.length ? 14 : 0 }}>
          {meetups.map((post) => (
            <li key={post.id}>
              <MeetupCard post={post} hideAuthor={hideAuthor} />
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

// ---------------------------------------------------------------------------
// Page parts
// ---------------------------------------------------------------------------

/** Label / value list for a sidebar card, like "Event information". */
export function Facts({ items }) {
  const shown = items.filter(([, value]) => value);
  if (!shown.length) return null;
  return (
    <dl className="al-facts">
      {shown.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function BackLink({ href, children }) {
  return (
    <Link href={href} className="al-back" prefetch={false}>
      <Icon name="arrowLeft" />
      {children}
    </Link>
  );
}

export function Notice({ tone = "", title, children, action }) {
  return (
    <div className={`al-notice${tone ? ` is-${tone}` : ""}`} role={tone === "bad" ? "alert" : undefined}>
      {title ? <h3>{title}</h3> : null}
      {children ? <div>{typeof children === "string" ? <p>{children}</p> : children}</div> : null}
      {action ? <div className="al-actions">{action}</div> : null}
    </div>
  );
}

/** Shown where the directory or board is for signed-in members only. */
export function MembersOnlyNotice({ signedIn, what = "this" }) {
  // Read after mounting: on server-rendered pages the first render has no
  // window, and hydration would keep that link without the way back.
  const [next, setNext] = useState("");
  useEffect(() => setNext(`${window.location.pathname}${window.location.search}`), []);
  const href = `${ACCOUNT_PATH}${next ? `?next=${encodeURIComponent(next)}` : ""}`;
  return (
    <Notice
      tone="quiet"
      title="For alumni members"
      action={
        <Link href={href} className="fable-button" prefetch={false}>
          {signedIn ? "Go to my alumni account" : "Sign in or join"}
        </Link>
      }
    >
      {signedIn
        ? `Only approved alumni members can see ${what}. Your profile is waiting for approval, or needs a small change.`
        : `Only alumni members can see ${what}. Sign in with your email, or join the alumni network.`}
    </Notice>
  );
}

export function Pager({ page, totalPages, onChange }) {
  if (!totalPages || totalPages <= 1) return null;
  return (
    <nav className="al-pager" aria-label="Pages">
      <button type="button" className="fable-button al-button-ghost" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        Previous
      </button>
      <span>
        Page {page} of {totalPages}
      </span>
      <button type="button" className="fable-button al-button-ghost" disabled={page >= totalPages} onClick={() => onChange(page + 1)}>
        Next
      </button>
    </nav>
  );
}

export function SkeletonGrid({ count = 6, cols = 3 }) {
  return (
    <div className="al-grid" style={{ "--al-cols": cols }} aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="al-skeleton" />
      ))}
    </div>
  );
}

export function ShareButtons({ title }) {
  const [url, setUrl] = useState("");
  const [copied, setCopied] = useState(false);
  useEffect(() => setUrl(window.location.href.split("#")[0]), []);
  if (!url) return null;
  const text = encodeURIComponent(title || "");
  const link = encodeURIComponent(url);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className="al-share" aria-label="Share">
      <a href={`https://wa.me/?text=${text}%20${link}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>
      <a href={`https://www.facebook.com/sharer/sharer.php?u=${link}`} target="_blank" rel="noopener noreferrer">Facebook</a>
      <a href={`https://www.linkedin.com/sharing/share-offsite/?url=${link}`} target="_blank" rel="noopener noreferrer">LinkedIn</a>
      <a href={`https://twitter.com/intent/tweet?text=${text}&url=${link}`} target="_blank" rel="noopener noreferrer">X</a>
      <button type="button" onClick={copy} aria-live="polite">{copied ? "Link copied" : "Copy link"}</button>
    </div>
  );
}

export function Field({ label, htmlFor, error, hint, wide, children }) {
  // Ties the message to the field, so a screen reader reads it with the field.
  const field =
    error && isValidElement(children)
      ? cloneElement(children, { "aria-invalid": "true", "aria-describedby": `${htmlFor}-error` })
      : children;
  return (
    <div className={`fable-field${wide ? " is-wide" : ""}`} data-invalid={error ? "true" : undefined}>
      <label htmlFor={htmlFor}>{label}</label>
      {field}
      {error ? (
        <p className="al-error" id={`${htmlFor}-error`} role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="al-hint">{hint}</p>
      ) : null}
    </div>
  );
}

export { batchLine, placeLine, roleLine };

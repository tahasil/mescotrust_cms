"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRightOutlined,
  AuditOutlined,
  BookOutlined,
  CalendarOutlined,
  CheckCircleFilled,
  CloudUploadOutlined,
  CommentOutlined,
  EditOutlined,
  ExclamationCircleOutlined,
  ExportOutlined,
  FileAddOutlined,
  FormOutlined,
  IdcardOutlined,
  MailOutlined,
  MessageOutlined,
  NotificationOutlined,
  ReadOutlined,
  SolutionOutlined,
  TeamOutlined,
  UserAddOutlined,
} from "@ant-design/icons";
import { useAdminAuth } from "@/components/admin/AdminAuthContext";
import styles from "./CommonDashboard.module.css";

const DASHBOARD_REFRESH_MS = 60 * 1000;
const TIME_ZONE = "Asia/Kolkata";

// One icon per kind of item, shared by "Needs your attention" and "New in the
// last 7 days" so the same inbox always looks the same.
const ITEM_ICONS = {
  comments: CommentOutlined,
  registrations: CalendarOutlined,
  contacts: MailOutlined,
  volunteers: TeamOutlined,
  feedback: MessageOutlined,
  careers: SolutionOutlined,
  internships: ReadOutlined,
  forms: FormOutlined,
  subscribers: NotificationOutlined,
  alumni: IdcardOutlined,
  "alumni-members": IdcardOutlined,
  "alumni-posts": IdcardOutlined,
  "alumni-replies": IdcardOutlined,
  "receipt-emails": ExclamationCircleOutlined,
  "blog-review": AuditOutlined,
  "event-review": AuditOutlined,
  "blog-changes": EditOutlined,
  "event-changes": EditOutlined,
};

const ACTION_ICONS = {
  "new-page": FileAddOutlined,
  "new-blog": EditOutlined,
  "new-event": CalendarOutlined,
  media: CloudUploadOutlined,
  documentation: BookOutlined,
  website: ExportOutlined,
};

// Money and people sit in the strip at the top; content counts in a list.
const KEY_NUMBERS = ["donations", "alumni", "subscribers", "users"];

const STATUS_TONE = {
  published: "good",
  approved: "good",
  draft: "muted",
  "pending review": "warn",
  "changes requested": "warn",
  rejected: "bad",
};

function formatNumber(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return "0";
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(numeric);
}

function formatInr(value) {
  const numeric = Number(value);
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Number.isFinite(numeric) ? numeric : 0);
}

const TODAY = new Intl.DateTimeFormat("en-IN", { timeZone: TIME_ZONE, weekday: "long", day: "numeric", month: "long" });
const EVENT_DAY = new Intl.DateTimeFormat("en-IN", { timeZone: TIME_ZONE, day: "2-digit" });
const EVENT_MONTH = new Intl.DateTimeFormat("en-IN", { timeZone: TIME_ZONE, month: "short" });
const EVENT_TIME = new Intl.DateTimeFormat("en-IN", { timeZone: TIME_ZONE, weekday: "short", hour: "numeric", minute: "2-digit", hour12: true });

/** "12 yes · 3 maybe · 30 of 50 seats", or "8 registrations". */
function replySummary(event) {
  const replies = event.replies;
  if (!replies) return "";
  if (!replies.total) return event.rsvp ? "No replies yet" : "No registrations yet";
  if (!event.rsvp) return `${replies.total} ${replies.total === 1 ? "registration" : "registrations"}`;
  const parts = [`${replies.yes} yes`];
  if (replies.maybe) parts.push(`${replies.maybe} maybe`);
  if (replies.no) parts.push(`${replies.no} no`);
  if (event.capacity) parts.push(`${replies.yes + replies.maybe} of ${event.capacity} seats`);
  return parts.join(" · ");
}

function formatRelative(value) {
  if (!value) return "just now";
  const target = new Date(value).getTime();
  if (!Number.isFinite(target)) return "just now";
  const minutes = Math.floor((Date.now() - target) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;
  const days = Math.floor(hours / 24);
  return `${days} ${days === 1 ? "day" : "days"} ago`;
}

function getGreeting(userName) {
  const name = String(userName || "").trim();
  return name && !name.includes("@") ? `Hello, ${name}` : "Hello";
}

function initials(name) {
  const words = String(name || "").trim().split(/\s+/).filter(Boolean);
  return ((words[0]?.[0] || "") + (words.length > 1 ? words[words.length - 1][0] : "")).toUpperCase() || "?";
}

function ItemIcon({ kind }) {
  const Icon = ITEM_ICONS[kind] || UserAddOutlined;
  return (
    <span className={`${styles.itemIcon} ${kind === "receipt-emails" ? styles.itemIconAlert : ""}`} aria-hidden="true">
      <Icon />
    </span>
  );
}

function PanelHead({ id, title, href, linkLabel }) {
  return (
    <div className={styles.panelHead}>
      <h3 id={id} className={styles.panelTitle}>
        {title}
      </h3>
      {href ? (
        <Link href={href} className={styles.panelLink}>
          {linkLabel}
          <ArrowRightOutlined aria-hidden="true" />
        </Link>
      ) : null}
    </div>
  );
}

export default function CommonDashboard({ data }) {
  const { userName } = useAdminAuth();
  const [safeData, setSafeData] = useState(data || {});
  const [syncTick, setSyncTick] = useState(0);

  useEffect(() => {
    setSafeData(data || {});
  }, [data]);

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      setSyncTick((value) => value + 1);
    }, 30 * 1000);
    return () => window.clearInterval(intervalId);
  }, []);

  useEffect(() => {
    let active = true;
    let timerId = 0;
    let fetching = false;

    function scheduleNext() {
      if (!active) return;
      timerId = window.setTimeout(refreshDashboard, DASHBOARD_REFRESH_MS);
    }

    async function refreshDashboard(force = false) {
      if (!active || fetching) return;
      if (!force && document.visibilityState === "hidden") {
        scheduleNext();
        return;
      }

      fetching = true;
      try {
        const res = await fetch("/api/admin/dashboard", {
          method: "GET",
          cache: "no-store",
          headers: { accept: "application/json" },
        });
        if (!res.ok) return;
        const payload = await res.json();
        if (active && payload?.data) {
          setSafeData(payload.data);
        }
      } catch {
        // Ignore polling errors to keep UI stable with last successful payload.
      } finally {
        fetching = false;
        scheduleNext();
      }
    }

    function handleVisibilityChange() {
      if (document.visibilityState !== "visible") return;
      if (timerId) window.clearTimeout(timerId);
      refreshDashboard(true);
    }

    scheduleNext();
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      active = false;
      if (timerId) window.clearTimeout(timerId);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  const attention = safeData.attention || [];
  const actions = safeData.actions || [];
  const summary = safeData.summary || [];
  const recentUpdates = safeData.recentUpdates || [];
  const donations = Array.isArray(safeData.donations) ? safeData.donations : null;
  const events = Array.isArray(safeData.events) ? safeData.events : null;
  const newThisWeek = safeData.newThisWeek || [];
  const newThisWeekItems = newThisWeek.filter((item) => item.count > 0);
  const keyNumbers = summary.filter((tile) => KEY_NUMBERS.includes(tile.key));
  const contentCounts = summary.filter((tile) => !KEY_NUMBERS.includes(tile.key));
  const attentionTotal = attention.reduce((sum, item) => sum + (Number(item.count) || 0), 0);

  const updatedLabel = useMemo(() => {
    void syncTick;
    return `Updated ${formatRelative(safeData?.generatedAt)}`;
  }, [safeData?.generatedAt, syncTick]);

  const today = useMemo(() => {
    const date = safeData?.generatedAt ? new Date(safeData.generatedAt) : null;
    return date && !Number.isNaN(date.getTime()) ? TODAY.format(date) : "";
  }, [safeData?.generatedAt]);

  return (
    <div className={styles.dashboard}>
      <header className={styles.header}>
        <div className={styles.headerText}>
          {today ? <p className={styles.eyebrow}>{today}</p> : null}
          <h2 className={styles.greeting}>{getGreeting(userName)}</h2>
          <p className={styles.subtitle}>
            {attention.length
              ? `${formatNumber(attentionTotal)} ${attentionTotal === 1 ? "thing needs" : "things need"} you today.`
              : "Nothing needs you right now."}
          </p>
        </div>
        <p className={styles.updated} aria-live="polite">
          {safeData?.dbConnected === false ? "Can't reach the database" : updatedLabel}
        </p>
      </header>

      {actions.length ? (
        <nav aria-label="Quick actions" className={styles.actionBar}>
          {actions.map((action) => {
            const Icon = ACTION_ICONS[action.key] || ArrowRightOutlined;
            return action.external ? (
              <a key={action.key} href={action.href} target="_blank" rel="noopener noreferrer" className={styles.actionChip}>
                <Icon aria-hidden="true" />
                {action.label}
              </a>
            ) : (
              <Link key={action.key} href={action.href} className={styles.actionChip}>
                <Icon aria-hidden="true" />
                {action.label}
              </Link>
            );
          })}
        </nav>
      ) : null}

      {keyNumbers.length ? (
        <section aria-label="Key numbers" className={styles.stats}>
          {keyNumbers.map((tile) => (
            <Link
              key={tile.key}
              href={tile.href}
              className={`${styles.summaryTile} ${tile.format === "inr" ? styles.summaryTileLead : ""}`}
            >
              <span className={styles.statLabel}>{tile.label}</span>
              <span className={styles.statValue}>
                {tile.format === "inr" ? formatInr(tile.value) : formatNumber(tile.value)}
              </span>
              <span className={styles.statDetail}>{tile.detail}</span>
            </Link>
          ))}
        </section>
      ) : null}

      <div className={styles.columns}>
        <div className={styles.column}>
          <section className={styles.panel} data-slot="attention" aria-labelledby="dashboard-attention">
            <PanelHead id="dashboard-attention" title="Needs your attention" />
            {attention.length ? (
              <ul className={styles.list}>
                {attention.map((item) => (
                  <li key={item.key}>
                    <Link href={item.href} className={styles.attentionRow}>
                      <ItemIcon kind={item.key} />
                      <span className={styles.rowLabel}>{item.label}</span>
                      <span className={styles.countPill}>{formatNumber(item.count)}</span>
                      <ArrowRightOutlined className={styles.rowArrow} aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className={styles.allClear}>
                <CheckCircleFilled aria-hidden="true" />
                <span>
                  <strong>You&apos;re all caught up.</strong> New messages, applications and approvals will show here.
                </span>
              </p>
            )}
          </section>

          {donations ? (
            <section className={styles.panel} data-slot="donations" aria-labelledby="dashboard-donations">
              <PanelHead id="dashboard-donations" title="Latest donations" href="/admin/donations" linkLabel="All donations" />
              {donations.length ? (
                <ul className={styles.list}>
                  {donations.map((item) => (
                    <li key={item.id}>
                      <Link href={item.href} className={styles.recentRow}>
                        <span className={styles.avatar} aria-hidden="true">
                          {initials(item.donor)}
                        </span>
                        <span className={styles.rowMain}>
                          <span className={styles.rowTitle}>{item.donor}</span>
                          <span className={styles.rowSub}>{item.for}</span>
                        </span>
                        <span className={styles.rowEnd}>
                          <span className={styles.amount}>{formatInr(item.amount)}</span>
                          <span className={styles.rowSub}>{formatRelative(item.at)}</span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={styles.emptyText}>No successful donations yet. They show here as soon as a payment goes through.</p>
              )}
            </section>
          ) : null}

          <section className={styles.panel} data-slot="recent" aria-labelledby="dashboard-recent">
            <PanelHead id="dashboard-recent" title="Recent changes" />
            {recentUpdates.length ? (
              <ul className={styles.list}>
                {recentUpdates.map((item) => {
                  const tone = STATUS_TONE[String(item.status || "").toLowerCase()] || "muted";
                  const content = (
                    <>
                      <span className={styles.rowMain}>
                        <span className={styles.rowTitle}>{item.title}</span>
                        <span className={styles.rowSub}>
                          {item.type} · {formatRelative(item.updatedAt)}
                        </span>
                      </span>
                      <span className={`${styles.status} ${styles[`status_${tone}`]}`}>{item.status}</span>
                    </>
                  );
                  return (
                    <li key={item.id}>
                      {item.href ? (
                        <Link href={item.href} className={styles.recentRow}>
                          {content}
                        </Link>
                      ) : (
                        <span className={styles.recentRow}>{content}</span>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className={styles.emptyText}>Nothing has changed recently.</p>
            )}
          </section>
        </div>

        <div className={styles.column}>
          {events ? (
            <section className={styles.panel} data-slot="events" aria-labelledby="dashboard-events">
              <PanelHead id="dashboard-events" title="Upcoming events" href="/admin/events" linkLabel="All events" />
              {events.length ? (
                <ul className={styles.list}>
                  {events.map((event) => {
                    const start = event.startDate ? new Date(event.startDate) : null;
                    const summaryText = replySummary(event);
                    return (
                      <li key={event.id} className={styles.eventRow}>
                        {start ? (
                          <span className={styles.dateBadge} aria-hidden="true">
                            <span className={styles.dateMonth}>{EVENT_MONTH.format(start)}</span>
                            <span className={styles.dateDay}>{EVENT_DAY.format(start)}</span>
                          </span>
                        ) : null}
                        <span className={styles.rowMain}>
                          {event.href ? (
                            <Link href={event.href} className={styles.eventTitle}>
                              {event.title}
                            </Link>
                          ) : (
                            <span className={styles.eventTitle}>{event.title}</span>
                          )}
                          <span className={styles.rowSub}>
                            {[start ? EVENT_TIME.format(start) : "", event.location].filter(Boolean).join(" · ")}
                          </span>
                          {summaryText ? (
                            event.repliesHref ? (
                              <Link href={event.repliesHref} className={styles.replyLink}>
                                {summaryText}
                              </Link>
                            ) : (
                              <span className={styles.rowSub}>{summaryText}</span>
                            )
                          ) : null}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className={styles.emptyText}>No upcoming events are published. Add one from Events.</p>
              )}
            </section>
          ) : null}

          {newThisWeek.length ? (
            <section className={styles.panel} data-slot="week" aria-labelledby="dashboard-week">
              <PanelHead id="dashboard-week" title="New in the last 7 days" />
              {newThisWeekItems.length ? (
                <ul className={styles.list}>
                  {newThisWeekItems.map((item) => (
                    <li key={item.key}>
                      <Link href={item.href} className={styles.weekRow}>
                        <ItemIcon kind={item.key} />
                        <span className={styles.rowLabel}>{item.label}</span>
                        <span className={styles.weekCount}>{formatNumber(item.count)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={styles.emptyText}>Nothing new has come in.</p>
              )}
            </section>
          ) : null}

          {contentCounts.length ? (
            <section className={styles.panel} data-slot="content" aria-labelledby="dashboard-content">
              <PanelHead id="dashboard-content" title="Website content" />
              <ul className={styles.list}>
                {contentCounts.map((tile) => (
                  <li key={tile.key}>
                    <Link href={tile.href} className={styles.contentRow}>
                      <span className={styles.rowLabel}>{tile.label}</span>
                      <span className={styles.contentDetail}>{tile.detail}</span>
                      <span className={styles.contentValue}>{formatNumber(tile.value)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      </div>
    </div>
  );
}

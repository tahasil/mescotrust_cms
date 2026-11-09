"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRightOutlined,
  CheckCircleOutlined,
  ExportOutlined,
} from "@ant-design/icons";
import { useAdminAuth } from "@/components/admin/AdminAuthContext";
import styles from "./CommonDashboard.module.css";

const DASHBOARD_REFRESH_MS = 60 * 1000;

function formatNumber(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return "0";
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(numeric);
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

  const updatedLabel = useMemo(() => {
    void syncTick;
    return `Updated ${formatRelative(safeData?.generatedAt)}`;
  }, [safeData?.generatedAt, syncTick]);

  return (
    <div className={styles.dashboard}>
      <header className={styles.header}>
        <div>
          <h2 className={styles.greeting}>{getGreeting(userName)}</h2>
          <p className={styles.subtitle}>
            {attention.length
              ? "Here's what needs you today."
              : "Nothing needs you right now."}
          </p>
        </div>
        <p className={styles.updated}>
          {safeData?.dbConnected === false ? "Can't reach the database" : updatedLabel}
        </p>
      </header>

      <div className={styles.topGrid}>
        <section className={styles.card} aria-labelledby="dashboard-attention">
          <h3 id="dashboard-attention" className={styles.cardTitle}>
            Needs your attention
          </h3>
          {attention.length ? (
            <ul className={styles.attentionList}>
              {attention.map((item) => (
                <li key={item.key}>
                  <Link href={item.href} className={styles.attentionRow}>
                    <span className={styles.attentionCount}>{formatNumber(item.count)}</span>
                    <span className={styles.attentionLabel}>{item.label}</span>
                    <ArrowRightOutlined className={styles.rowArrow} aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className={styles.allClear}>
              <CheckCircleOutlined aria-hidden="true" />
              You&apos;re all caught up.
            </p>
          )}
        </section>

        <section className={styles.card} aria-labelledby="dashboard-actions">
          <h3 id="dashboard-actions" className={styles.cardTitle}>
            Quick actions
          </h3>
          <ul className={styles.actionList}>
            {actions.map((action) => (
              <li key={action.key}>
                {action.external ? (
                  <a href={action.href} target="_blank" rel="noopener noreferrer" className={styles.actionLink}>
                    {action.label}
                    <ExportOutlined aria-hidden="true" />
                  </a>
                ) : (
                  <Link href={action.href} className={styles.actionLink}>
                    {action.label}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </section>
      </div>

      {summary.length ? (
        <section aria-label="Website summary" className={styles.summaryGrid}>
          {summary.map((tile) => (
            <Link key={tile.key} href={tile.href} className={styles.summaryTile}>
              <span className={styles.summaryLabel}>{tile.label}</span>
              <span className={styles.summaryValue}>{formatNumber(tile.value)}</span>
              <span className={styles.summaryDetail}>{tile.detail}</span>
            </Link>
          ))}
        </section>
      ) : null}

      <section className={styles.card} aria-labelledby="dashboard-recent">
        <h3 id="dashboard-recent" className={styles.cardTitle}>
          Recent changes
        </h3>
        {recentUpdates.length ? (
          <ul className={styles.recentList}>
            {recentUpdates.map((item) => {
              const content = (
                <>
                  <span className={styles.recentTitle}>{item.title}</span>
                  <span className={styles.recentMeta}>
                    {item.type} · {item.status} · {formatRelative(item.updatedAt)}
                  </span>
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
  );
}

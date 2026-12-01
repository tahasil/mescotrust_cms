"use client";

// Global admin search (BRD-23 / T3-22): a search box in the admin header plus
// Ctrl+K / Cmd+K, opening a command-palette style pop-up. Results come from
// GET /api/admin/search, which only returns what the signed-in person may open.

import InlineStyle from "@/components/common/InlineStyle";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, Empty, Input, Modal, Spin, Tag, Tooltip, Typography } from "antd";
import {
  ArrowRightOutlined,
  CalendarOutlined,
  ClockCircleOutlined,
  CloseOutlined,
  EditOutlined,
  ExportOutlined,
  FileAddOutlined,
  SearchOutlined,
} from "@ant-design/icons";
import { clearStoredAdminFilters } from "@/lib/adminSearchState";
import { getPermissionForAdminPage } from "@/lib/rbac/catalog";
import { hasPermissionKey } from "@/lib/rbac/permissionUtils";

const RECENT_STORAGE_KEY = "mesco-admin-global-search-recent";
const RECENT_LIMIT = 6;
const DEBOUNCE_MS = 250;
const MAX_QUERY_LENGTH = 80;

// Shown before anything is typed. Each one is checked with the same rule the
// admin layout uses before opening the screen, so nobody sees an action their
// role can't open. "View the website" needs no permission.
const COMMON_ACTIONS = [
  { key: "new-page", label: "Add a new page", href: "/admin/pages/new", Icon: FileAddOutlined },
  { key: "new-post", label: "Add a blog post", href: "/admin/blogs/new", Icon: EditOutlined },
  { key: "new-event", label: "Add an event", href: "/admin/events/new", Icon: CalendarOutlined },
  { key: "view-site", label: "View the website", href: "/", external: true, Icon: ExportOutlined },
];

const STATUS_COLORS = {
  published: "green",
  active: "green",
  approved: "cyan",
  pending_review: "gold",
  changes_requested: "orange",
  rejected: "red",
  draft: "default",
  inactive: "default",
  archived: "default",
  // Donation payment states
  success: "green",
  pending: "gold",
  failed: "red",
  cancelled: "default",
  aborted: "default",
};

function readRecent() {
  try {
    const raw = window.localStorage.getItem(RECENT_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === "string").slice(0, RECENT_LIMIT) : [];
  } catch {
    return [];
  }
}

function writeRecent(list) {
  try {
    window.localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(list.slice(0, RECENT_LIMIT)));
  } catch {}
}

function isMacPlatform() {
  if (typeof navigator === "undefined") return false;
  return /mac|iphone|ipad/i.test(navigator.userAgentData?.platform || navigator.platform || "");
}

function Highlight({ text, query }) {
  const value = String(text || "");
  const needle = String(query || "").trim().toLowerCase();
  const at = needle ? value.toLowerCase().indexOf(needle) : -1;
  if (at < 0) return value;
  return (
    <>
      {value.slice(0, at)}
      <mark className="admin-gsearch-mark">{value.slice(at, at + needle.length)}</mark>
      {value.slice(at + needle.length)}
    </>
  );
}

function statusLabel(status) {
  if (status === "success") return "paid";
  return String(status || "").replace(/_/g, " ");
}

export default function AdminGlobalSearch({
  compact = false,
  textColor = "rgba(0,0,0,0.65)",
  borderColor = "rgba(0,0,0,0.12)",
  permissionKeys = [],
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [results, setResults] = useState({ query: "", groups: [] });
  const [recent, setRecent] = useState([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isMac, setIsMac] = useState(false);
  const inputRef = useRef(null);
  const listRef = useRef(null);

  const trimmedQuery = query.trim();

  const actions = useMemo(
    () =>
      COMMON_ACTIONS.filter((action) => {
        if (action.external) return true;
        const required = getPermissionForAdminPage(action.href);
        return !required || hasPermissionKey(permissionKeys, required);
      }),
    [permissionKeys],
  );

  useEffect(() => {
    setIsMac(isMacPlatform());
  }, []);

  // Ctrl+K / Cmd+K anywhere in the admin. Rich text editors keep their own
  // Ctrl+K (insert link), so the shortcut is left alone inside them.
  useEffect(() => {
    const onKeyDown = (event) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
      if (String(event.key || "").toLowerCase() !== "k") return;
      if (event.target?.isContentEditable) return;
      event.preventDefault();
      setOpen((value) => !value);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (open) {
      setRecent(readRecent());
      setActiveIndex(0);
      const id = window.setTimeout(() => inputRef.current?.focus?.({ cursor: "all" }), 60);
      return () => window.clearTimeout(id);
    }
    return undefined;
  }, [open]);

  // Debounced fetch; a newer keystroke cancels the older request.
  useEffect(() => {
    if (!open) return undefined;
    if (!trimmedQuery) {
      setResults({ query: "", groups: [] });
      setLoading(false);
      setError("");
      return undefined;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError("");
      try {
        const res = await fetch(`/api/admin/search?q=${encodeURIComponent(trimmedQuery)}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const data = await res.json().catch(() => ({}));
        if (controller.signal.aborted) return;
        if (!res.ok) {
          setError(data?.error || "Search failed. Please try again.");
          setResults({ query: trimmedQuery, groups: Array.isArray(data?.groups) ? data.groups : [] });
        } else {
          setResults({ query: trimmedQuery, groups: Array.isArray(data?.groups) ? data.groups : [] });
        }
        setActiveIndex(0);
      } catch (err) {
        if (err?.name !== "AbortError") setError("Search failed. Please check your connection.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, DEBOUNCE_MS);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [open, trimmedQuery]);

  // One flat list drives keyboard navigation across groups.
  const selectable = useMemo(() => {
    if (!trimmedQuery) {
      return [
        ...actions.map((action) => ({
          kind: "action",
          key: `action:${action.key}`,
          action,
          href: action.href,
          external: Boolean(action.external),
        })),
        ...recent.map((text) => ({ kind: "recent", key: `recent:${text}`, text })),
      ];
    }
    const rows = [];
    for (const group of results.groups) {
      for (const item of group.items || []) {
        rows.push({ kind: "result", key: `${group.key}:${item.id}`, group, item, href: item.href });
      }
      if (group.moreHref) {
        rows.push({ kind: "more", key: `${group.key}:more`, group, href: group.moreHref });
      }
    }
    return rows;
  }, [trimmedQuery, actions, recent, results.groups]);

  useEffect(() => {
    if (activeIndex >= selectable.length) setActiveIndex(selectable.length > 0 ? selectable.length - 1 : 0);
  }, [activeIndex, selectable.length]);

  useEffect(() => {
    const node = listRef.current?.querySelector?.(`[data-gsearch-index="${activeIndex}"]`);
    node?.scrollIntoView?.({ block: "nearest" });
  }, [activeIndex]);

  const close = useCallback(() => setOpen(false), []);

  const rememberQuery = useCallback((text) => {
    const value = String(text || "").trim();
    if (!value) return;
    const next = [value, ...readRecent().filter((item) => item.toLowerCase() !== value.toLowerCase())];
    writeRecent(next);
    setRecent(next.slice(0, RECENT_LIMIT));
  }, []);

  const clearRecent = useCallback(() => {
    writeRecent([]);
    setRecent([]);
  }, []);

  const removeRecent = useCallback((text) => {
    const next = readRecent().filter((item) => item !== text);
    writeRecent(next);
    setRecent(next);
  }, []);

  const goTo = useCallback(
    (href) => {
      if (!href) return;
      rememberQuery(trimmedQuery);
      clearStoredAdminFilters();
      setOpen(false);
      setQuery("");
      router.push(href);
    },
    [rememberQuery, router, trimmedQuery],
  );

  const activate = useCallback(
    (row) => {
      if (!row) return;
      if (row.kind === "recent") {
        setQuery(row.text);
        setActiveIndex(0);
        inputRef.current?.focus?.();
        return;
      }
      if (row.external) {
        window.open(row.href, "_blank", "noopener,noreferrer");
        setOpen(false);
        return;
      }
      goTo(row.href);
    },
    [goTo],
  );

  const onInputKeyDown = (event) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (selectable.length > 0) setActiveIndex((index) => (index + 1) % selectable.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (selectable.length > 0) setActiveIndex((index) => (index - 1 + selectable.length) % selectable.length);
    } else if (event.key === "Enter") {
      if (event.nativeEvent?.isComposing) return;
      event.preventDefault();
      activate(selectable[activeIndex]);
    }
  };

  // Plain clicks go through goTo (closes the pop-up, remembers the query);
  // Ctrl/Cmd/middle clicks keep the browser's open-in-new-tab behaviour.
  const onResultClick = (event, row) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    goTo(row.href);
  };

  const shortcutLabel = isMac ? "⌘ K" : "Ctrl K";
  const showingStale = Boolean(trimmedQuery) && results.query !== trimmedQuery;
  const hasResults = results.groups.some((group) => (group.items || []).length > 0);

  let rowIndex = -1;
  const renderRow = (row, content) => {
    rowIndex += 1;
    const index = rowIndex;
    const active = index === activeIndex;
    const common = {
      id: `admin-gsearch-option-${index}`,
      role: "option",
      "aria-selected": active,
      "data-gsearch-index": index,
      className: `admin-gsearch-row${active ? " active" : ""}`,
      onMouseMove: () => {
        if (!active) setActiveIndex(index);
      },
    };
    if (row.external) {
      return (
        <a
          key={row.key}
          {...common}
          href={row.href}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => setOpen(false)}
        >
          {content}
        </a>
      );
    }
    if (row.href) {
      return (
        <Link key={row.key} {...common} href={row.href} prefetch={false} onClick={(event) => onResultClick(event, row)}>
          {content}
        </Link>
      );
    }
    return (
      <div key={row.key} {...common} onClick={() => activate(row)}>
        {content}
      </div>
    );
  };

  let body;
  if (!trimmedQuery) {
    const actionRows = selectable.filter((row) => row.kind === "action");
    const recentRows = selectable.filter((row) => row.kind === "recent");
    body = (
      <>
        {actionRows.length > 0 ? (
          <div className="admin-gsearch-group" role="group" aria-label="Common actions">
            <div className="admin-gsearch-group-head">
              <span>Common actions</span>
            </div>
            {actionRows.map((row) => {
              const { Icon } = row.action;
              return renderRow(
                row,
                <>
                  <Icon className="admin-gsearch-icon" />
                  <span className="admin-gsearch-title">{row.action.label}</span>
                  {row.external ? <span className="admin-gsearch-subtitle">Opens in a new tab</span> : null}
                  <ArrowRightOutlined className="admin-gsearch-enter" />
                </>,
              );
            })}
          </div>
        ) : null}
        {recentRows.length > 0 ? (
          <div className="admin-gsearch-group" role="group" aria-label="Recent searches">
            <div className="admin-gsearch-group-head">
              <span>Recent searches</span>
              <Typography.Link onClick={clearRecent} style={{ fontSize: 12 }}>
                Clear
              </Typography.Link>
            </div>
            {recentRows.map((row) =>
              renderRow(
                row,
                <>
                  <ClockCircleOutlined className="admin-gsearch-icon" />
                  <span className="admin-gsearch-title">{row.text}</span>
                  <Tooltip title="Remove from recent searches">
                    <Button
                      type="text"
                      size="small"
                      aria-label={`Remove ${row.text} from recent searches`}
                      icon={<CloseOutlined style={{ fontSize: 11 }} />}
                      onClick={(event) => {
                        event.stopPropagation();
                        event.preventDefault();
                        removeRecent(row.text);
                      }}
                    />
                  </Tooltip>
                </>,
              ),
            )}
          </div>
        ) : (
          <div className="admin-gsearch-hint">
            Search admin screens, pages, blogs, events, forms, menus, FAQs, team, testimonials, galleries and media.
            You only see what your role can open.
          </div>
        )}
      </>
    );
  } else if (!hasResults && (loading || showingStale)) {
    body = (
      <div className="admin-gsearch-state">
        <Spin size="small" /> <span style={{ marginLeft: 8 }}>Searching…</span>
      </div>
    );
  } else if (!hasResults) {
    body = (
      <div className="admin-gsearch-state">
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={
            error ? (
              error
            ) : (
              <>
                No matches for <strong>{trimmedQuery}</strong>
                {trimmedQuery.length < 2 ? ". Type at least 2 letters to search content." : "."}
              </>
            )
          }
        />
      </div>
    );
  } else {
    body = (
      <>
        {error ? <div className="admin-gsearch-error">{error}</div> : null}
        {results.groups.map((group) => (
          <div className="admin-gsearch-group" key={group.key} role="group" aria-label={group.label}>
            <div className="admin-gsearch-group-head">
              <span>{group.label}</span>
            </div>
            {(group.items || []).map((item) =>
              renderRow(
                { kind: "result", key: `${group.key}:${item.id}`, href: item.href },
                <>
                  <span className="admin-gsearch-text">
                    <span className="admin-gsearch-title">
                      <Highlight text={item.title} query={results.query} />
                    </span>
                    {item.subtitle ? (
                      <span className="admin-gsearch-subtitle">
                        <Highlight text={item.subtitle} query={results.query} />
                      </span>
                    ) : null}
                  </span>
                  {item.status ? (
                    <Tag color={STATUS_COLORS[item.status] || "default"} className="admin-gsearch-tag">
                      {statusLabel(item.status)}
                    </Tag>
                  ) : null}
                  <ArrowRightOutlined className="admin-gsearch-enter" />
                </>,
              ),
            )}
            {group.moreHref
              ? renderRow(
                  { kind: "more", key: `${group.key}:more`, href: group.moreHref },
                  <span className="admin-gsearch-more">Show all matches in {group.label}</span>,
                )
              : null}
          </div>
        ))}
      </>
    );
  }

  return (
    <>
      <InlineStyle cssText={`
        .admin-gsearch-trigger {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          width: 260px;
          max-width: 34vw;
          height: 34px;
          padding: 0 8px 0 12px;
          border: 1px solid ${borderColor};
          border-radius: 8px;
          background: rgba(0,0,0,0.02);
          color: ${textColor};
          cursor: pointer;
          font-size: 14px;
          transition: border-color 0.2s ease, background 0.2s ease;
        }
        .admin-gsearch-trigger:hover,
        .admin-gsearch-trigger:focus-visible {
          border-color: #1677ff;
          background: #fff;
          outline: none;
        }
        .admin-gsearch-trigger .label {
          flex: 1;
          text-align: left;
          opacity: 0.7;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .admin-gsearch-kbd {
          font-size: 11px;
          line-height: 18px;
          padding: 0 6px;
          border: 1px solid rgba(0,0,0,0.15);
          border-bottom-width: 2px;
          border-radius: 4px;
          background: #fff;
          color: rgba(0,0,0,0.55);
          white-space: nowrap;
        }
        .admin-gsearch-modal .ant-modal-content { padding: 0; overflow: hidden; }
        .admin-gsearch-input { padding: 12px 12px 10px; border-bottom: 1px solid rgba(0,0,0,0.06); }
        .admin-gsearch-list {
          max-height: min(60vh, 520px);
          overflow-y: auto;
          padding: 6px 6px 10px;
        }
        .admin-gsearch-group + .admin-gsearch-group { margin-top: 6px; }
        .admin-gsearch-group-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 8px 10px 4px;
          font-size: 12px;
          font-weight: 600;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          color: rgba(0,0,0,0.45);
        }
        .admin-gsearch-row {
          display: flex;
          align-items: center;
          gap: 10px;
          min-height: 40px;
          padding: 6px 10px;
          border-radius: 6px;
          color: rgba(0,0,0,0.85);
          text-decoration: none;
          cursor: pointer;
        }
        .admin-gsearch-row:hover { color: rgba(0,0,0,0.88); }
        .admin-gsearch-row.active { background: #e6f4ff; }
        .admin-gsearch-text { flex: 1; min-width: 0; display: flex; flex-direction: column; }
        .admin-gsearch-title {
          flex: 1;
          min-width: 0;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .admin-gsearch-subtitle {
          font-size: 12px;
          color: rgba(0,0,0,0.45);
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .admin-gsearch-tag { margin-inline-end: 0; text-transform: capitalize; flex-shrink: 0; }
        .admin-gsearch-icon { color: rgba(0,0,0,0.35); }
        .admin-gsearch-enter { color: rgba(0,0,0,0.25); font-size: 12px; visibility: hidden; flex-shrink: 0; }
        .admin-gsearch-row.active .admin-gsearch-enter { visibility: visible; color: #1677ff; }
        .admin-gsearch-more { color: #1677ff; font-size: 13px; }
        .admin-gsearch-mark { background: #fff1b8; color: inherit; padding: 0; border-radius: 2px; }
        .admin-gsearch-hint, .admin-gsearch-state {
          padding: 24px 16px;
          color: rgba(0,0,0,0.5);
          text-align: center;
          font-size: 13px;
        }
        .admin-gsearch-error { padding: 6px 10px; color: #cf1322; font-size: 12px; }
        .admin-gsearch-footer {
          display: flex;
          flex-wrap: wrap;
          gap: 4px 14px;
          padding: 8px 14px;
          border-top: 1px solid rgba(0,0,0,0.06);
          font-size: 12px;
          color: rgba(0,0,0,0.45);
        }
        @media (max-width: 575px) {
          .admin-gsearch-footer { display: none; }
          .admin-gsearch-list { max-height: calc(100vh - 140px); }
        }
      `} />

      {compact ? (
        <Tooltip title={`Search admin (${shortcutLabel})`}>
          <Button
            type="text"
            aria-label="Search admin"
            icon={<SearchOutlined style={{ fontSize: 18, color: textColor }} />}
            onClick={() => setOpen(true)}
          />
        </Tooltip>
      ) : (
        <button
          type="button"
          className="admin-gsearch-trigger"
          onClick={() => setOpen(true)}
          aria-label={`Search admin (${shortcutLabel})`}
        >
          <SearchOutlined />
          <span className="label">Search admin…</span>
          <span className="admin-gsearch-kbd">{shortcutLabel}</span>
        </button>
      )}

      <Modal
        open={open}
        onCancel={close}
        footer={null}
        closable={false}
        width={640}
        style={{ top: compact ? 12 : 72, maxWidth: "calc(100vw - 24px)" }}
        className="admin-gsearch-modal"
        afterClose={() => {
          setQuery("");
          setResults({ query: "", groups: [] });
          setError("");
        }}
      >
        <div className="admin-gsearch-input">
          <Input
            ref={inputRef}
            size="large"
            allowClear
            prefix={loading ? <Spin size="small" /> : <SearchOutlined style={{ color: "rgba(0,0,0,0.35)" }} />}
            placeholder="Type a page, donor name, menu item or action…"
            value={query}
            maxLength={MAX_QUERY_LENGTH}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onInputKeyDown}
            role="combobox"
            aria-expanded={selectable.length > 0}
            aria-controls="admin-gsearch-listbox"
            aria-activedescendant={selectable.length > 0 ? `admin-gsearch-option-${activeIndex}` : undefined}
            aria-autocomplete="list"
            variant="borderless"
          />
        </div>
        <div className="admin-gsearch-list" id="admin-gsearch-listbox" role="listbox" ref={listRef}>
          {body}
        </div>
        <div className="admin-gsearch-footer">
          <span>
            <span className="admin-gsearch-kbd">↑</span> <span className="admin-gsearch-kbd">↓</span> to move
          </span>
          <span>
            <span className="admin-gsearch-kbd">Enter</span> to open
          </span>
          <span>
            <span className="admin-gsearch-kbd">Esc</span> to close
          </span>
          <span>
            <span className="admin-gsearch-kbd">{shortcutLabel}</span> opens search anywhere
          </span>
        </div>
      </Modal>
    </>
  );
}

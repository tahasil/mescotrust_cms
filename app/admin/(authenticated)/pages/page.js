"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Table,
  Button,
  Space,
  message,
  Modal,
  Input,
  Select,
  Tag,
  Tabs,
  Tooltip,
  Checkbox,
  Segmented,
  Empty,
  Alert,
  Typography,
} from "antd";
import {
  PlusOutlined,
  EditOutlined,
  DeleteOutlined,
  FolderOutlined,
  SearchOutlined,
  ExportOutlined,
  CopyOutlined,
  EyeOutlined,
  UnorderedListOutlined,
} from "@ant-design/icons";
import { ThemeAdminCard } from "@/styles/Theme";
import InlineStyle from "@/components/common/InlineStyle";
import { resolveAdminStoredFilter } from "@/lib/adminSearchState";
import { adminTableLoading, adminTableLocale } from "@/components/admin/loading/AdminLoading";
import { useAdminPermission } from "@/components/admin/AdminAuthContext";
import { getPagePreviewUrl } from "@/lib/pagePreviewUrl.mjs";
import { normalizeSlug } from "@/lib/slug";
import {
  ROOT_SECTION,
  buildMenuOrder,
  filterAndSortPages,
  listSections,
  pageAddress,
  pageSection,
  sectionLabel,
} from "@/lib/admin/pagesList";

const PAGES_LIST_CACHE_KEY = "admin-pages-list-cache-v2";
const PAGES_LIST_CACHE_TTL_MS = 20_000;
const PAGES_SEARCH_STORAGE_KEY = "admin-pages-search-query-v1";
const PAGES_SECTION_STORAGE_KEY = "admin-pages-section-filter-v1";
// The API caps a request at 500 pages.
const PAGES_FETCH_LIMIT = 500;
const PAGES_URL = `/api/admin/pages?fields=title,slug,status,updatedAt&includeTotal=0&limit=${PAGES_FETCH_LIMIT}`;

function replaceUrlParam(name, value) {
  if (typeof window === "undefined") return;
  const params = new URLSearchParams(window.location.search);
  if (value) params.set(name, value);
  else params.delete(name);
  if (name === "search") params.delete("q");
  if (name === "section") params.delete("folder");
  const next = params.toString();
  window.history.replaceState(null, "", `${window.location.pathname}${next ? `?${next}` : ""}`);
}

function storeFilter(key, value) {
  try {
    if (value) sessionStorage.setItem(key, value);
    else sessionStorage.removeItem(key);
  } catch {}
}

/**
 * A status-only PUT still runs the stored slug through normalizeSlug on the
 * server. Old slugs that aren't in today's format (underscores, dots, double
 * hyphens) would be rewritten by that, so the list refuses to change those.
 */
function slugChangeOnSave(slug) {
  const result = normalizeSlug(String(slug || ""));
  if (!result.valid) return null; // the server answers with its own error
  return result.slug !== slug ? result.slug : null;
}

async function readError(res, fallback) {
  const data = await res.json().catch(() => ({}));
  return data?.error || fallback;
}

export default function AdminPagesPage() {
  const router = useRouter();
  const canCreate = useAdminPermission("pages.create");
  const canEdit = useAdminPermission("pages.edit");
  // Publishing is a page save (PUT, which needs pages.edit) that changes the
  // status (which also needs pages.publish), so both are required.
  const canPublish = useAdminPermission("pages.publish") && canEdit;
  const canDelete = useAdminPermission("pages.delete");
  const canViewMenus = useAdminPermission("menus.view");

  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [menuOrder, setMenuOrder] = useState(null);
  const [tab, setTab] = useState("all");
  const [search, setSearch] = useState("");
  const [section, setSection] = useState("all");
  const [sort, setSort] = useState(canViewMenus ? "menu" : "edited");
  const [view, setView] = useState("list");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [selected, setSelected] = useState(() => new Set());
  const [busyIds, setBusyIds] = useState(() => new Set());
  const [bulkBusy, setBulkBusy] = useState(false);

  // Restore search and section from the URL, or from the last visit when the
  // person came back with the browser's Back button.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const restoredSearch = resolveAdminStoredFilter(
      PAGES_SEARCH_STORAGE_KEY,
      params.get("search") || params.get("q"),
    );
    if (restoredSearch) setSearch(restoredSearch);
    const legacyFolder = String(params.get("folder") || "").split("/")[0];
    const restoredSection = resolveAdminStoredFilter(
      PAGES_SECTION_STORAGE_KEY,
      params.get("section") || legacyFolder,
    );
    if (restoredSection && restoredSection !== "all") setSection(restoredSection);
  }, []);

  // Menu order is only offered to people who can see menus.
  useEffect(() => {
    if (!canViewMenus) {
      setSort((value) => (value === "menu" ? "edited" : value));
      return undefined;
    }
    let cancelled = false;
    fetch("/api/admin/menus?withHeader=1")
      .then((res) => (res.ok ? res.json() : {}))
      .then((data) => {
        if (!cancelled) setMenuOrder(buildMenuOrder(data?.menus || [], data?.headerMenuName || ""));
      })
      .catch(() => {
        if (!cancelled) setMenuOrder(new Map());
      });
    return () => {
      cancelled = true;
    };
  }, [canViewMenus]);

  const fetchPages = useCallback(async ({ background = false } = {}) => {
    if (!background) setLoading(true);
    try {
      const res = await fetch(PAGES_URL, { cache: "no-store" });
      if (!res.ok) throw new Error(await readError(res, "Couldn't load the pages."));
      const data = await res.json();
      const nextList = Array.isArray(data) ? data : data.items || [];
      setList(nextList);
      setLoadError("");
      try {
        sessionStorage.setItem(PAGES_LIST_CACHE_KEY, JSON.stringify({ items: nextList, ts: Date.now() }));
      } catch {}
    } catch (e) {
      setLoadError(e.message || "Couldn't load the pages.");
    } finally {
      if (!background) setLoading(false);
    }
  }, []);

  useEffect(() => {
    let usedCache = false;
    try {
      const raw = sessionStorage.getItem(PAGES_LIST_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (
          Array.isArray(parsed?.items) &&
          Number.isFinite(parsed?.ts) &&
          Date.now() - parsed.ts < PAGES_LIST_CACHE_TTL_MS
        ) {
          setList(parsed.items);
          setLoading(false);
          usedCache = true;
        }
      }
    } catch {}
    fetchPages({ background: usedCache });
  }, [fetchPages]);

  // Keep the cache in step with local changes so Back doesn't show stale rows.
  const updateList = useCallback((updater) => {
    setList((prev) => {
      const next = updater(prev);
      try {
        sessionStorage.setItem(PAGES_LIST_CACHE_KEY, JSON.stringify({ items: next, ts: Date.now() }));
      } catch {}
      return next;
    });
  }, []);

  const counts = useMemo(
    () => ({
      all: list.length,
      published: list.filter((p) => p.status === "published").length,
      draft: list.filter((p) => p.status !== "published").length,
    }),
    [list],
  );

  const sections = useMemo(() => listSections(list), [list]);

  const rows = useMemo(
    () => filterAndSortPages(list, { tab, search, section, sort, menuOrder }),
    [list, tab, search, section, sort, menuOrder],
  );

  const filtersActive = Boolean(search.trim()) || section !== "all" || tab !== "all";

  // Drop selections for pages that are gone (deleted, or filtered away), so a
  // bulk action only touches pages that are on screen.
  useEffect(() => {
    setSelected((prev) => {
      if (prev.size === 0) return prev;
      const ids = new Set(rows.map((p) => String(p._id)));
      const next = new Set([...prev].filter((id) => ids.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [rows]);

  const maxPage = Math.max(1, Math.ceil(rows.length / pageSize));
  const currentPage = Math.min(page, maxPage);

  const resetPaging = () => setPage(1);

  const handleSearchChange = (e) => {
    const value = e.target.value;
    setSearch(value);
    resetPaging();
    storeFilter(PAGES_SEARCH_STORAGE_KEY, value);
    replaceUrlParam("search", value);
  };

  const handleSectionChange = (value) => {
    setSection(value);
    resetPaging();
    storeFilter(PAGES_SECTION_STORAGE_KEY, value !== "all" ? value : "");
    replaceUrlParam("section", value !== "all" ? value : "");
  };

  const clearFilters = () => {
    setTab("all");
    setSearch("");
    setSection("all");
    resetPaging();
    storeFilter(PAGES_SEARCH_STORAGE_KEY, "");
    storeFilter(PAGES_SECTION_STORAGE_KEY, "");
    replaceUrlParam("search", "");
    replaceUrlParam("section", "");
  };

  const setBusy = (id, on) =>
    setBusyIds((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  /** PUT { status } for one page. Returns { ok, error }. */
  const saveStatus = useCallback(
    async (record, status) => {
      const changedSlug = slugChangeOnSave(record.slug);
      if (changedSlug) {
        return {
          ok: false,
          error: `Saving would change its address from /${record.slug} to /${changedSlug}. Open the page and check its slug first.`,
        };
      }
      try {
        const res = await fetch(`/api/admin/pages/${record._id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status }),
        });
        if (!res.ok) return { ok: false, error: await readError(res, "The page couldn't be saved.") };
        const saved = await res.json().catch(() => ({}));
        updateList((prev) =>
          prev.map((p) =>
            String(p._id) === String(record._id)
              ? { ...p, status: saved.status || status, slug: saved.slug || p.slug, updatedAt: saved.updatedAt || p.updatedAt }
              : p,
          ),
        );
        return { ok: true };
      } catch {
        return { ok: false, error: "The page couldn't be saved. Check your connection." };
      }
    },
    [updateList],
  );

  const toggleStatus = (record) => {
    const publishing = record.status !== "published";
    const address = pageAddress(record.slug);
    Modal.confirm({
      title: publishing ? "Publish this page?" : "Unpublish this page?",
      content: publishing
        ? `It will be visible to everyone at ${address}.`
        : `Visitors will see a 'page not found' error at ${address}.`,
      okText: publishing ? "Publish" : "Unpublish",
      okButtonProps: publishing ? undefined : { danger: true },
      cancelText: "Cancel",
      onOk: async () => {
        const id = String(record._id);
        setBusy(id, true);
        const result = await saveStatus(record, publishing ? "published" : "draft");
        setBusy(id, false);
        if (result.ok) message.success(publishing ? `Published: ${record.title}` : `Moved to drafts: ${record.title}`);
        else message.error(result.error, 6);
      },
    });
  };

  const runBulk = (status) => {
    const publishing = status === "published";
    const chosen = list.filter((p) => selected.has(String(p._id)));
    const toChange = chosen.filter((p) => (publishing ? p.status !== "published" : p.status === "published"));
    if (toChange.length === 0) {
      message.info(publishing ? "The selected pages are already published." : "The selected pages are already drafts.");
      return;
    }
    const n = toChange.length;
    const noun = n === 1 ? "page" : "pages";
    Modal.confirm({
      title: publishing ? `Publish ${n} ${noun}?` : `Unpublish ${n} ${noun}?`,
      content: publishing
        ? `${n === 1 ? "It" : "They"} will be visible to everyone on the website.`
        : `Visitors will see a 'page not found' error at ${n === 1 ? "its address" : "their addresses"}.`,
      okText: publishing ? "Publish" : "Unpublish",
      okButtonProps: publishing ? undefined : { danger: true },
      cancelText: "Cancel",
      onOk: async () => {
        setBulkBusy(true);
        const failures = [];
        // One request at a time, so each save runs the usual server checks.
        for (const record of toChange) {
          const id = String(record._id);
          setBusy(id, true);
          const result = await saveStatus(record, status);
          setBusy(id, false);
          if (!result.ok) failures.push({ id, title: record.title, error: result.error });
        }
        setBulkBusy(false);
        const done = n - failures.length;
        const doneText = `${done} ${done === 1 ? "page" : "pages"} ${publishing ? "published" : "moved to drafts"}`;
        // Keep the failed ones selected so they can be retried.
        setSelected(new Set(failures.map((f) => f.id)));
        if (failures.length === 0) {
          message.success(doneText);
          return;
        }
        Modal.warning({
          title: `${doneText}. ${failures.length} couldn't be changed.`,
          width: 520,
          content: (
            <ul style={{ paddingLeft: 18, margin: "8px 0 0" }}>
              {failures.map((f) => (
                <li key={f.id} style={{ marginBottom: 6 }}>
                  <strong>{f.title}</strong>: {f.error}
                </li>
              ))}
            </ul>
          ),
        });
      },
    });
  };

  const duplicatePage = async (record) => {
    const id = String(record._id);
    setBusy(id, true);
    try {
      const res = await fetch(`/api/admin/pages/${id}/duplicate`, { method: "POST" });
      if (!res.ok) {
        message.error(await readError(res, "The page couldn't be copied."), 6);
        return;
      }
      const copy = await res.json();
      updateList((prev) => [
        { _id: copy._id, title: copy.title, slug: copy.slug, status: copy.status, updatedAt: copy.updatedAt },
        ...prev,
      ]);
      message.success({
        content: (
          <span>
            Copied as a draft: {copy.title}.{" "}
            {canEdit ? (
              <a
                href={`/admin/pages/${copy._id}`}
                onClick={(event) => {
                  if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
                  event.preventDefault();
                  message.destroy();
                  router.push(`/admin/pages/${copy._id}`);
                }}
              >
                Edit the copy
              </a>
            ) : null}
          </span>
        ),
        duration: 8,
      });
    } catch {
      message.error("The page couldn't be copied. Check your connection.");
    } finally {
      setBusy(id, false);
    }
  };

  const deletePage = (record) => {
    const address = pageAddress(record.slug);
    const live = record.status === "published";
    Modal.confirm({
      title: `Delete "${record.title}"?`,
      content: (
        <p style={{ margin: 0 }}>
          {live ? (
            <>
              This page is <strong>live</strong> at <code>{address}</code>. Visitors following links to it will see
              an error page.{" "}
            </>
          ) : (
            <>
              This page is a draft at <code>{address}</code>, so it isn&apos;t on the website.{" "}
            </>
          )}
          Menu links to it are removed. A deleted page can&apos;t be restored.
        </p>
      ),
      okText: "Delete page",
      okButtonProps: { danger: true },
      cancelText: "Cancel",
      onOk: async () => {
        try {
          const res = await fetch(`/api/admin/pages/${record._id}`, { method: "DELETE" });
          if (!res.ok) {
            message.error(await readError(res, "The page couldn't be deleted."), 6);
            return;
          }
          updateList((prev) => prev.filter((p) => String(p._id) !== String(record._id)));
          message.success(`Deleted: ${record.title}`);
        } catch {
          message.error("The page couldn't be deleted. Check your connection.");
        }
      },
    });
  };

  const toggleSelected = (id, on) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const selectionColumn = (shownRows) => {
    const ids = shownRows.map((p) => String(p._id));
    const picked = ids.filter((id) => selected.has(id)).length;
    return {
      key: "select",
      width: 44,
      title: (
        <Checkbox
          aria-label="Select all shown pages"
          checked={ids.length > 0 && picked === ids.length}
          indeterminate={picked > 0 && picked < ids.length}
          disabled={ids.length === 0 || bulkBusy}
          onChange={(e) =>
            setSelected((prev) => {
              const next = new Set(prev);
              ids.forEach((id) => (e.target.checked ? next.add(id) : next.delete(id)));
              return next;
            })
          }
        />
      ),
      render: (_, record) => (
        <Checkbox
          aria-label={`Select ${record.title}`}
          checked={selected.has(String(record._id))}
          disabled={bulkBusy}
          onChange={(e) => toggleSelected(String(record._id), e.target.checked)}
        />
      ),
    };
  };

  const baseColumns = [
    {
      title: "Title",
      key: "title",
      render: (_, record) => (
        <div className="admin-pages-title-cell">
          {canEdit ? (
            <Link href={`/admin/pages/${record._id}`} className="admin-pages-title">
              {record.title || record.slug}
            </Link>
          ) : (
            <span className="admin-pages-title">{record.title || record.slug}</span>
          )}
          <div className="admin-pages-path">{pageAddress(record.slug)}</div>
        </div>
      ),
    },
    {
      title: "Section",
      key: "section",
      width: 170,
      responsive: ["md"],
      render: (_, record) => {
        const key = pageSection(record.slug);
        return key === ROOT_SECTION ? (
          <Tag className="admin-pages-chip admin-pages-chip-root">Root level</Tag>
        ) : (
          <Tag className="admin-pages-chip" icon={<FolderOutlined />}>
            {sectionLabel(key)}
          </Tag>
        );
      },
    },
    {
      title: "Status",
      key: "status",
      width: 130,
      render: (_, record) => {
        const live = record.status === "published";
        const pill = (
          <>
            <i aria-hidden="true" />
            {live ? "Published" : "Draft"}
          </>
        );
        const className = `admin-pages-status ${live ? "is-live" : "is-draft"}`;
        if (!canPublish) return <span className={className}>{pill}</span>;
        return (
          <Tooltip title={live ? "Live on the site. Click to unpublish." : "Not on the site. Click to publish."}>
            <button
              type="button"
              className={className}
              disabled={busyIds.has(String(record._id)) || bulkBusy}
              aria-label={live ? `Unpublish ${record.title}` : `Publish ${record.title}`}
              onClick={() => toggleStatus(record)}
            >
              {pill}
            </button>
          </Tooltip>
        );
      },
    },
    {
      title: <span className="admin-pages-sr">Actions</span>,
      key: "actions",
      width: 230,
      align: "right",
      render: (_, record) => {
        const live = record.status === "published";
        const busy = busyIds.has(String(record._id));
        const viewHref = live ? getPagePreviewUrl(record.slug) : `/preview/${record._id}`;
        return (
          <Space size={4}>
            {canEdit ? (
              <Button
                size="small"
                icon={<EditOutlined />}
                aria-label={`Edit ${record.title}`}
                onClick={() => router.push(`/admin/pages/${record._id}`)}
              >
                Edit
              </Button>
            ) : null}
            <Tooltip title={live ? "View live page" : "Preview the draft"}>
              <Button
                size="small"
                type="text"
                href={viewHref}
                target="_blank"
                rel="noopener noreferrer"
                icon={live ? <ExportOutlined /> : <EyeOutlined />}
                aria-label={live ? `View ${record.title} on the site` : `Preview ${record.title}`}
              />
            </Tooltip>
            {canCreate ? (
              <Tooltip title="Duplicate">
                <Button
                  size="small"
                  type="text"
                  icon={<CopyOutlined />}
                  loading={busy}
                  disabled={busy}
                  aria-label={`Duplicate ${record.title}`}
                  onClick={() => duplicatePage(record)}
                />
              </Tooltip>
            ) : null}
            {canDelete ? (
              <Tooltip title="Delete">
                <Button
                  size="small"
                  type="text"
                  danger
                  icon={<DeleteOutlined />}
                  disabled={busy}
                  aria-label={`Delete ${record.title}`}
                  onClick={() => deletePage(record)}
                />
              </Tooltip>
            ) : null}
          </Space>
        );
      },
    },
  ];

  const columnsFor = (shownRows) => (canPublish ? [selectionColumn(shownRows), ...baseColumns] : baseColumns);

  const emptyNode = filtersActive ? (
    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No pages match">
      <Typography.Paragraph type="secondary" style={{ marginTop: -8 }}>
        Try a different search, section or tab.
      </Typography.Paragraph>
      <Button onClick={clearFilters}>Clear filters</Button>
    </Empty>
  ) : (
    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No pages yet">
      {canCreate ? (
        <Button type="primary" icon={<PlusOutlined />} onClick={() => router.push("/admin/pages/new")}>
          Add page
        </Button>
      ) : null}
    </Empty>
  );

  const pageRows = rows.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const sortOptions = [
    ...(canViewMenus ? [{ value: "menu", label: "Menu order" }] : []),
    { value: "az", label: "Title A–Z" },
    { value: "za", label: "Title Z–A" },
    { value: "edited", label: "Last edited" },
  ];

  const tabItems = [
    { key: "all", label: "All", count: counts.all },
    { key: "published", label: "Published", count: counts.published },
    { key: "draft", label: "Drafts", count: counts.draft },
  ].map(({ key, label, count }) => ({
    key,
    label: (
      <span>
        {label} <span className="admin-pages-count">{count}</span>
      </span>
    ),
  }));

  let tableArea;
  if (view === "section" && !loading) {
    const groups = sections
      .map((key) => ({ key, rows: rows.filter((p) => pageSection(p.slug) === key) }))
      .filter((group) => group.rows.length > 0);
    tableArea =
      groups.length === 0 ? (
        <div className="admin-pages-empty">{emptyNode}</div>
      ) : (
        <>
          {groups.map((group, index) => (
            <section key={group.key} className="admin-pages-group" aria-label={sectionLabel(group.key)}>
              <div className="admin-pages-group-head">
                <span>{sectionLabel(group.key)}</span>
                <span className="admin-pages-group-count">
                  {group.rows.length} {group.rows.length === 1 ? "page" : "pages"}
                </span>
              </div>
              <Table
                rowKey={(record) => String(record._id)}
                columns={columnsFor(group.rows)}
                dataSource={group.rows}
                pagination={false}
                showHeader={index === 0}
                tableLayout="fixed"
                size="middle"
                scroll={{ x: 720 }}
              />
            </section>
          ))}
          <div className="admin-pages-foot">
            {rows.length} {rows.length === 1 ? "page" : "pages"}
          </div>
        </>
      );
  } else {
    tableArea = (
      <Table
        rowKey={(record) => String(record._id)}
        columns={columnsFor(pageRows)}
        dataSource={rows}
        loading={adminTableLoading(loading)}
        locale={adminTableLocale(loading, emptyNode)}
        tableLayout="fixed"
        size="middle"
        scroll={{ x: 720 }}
        pagination={
          rows.length === 0
            ? false
            : {
                current: currentPage,
                pageSize,
                showSizeChanger: true,
                pageSizeOptions: [10, 20, 50],
                locale: { items_per_page: "rows" },
                showTotal: (total, [from, to]) => `Showing ${from}–${to} of ${total}`,
                onChange: (nextPage, nextSize) => {
                  if (nextSize !== pageSize) {
                    setPageSize(nextSize);
                    setPage(1);
                  } else {
                    setPage(nextPage);
                  }
                },
              }
        }
      />
    );
  }

  return (
    <ThemeAdminCard
      title={
        <div className="admin-pages-head">
          <div>Pages</div>
          <div className="admin-pages-desc">Every page on the website. Click a title to edit it.</div>
        </div>
      }
      extra={
        canCreate ? (
          <Button type="primary" icon={<PlusOutlined />} onClick={() => router.push("/admin/pages/new")}>
            Add page
          </Button>
        ) : null
      }
    >
      <InlineStyle
        cssText={`
          .admin-pages-head { padding: 6px 0; line-height: 1.3; white-space: normal; }
          .admin-pages-desc { font-size: 13px; font-weight: 400; color: rgba(0,0,0,0.5); margin-top: 2px; }
          .admin-pages-count {
            display: inline-block; min-width: 22px; padding: 0 6px; margin-left: 4px;
            border-radius: 999px; background: rgba(0,0,0,0.06); font-size: 12px; text-align: center;
          }
          .admin-pages-tools { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 12px; }
          .admin-pages-tools .admin-pages-spacer { flex: 1; }
          .admin-pages-search { width: 260px; max-width: 100%; }
          .admin-pages-title { font-weight: 600; word-break: break-word; }
          .admin-pages-path {
            margin-top: 2px; font-size: 12px; color: rgba(0,0,0,0.45); word-break: break-all;
            font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
          }
          .admin-pages-chip { border-radius: 999px; margin-inline-end: 0; }
          .admin-pages-chip-root { background: transparent; border-style: dashed; color: rgba(0,0,0,0.5); }
          .admin-pages-status {
            display: inline-flex; align-items: center; gap: 6px; padding: 2px 10px;
            border: 0; border-radius: 999px; font-size: 12.5px; font-weight: 600; line-height: 20px;
            font-family: inherit;
          }
          button.admin-pages-status { cursor: pointer; }
          button.admin-pages-status:disabled { cursor: wait; opacity: 0.6; }
          button.admin-pages-status:focus-visible { outline: 2px solid #1677ff; outline-offset: 2px; }
          .admin-pages-status i { width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
          .admin-pages-status.is-live { background: #e6f4ea; color: #1e7b34; }
          .admin-pages-status.is-draft { background: #fff4e0; color: #9a5b00; }
          .admin-pages-bulk {
            display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 12px;
            padding: 8px 12px; border-radius: 8px; background: #e6f4ff;
          }
          .admin-pages-bulk .admin-pages-spacer { flex: 1; }
          .admin-pages-group + .admin-pages-group { margin-top: 16px; }
          .admin-pages-group-head {
            display: flex; align-items: baseline; gap: 8px; padding: 6px 4px;
            font-weight: 600; border-bottom: 1px solid rgba(0,0,0,0.06);
          }
          .admin-pages-group-count { font-weight: 400; font-size: 12px; color: rgba(0,0,0,0.45); }
          .admin-pages-foot { padding: 12px 4px 0; color: rgba(0,0,0,0.5); font-size: 13px; }
          .admin-pages-empty { padding: 24px 0; }
          .admin-pages-sr {
            position: absolute; width: 1px; height: 1px; overflow: hidden;
            clip: rect(0 0 0 0); white-space: nowrap;
          }
          @media (max-width: 575px) {
            .admin-pages-search { width: 100%; }
            .admin-pages-tools .ant-select { flex: 1 1 140px; }
          }
        `}
      />

      {loadError ? (
        <Alert
          type="error"
          showIcon
          message={loadError}
          action={
            <Button size="small" onClick={() => fetchPages()}>
              Try again
            </Button>
          }
          style={{ marginBottom: 12 }}
        />
      ) : null}
      {list.length >= PAGES_FETCH_LIMIT ? (
        <Alert
          type="warning"
          showIcon
          message={`Only the ${PAGES_FETCH_LIMIT} most recently edited pages are listed.`}
          style={{ marginBottom: 12 }}
        />
      ) : null}

      <Tabs
        activeKey={tab}
        onChange={(key) => {
          setTab(key);
          resetPaging();
        }}
        items={tabItems}
        style={{ marginBottom: 4 }}
      />

      <div className="admin-pages-tools">
        <Input
          className="admin-pages-search"
          prefix={<SearchOutlined />}
          placeholder="Search by title or URL…"
          aria-label="Search pages"
          allowClear
          value={search}
          onChange={handleSearchChange}
        />
        <Select
          aria-label="Filter by section"
          value={section}
          onChange={handleSectionChange}
          style={{ minWidth: 170 }}
          options={[
            { value: "all", label: "All sections" },
            ...sections.map((key) => ({ value: key, label: sectionLabel(key) })),
            // Keep a restored section selectable even before the list loads.
            ...(section !== "all" && !sections.includes(section)
              ? [{ value: section, label: sectionLabel(section) }]
              : []),
          ]}
        />
        <Select
          aria-label="Sort"
          value={sort}
          onChange={(value) => {
            setSort(value);
            resetPaging();
          }}
          style={{ minWidth: 140 }}
          options={sortOptions}
        />
        <span className="admin-pages-spacer" />
        <Segmented
          aria-label="View"
          value={view}
          onChange={setView}
          options={[
            { value: "list", label: "List", icon: <UnorderedListOutlined /> },
            { value: "section", label: "By section", icon: <FolderOutlined /> },
          ]}
        />
      </div>

      {canPublish && selected.size > 0 ? (
        <div className="admin-pages-bulk" role="region" aria-label="Selected pages">
          <strong>{selected.size} selected</strong>
          <span className="admin-pages-spacer" />
          <Button size="small" loading={bulkBusy} onClick={() => runBulk("published")}>
            Publish
          </Button>
          <Button size="small" disabled={bulkBusy} onClick={() => runBulk("draft")}>
            Unpublish
          </Button>
          <Button size="small" type="text" disabled={bulkBusy} onClick={() => setSelected(new Set())}>
            Clear
          </Button>
        </div>
      ) : null}

      {tableArea}
    </ThemeAdminCard>
  );
}

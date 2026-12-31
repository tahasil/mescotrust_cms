"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Input, Modal, Popconfirm, Space, Table, Tag, Tooltip, Typography, message } from "antd";
import {
  CopyOutlined,
  DeleteOutlined,
  EditOutlined,
  FileDoneOutlined,
  LinkOutlined,
  PlusOutlined,
  ReloadOutlined,
} from "@ant-design/icons";
import { ThemeAdminCard } from "@/styles/Theme";
import { formatDate, formatDateTime } from "@/lib/formatDate";
import { getPublicFormUrl, getShortcodeSnippet } from "@/lib/forms/formLinks";
import { FormStatusPill } from "@/components/admin/form-builder/FormBuilderParts";
import { adminTableLoading, adminTableLocale } from "@/components/admin/loading/AdminLoading";
import { resolveAdminStoredFilter } from "@/lib/adminSearchState";

const FORMS_SEARCH_STORAGE_KEY = "admin-forms-search-query-v1";

export default function FormBuilderListPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createRefused, setCreateRefused] = useState(false);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const urlParams = new URLSearchParams(window.location.search);
    const urlSearch = urlParams.get("search") || urlParams.get("q");
    const resolvedSearch = resolveAdminStoredFilter(FORMS_SEARCH_STORAGE_KEY, urlSearch);
    if (resolvedSearch) {
      setSearch(resolvedSearch);
    }
  }, []);

  const handleSearchChange = (e) => {
    const val = e.target.value;
    setSearch(val);
    if (typeof window !== "undefined") {
      if (val) {
        sessionStorage.setItem(FORMS_SEARCH_STORAGE_KEY, val);
      } else {
        sessionStorage.removeItem(FORMS_SEARCH_STORAGE_KEY);
      }
      const params = new URLSearchParams(window.location.search);
      if (val) {
        params.set("search", val);
      } else {
        params.delete("search");
        params.delete("q");
      }
      const newSearch = params.toString();
      const newUrl = `${window.location.pathname}${newSearch ? `?${newSearch}` : ""}`;
      window.history.replaceState(null, "", newUrl);
    }
  };

  const fetchForms = useCallback(async (nextPage = page, nextSearch = search) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(nextPage),
        limit: "20",
      });
      if (String(nextSearch || "").trim()) params.set("search", String(nextSearch).trim());
      const res = await fetch(`/api/admin/forms?${params.toString()}`, { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Failed to load forms");
      setItems(Array.isArray(data?.items) ? data.items : []);
      setTotal(Number(data?.total) || 0);
    } catch (err) {
      message.error(err?.message || "Failed to load forms");
      setItems([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [page, search]);

  useEffect(() => {
    fetchForms(1, search);
    setPage(1);
  }, [search, fetchForms]);

  const onCreate = async () => {
    if (!createName.trim()) {
      setCreateRefused(true);
      return;
    }
    setCreating(true);
    try {
      const res = await fetch("/api/admin/forms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: createName.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Failed to create form");
      message.success("Form created");
      setCreateOpen(false);
      setCreateName("");
      if (data?.formId) {
        router.push(`/admin/form-builder/${encodeURIComponent(data.formId)}/edit`);
        return;
      }
      fetchForms(1, search);
      setPage(1);
    } catch (err) {
      message.error(err?.message || "Failed to create form");
    } finally {
      setCreating(false);
    }
  };

  const onDelete = async (formId) => {
    try {
      const res = await fetch(`/api/admin/forms/${encodeURIComponent(formId)}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 409) {
        throw new Error(data?.error || "Form has submissions and cannot be deleted");
      }
      if (!res.ok) throw new Error(data?.error || "Failed to delete form");
      message.success("Form deleted");
      fetchForms(page, search);
    } catch (err) {
      message.error(err?.message || "Failed to delete form");
    }
  };

  const columns = useMemo(
    () => [
      {
        title: "Name",
        dataIndex: "name",
        key: "name",
        render: (name, record) => (
          <div style={{ minWidth: 150 }}>
            <a
              href={`/admin/form-builder/${encodeURIComponent(record.formId)}/edit`}
              style={{ fontWeight: 600, color: "inherit" }}
            >
              {name || "Untitled form"}
            </a>
            <div>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                {record.formId}
              </Typography.Text>
            </div>
          </div>
        ),
      },
      {
        title: "Shortcode",
        dataIndex: "shortcode",
        key: "shortcode",
        width: 190,
        responsive: ["md"],
        render: (shortcode) => {
          const shortCodeValue = String(shortcode || "").trim();
          const snippet = getShortcodeSnippet(shortCodeValue);
          return (
            <Space size={4} style={{ whiteSpace: "nowrap" }}>
              <Typography.Text code ellipsis={{ tooltip: shortCodeValue }} style={{ maxWidth: 150 }}>
                {shortCodeValue}
              </Typography.Text>
              <Tooltip title="Copy shortcode">
                <Button
                  type="text"
                  size="small"
                  icon={<CopyOutlined />}
                  disabled={!snippet}
                  aria-label="Copy shortcode"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(snippet);
                      message.success("Shortcode copied");
                    } catch {
                      message.error("Copy failed");
                    }
                  }}
                />
              </Tooltip>
            </Space>
          );
        },
      },
      {
        title: "Link",
        key: "publicLink",
        width: 110,
        responsive: ["lg"],
        render: (_, record) => {
          const isPublished = record?.status === "published";
          const url = getPublicFormUrl(record?.formId);
          return (
            <Button
              type="text"
              size="small"
              icon={<LinkOutlined />}
              disabled={!url || !isPublished}
              aria-label="Copy link"
              title={isPublished ? "Copy the form's public link" : "Publish the form to get a link"}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(url);
                  message.success("Link copied");
                } catch {
                  message.error("Copy failed");
                }
              }}
            >
              Copy link
            </Button>
          );
        },
      },
      {
        title: "Status",
        dataIndex: "status",
        key: "status",
        width: 100,
        render: (status) => <FormStatusPill status={status} />,
      },
      {
        title: "Actions",
        key: "actions",
        width: 210,
        render: (_, record) => (
          <Space size={2} style={{ whiteSpace: "nowrap" }}>
            <Button
              type="link"
              size="small"
              icon={<EditOutlined />}
              href={`/admin/form-builder/${encodeURIComponent(record.formId)}/edit`}
            >
              Edit
            </Button>
            <Button
              type="link"
              size="small"
              icon={<FileDoneOutlined />}
              href={`/admin/form-builder/${encodeURIComponent(record.formId)}/submissions`}
            >
              Submissions
            </Button>
            <Popconfirm
              title="Delete this form?"
              description="Forms with submissions cannot be deleted."
              okText="Delete"
              okType="danger"
              onConfirm={() => onDelete(record.formId)}
            >
              <Tooltip title="Delete form">
                <Button
                  type="link"
                  size="small"
                  danger
                  icon={<DeleteOutlined />}
                  aria-label="Delete form"
                />
              </Tooltip>
            </Popconfirm>
          </Space>
        ),
      },
      {
        title: "Updated",
        dataIndex: "updatedAt",
        key: "updatedAt",
        width: 150,
        responsive: ["xl"],
        render: (value, record) => (
          <div>
            <div title={formatDateTime(value)}>{formatDate(value)}</div>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              Created {formatDate(record.createdAt)}
            </Typography.Text>
          </div>
        ),
      },
    ],
    [],
  );

  return (
    <ThemeAdminCard
      title="Form Builder"
      extra={(
        <Space>
          <Input.Search
            allowClear
            placeholder="Search by name/formId/shortcode"
            style={{ width: 280 }}
            value={search}
            onChange={handleSearchChange}
          />
          <Button icon={<ReloadOutlined />} onClick={() => fetchForms(page, search)}>
            Refresh
          </Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreateOpen(true)}>
            Create Form
          </Button>
        </Space>
      )}
    >
      <Table
        rowKey="_id"
        loading={adminTableLoading(loading)}
        locale={adminTableLocale(loading)}
        columns={columns}
        dataSource={items}
        scroll={{ x: "max-content" }}
        pagination={{
          current: page,
          pageSize: 20,
          total,
          showTotal: (value) => `${value} form(s)`,
          onChange: (nextPage) => {
            setPage(nextPage);
            fetchForms(nextPage, search);
          },
        }}
      />

      <Modal
        title="Create Form"
        open={createOpen}
        onCancel={() => {
          if (creating) return;
          setCreateOpen(false);
          setCreateRefused(false);
        }}
        onOk={onCreate}
        okText="Create"
        confirmLoading={creating}
      >
        <Space direction="vertical" style={{ width: "100%" }} size={12}>
          <Typography.Text type="secondary">
            You start with an empty draft. You can change the name later, the form's web address and shortcode stay the same.
          </Typography.Text>
          <Input
            placeholder="Form Name"
            aria-label="Form name"
            aria-invalid={createRefused || undefined}
            aria-describedby={createRefused ? "create-form-error" : undefined}
            status={createRefused ? "error" : undefined}
            value={createName}
            maxLength={120}
            onPressEnter={onCreate}
            onChange={(e) => {
              setCreateName(e.target.value);
              setCreateRefused(false);
            }}
          />
          {createRefused ? (
            <Typography.Text id="create-form-error" type="danger" role="alert">
              Enter a name for the form
            </Typography.Text>
          ) : null}
        </Space>
      </Modal>
    </ThemeAdminCard>
  );
}

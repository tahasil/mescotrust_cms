"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, Input, Table, Tooltip, Typography, message } from "antd";
import { CheckOutlined, DeleteOutlined, EyeInvisibleOutlined, ReloadOutlined } from "@ant-design/icons";
import { adminTableLoading, adminTableLocale } from "@/components/admin/loading/AdminLoading";
import {
  ExternalLink,
  HeaderActions,
  MoreActions,
  REPLY_STATUS_LABELS,
  RowActions,
  SUBTEXT_STYLE,
  ShortDate,
  StatusFilter,
  StatusTag,
  Toolbar,
  alumniRequest,
  confirmAction,
} from "@/components/admin/alumni/alumniAdminShared";

// Order of the filter buttons; REPLY_STATUSES in alumniRules lists the same three.
export const REPLY_STATUS_FILTERS = ["published", "pending", "hidden"];
const ALL = "all";

export default function AlumniRepliesTab({ status, onStatusChange, can, headerActions }) {
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState({});
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [loading, setLoading] = useState(true);
  const [searchInput, setSearchInput] = useState("");
  const [q, setQ] = useState("");
  const [busyId, setBusyId] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
      if (status !== ALL) params.set("status", status);
      if (q) params.set("q", q);
      const data = await alumniRequest(`/api/admin/alumni/replies?${params.toString()}`, {
        fallbackError: "Couldn't load replies.",
      });
      setItems(data.items || []);
      setTotal(data.total || 0);
      setCounts(data.counts || {});
    } catch (err) {
      message.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, status, q]);

  useEffect(() => {
    load();
  }, [load]);

  const setReplyStatus = async (reply, nextStatus) => {
    setBusyId(reply.id);
    try {
      await alumniRequest(`/api/admin/alumni/replies/${reply.id}`, {
        method: "PUT",
        body: { status: nextStatus },
        fallbackError: "Couldn't update this reply.",
      });
      message.success(nextStatus === "published" ? "Reply is showing on the post" : "Reply hidden");
      load();
    } catch (err) {
      message.error(err.message);
    } finally {
      setBusyId("");
    }
  };

  const deleteReply = async (reply) => {
    setBusyId(reply.id);
    try {
      await alumniRequest(`/api/admin/alumni/replies/${reply.id}`, {
        method: "DELETE",
        fallbackError: "Couldn't delete this reply.",
      });
      message.success("Reply deleted");
      load();
    } catch (err) {
      message.error(err.message);
    } finally {
      setBusyId("");
    }
  };

  /** Show or Hide as one small button; a waiting reply can also be hidden from "More". */
  const replyRowActions = (reply) => {
    const busy = busyId === reply.id;
    const isPublished = reply.status === "published";
    const menu = [];
    if (can.edit && reply.status === "pending") {
      menu.push({
        key: "hide",
        label: "Hide",
        icon: <EyeInvisibleOutlined />,
        onClick: () => setReplyStatus(reply, "hidden"),
      });
    }
    if (can.delete) {
      menu.push({
        key: "delete",
        label: "Delete",
        icon: <DeleteOutlined />,
        danger: true,
        divider: true,
        onClick: () =>
          confirmAction({
            title: "Delete this reply? This can't be undone.",
            okText: "Delete",
            danger: true,
            onOk: () => deleteReply(reply),
          }),
      });
    }
    return (
      <RowActions>
        {can.edit ? (
          <Tooltip title={isPublished ? "Hide from the post" : "Show on the post"}>
            <Button
              type="text"
              size="small"
              icon={isPublished ? <EyeInvisibleOutlined /> : <CheckOutlined />}
              loading={busy}
              onClick={() => setReplyStatus(reply, isPublished ? "hidden" : "published")}
            >
              {isPublished ? "Hide" : "Show"}
            </Button>
          </Tooltip>
        ) : null}
        <MoreActions items={menu} />
      </RowActions>
    );
  };

  const columns = [
    {
      title: "Reply",
      dataIndex: "body",
      key: "body",
      render: (value, reply) => {
        const author = reply.authorName || "Alumni member";
        const hasPostLink = reply.postId && reply.postStatus === "published";
        return (
          <div>
            <Typography.Paragraph
              style={{ marginBottom: 0, whiteSpace: "pre-wrap" }}
              ellipsis={{ rows: 3, expandable: true, symbol: "Show all" }}
            >
              {value}
            </Typography.Paragraph>
            <div style={{ ...SUBTEXT_STYLE, marginTop: 4 }}>
              by{" "}
              {reply.authorEmail ? (
                <Tooltip title={reply.authorEmail}>
                  <span>{author}</span>
                </Tooltip>
              ) : (
                author
              )}
              {hasPostLink || reply.postTitle ? (
                <>
                  {" · on "}
                  {hasPostLink ? (
                    <ExternalLink href={`/alumni/posts/${reply.postId}`}>{reply.postTitle || "Open the post"}</ExternalLink>
                  ) : (
                    reply.postTitle
                  )}
                </>
              ) : null}
            </div>
          </div>
        );
      },
    },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      width: 175,
      render: (value) => <StatusTag status={value} labels={REPLY_STATUS_LABELS} />,
    },
    { title: "Date", dataIndex: "createdAt", key: "createdAt", width: 120, render: (value) => <ShortDate value={value} /> },
    ...(can.edit || can.delete
      ? [
          {
            title: "Actions",
            key: "actions",
            width: 130,
            render: (_, reply) => replyRowActions(reply),
          },
        ]
      : []),
  ];

  return (
    <>
      <StatusFilter
        value={status}
        onChange={(value) => {
          setPage(1);
          onStatusChange(value);
        }}
        statuses={REPLY_STATUS_FILTERS}
        labels={REPLY_STATUS_LABELS}
        counts={counts}
      />

      <HeaderActions target={headerActions}>
        <Button icon={<ReloadOutlined />} onClick={load} loading={loading}>
          Refresh
        </Button>
      </HeaderActions>

      <Toolbar>
        <Input.Search
          placeholder="Search reply text or author"
          value={searchInput}
          onChange={(event) => setSearchInput(event.target.value)}
          onSearch={(value) => {
            setQ(value.trim());
            setPage(1);
          }}
          allowClear
          style={{ width: 280, maxWidth: "100%" }}
        />
      </Toolbar>

      <Table
        columns={columns}
        dataSource={items}
        rowKey="id"
        loading={adminTableLoading(loading)}
        locale={adminTableLocale(loading, "No replies found")}
        tableLayout="fixed"
        scroll={{ x: 820 }}
        pagination={{
          current: page,
          pageSize,
          total,
          showSizeChanger: true,
          showTotal: (count) => `${count} ${count === 1 ? "reply" : "replies"}`,
          onChange: (nextPage, nextSize) => {
            setPage(nextSize !== pageSize ? 1 : nextPage);
            setPageSize(nextSize);
          },
        }}
      />
    </>
  );
}

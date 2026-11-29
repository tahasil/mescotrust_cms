"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, Input, Modal, Popconfirm, Select, Table, Tooltip, message } from "antd";
import {
  CheckOutlined,
  CloseOutlined,
  DeleteOutlined,
  EditOutlined,
  EyeInvisibleOutlined,
  EyeOutlined,
  PlusOutlined,
  ReloadOutlined,
} from "@ant-design/icons";
import { POST_STATUSES, POST_STATUS_LABELS, POST_TYPES, POST_TYPE_LABELS } from "@/lib/alumni/alumniRules";
import { adminTableLoading, adminTableLocale } from "@/components/admin/loading/AdminLoading";
import {
  HeaderActions,
  IconAction,
  MoreActions,
  ReasonModal,
  RowActions,
  SUBTEXT_STYLE,
  ShortDate,
  StatusFilter,
  StatusTag,
  Toolbar,
  alumniRequest,
  confirmAction,
} from "@/components/admin/alumni/alumniAdminShared";
import {
  AlumniPostFormModal,
  AlumniPostViewModal,
  PostTypeTag,
  postAuthorName,
} from "@/components/admin/alumni/AlumniPostModals";

export const POST_STATUS_FILTERS = POST_STATUSES;
const ALL = "all";

const TYPE_OPTIONS = [
  { value: ALL, label: "All kinds" },
  ...POST_TYPES.map((value) => ({ value, label: POST_TYPE_LABELS[value] })),
];

function doneMessage(action, data) {
  const tried = Boolean(data?.emailKind);
  const emailed = data?.emailed === true;
  if (action === "publish") {
    if (!tried) return { type: "success", text: "Published" };
    return emailed
      ? { type: "success", text: "Published and the author was emailed" }
      : { type: "warning", text: "Published. The email to the author couldn't be sent." };
  }
  if (action === "reject") {
    if (!tried) return { type: "success", text: "Marked as not approved" };
    return emailed
      ? { type: "success", text: "Marked as not approved and the author was emailed" }
      : { type: "warning", text: "Marked as not approved. The email to the author couldn't be sent." };
  }
  return { type: "success", text: "Hidden from the website" };
}

export default function AlumniPostsTab({ status, onStatusChange, can, headerActions }) {
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState({});
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [loading, setLoading] = useState(true);
  const [type, setType] = useState(ALL);
  const [searchInput, setSearchInput] = useState("");
  const [q, setQ] = useState("");
  const [busyId, setBusyId] = useState("");

  const [viewPost, setViewPost] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editPost, setEditPost] = useState(null);
  const [rejectPost, setRejectPost] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
      if (status !== ALL) params.set("status", status);
      if (type !== ALL) params.set("type", type);
      if (q) params.set("q", q);
      const data = await alumniRequest(`/api/admin/alumni/posts?${params.toString()}`, {
        fallbackError: "Couldn't load alumni posts.",
      });
      setItems(data.items || []);
      setTotal(data.total || 0);
      setCounts(data.counts || {});
    } catch (err) {
      message.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, status, type, q]);

  useEffect(() => {
    load();
  }, [load]);

  const afterChange = (next) => {
    if (next?.id) {
      setItems((prev) => prev.map((item) => (item.id === next.id ? next : item)));
      setViewPost((current) => (current && current.id === next.id ? next : current));
    }
    load();
  };

  const runAction = async (post, action, reason) => {
    setBusyId(post.id);
    try {
      const data = await alumniRequest(`/api/admin/alumni/posts/${post.id}`, {
        method: "PUT",
        body: { action, ...(reason ? { reason } : {}) },
        fallbackError: "Couldn't update this post.",
      });
      const note = doneMessage(action, data);
      message[note.type](note.text);
      afterChange(data.item);
      return true;
    } catch (err) {
      message.error(err.message);
      return false;
    } finally {
      setBusyId("");
    }
  };

  const confirmDelete = (post) => {
    Modal.confirm({
      title: "Delete this post?",
      content: "The post, its image and all its replies are removed. This can't be undone.",
      okText: "Delete",
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await alumniRequest(`/api/admin/alumni/posts/${post.id}`, {
            method: "DELETE",
            fallbackError: "Couldn't delete this post.",
          });
          message.success("Post deleted");
          setViewPost((current) => (current && current.id === post.id ? null : current));
          load();
        } catch (err) {
          message.error(err.message);
        }
      },
    });
  };

  /**
   * Everything that can be done to one post, in menu order. Publish has a
   * `question` and is confirmed first (Popconfirm on buttons, a confirm dialog in menus).
   */
  const postActionList = (post) => {
    const list = [];
    if (can.edit) {
      if (post.status !== "published") {
        list.push({
          key: "publish",
          label: post.status === "hidden" ? "Publish again" : "Publish",
          icon: <CheckOutlined />,
          primary: true,
          question:
            post.authorType === "alumni" && post.status !== "hidden"
              ? "Publish this post? The author will be emailed."
              : "Publish this post?",
          onConfirm: () => runAction(post, "publish"),
        });
      }
      if (post.status === "pending") {
        list.push({ key: "reject", label: "Not approve", icon: <CloseOutlined />, onClick: () => setRejectPost(post) });
      }
      if (post.status === "pending" || post.status === "published") {
        list.push({
          key: "hide",
          label: "Hide",
          icon: <EyeInvisibleOutlined />,
          showsBusy: true,
          onClick: () => runAction(post, "hide"),
        });
      }
      list.push({ key: "edit", label: "Edit", icon: <EditOutlined />, onClick: () => setEditPost(post) });
    }
    if (can.delete) {
      list.push({
        key: "delete",
        label: "Delete",
        icon: <DeleteOutlined />,
        danger: true,
        divider: true,
        onClick: () => confirmDelete(post),
      });
    }
    return list;
  };

  /** Labelled buttons for the View pop-up footer. */
  const postFooterActions = (post) => {
    const busy = busyId === post.id;
    return postActionList(post).map((action) =>
      action.question ? (
        <Popconfirm key={action.key} placement="left" title={action.question} okText={action.label} onConfirm={action.onConfirm}>
          <Button type="primary" icon={action.icon} loading={busy}>
            {action.label}
          </Button>
        </Popconfirm>
      ) : (
        <Button
          key={action.key}
          icon={action.icon}
          danger={action.danger}
          loading={action.showsBusy ? busy : false}
          onClick={action.onClick}
        >
          {action.label}
        </Button>
      ),
    );
  };

  /** Table row: View, an inline Publish for posts waiting, and the rest in "More". */
  const postRowActions = (post) => {
    const busy = busyId === post.id;
    const list = postActionList(post);
    const inline = post.status === "pending" ? list.find((action) => action.key === "publish") : null;
    const menu = list
      .filter((action) => action !== inline)
      .map((action) => ({
        ...action,
        onClick: action.question
          ? () => confirmAction({ title: action.question, okText: action.label, onOk: action.onConfirm })
          : action.onClick,
      }));
    return (
      <RowActions>
        <IconAction title="View" icon={<EyeOutlined />} onClick={() => setViewPost(post)} />
        {inline ? (
          <Popconfirm placement="left" title={inline.question} okText={inline.label} onConfirm={inline.onConfirm}>
            <Button size="small" type="primary" loading={busy}>
              {inline.label}
            </Button>
          </Popconfirm>
        ) : null}
        <MoreActions items={menu} />
      </RowActions>
    );
  };

  const columns = [
    {
      title: "Post",
      dataIndex: "title",
      key: "title",
      render: (value, post) => {
        const author = postAuthorName(post);
        const showEmail = post.authorType !== "admin" && post.authorEmail;
        return (
          <div>
            <Button
              type="link"
              onClick={() => setViewPost(post)}
              style={{ padding: 0, height: "auto", whiteSpace: "normal", textAlign: "left", fontWeight: 600 }}
            >
              {value}
            </Button>
            <div style={{ ...SUBTEXT_STYLE, display: "flex", alignItems: "center", rowGap: 4, flexWrap: "wrap", marginTop: 4 }}>
              <PostTypeTag type={post.type} />
              <span>
                by{" "}
                {showEmail ? (
                  <Tooltip title={post.authorEmail}>
                    <span>{author}</span>
                  </Tooltip>
                ) : (
                  author
                )}
              </span>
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
      render: (value) => <StatusTag status={value} labels={POST_STATUS_LABELS} />,
    },
    {
      title: "Date",
      key: "date",
      width: 120,
      render: (_, post) => <ShortDate value={post.publishedAt || post.createdAt} />,
    },
    { title: "Replies", dataIndex: "replyCount", key: "replyCount", width: 90, align: "center" },
    {
      title: "Actions",
      key: "actions",
      width: 160,
      render: (_, post) => postRowActions(post),
    },
  ];

  return (
    <>
      <StatusFilter
        value={status}
        onChange={(value) => {
          setPage(1);
          onStatusChange(value);
        }}
        statuses={POST_STATUS_FILTERS}
        labels={POST_STATUS_LABELS}
        counts={counts}
      />

      <HeaderActions target={headerActions}>
        <Button icon={<ReloadOutlined />} onClick={load} loading={loading}>
          Refresh
        </Button>
        {can.create ? (
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setFormOpen(true)}>
            New post
          </Button>
        ) : null}
      </HeaderActions>

      <Toolbar>
        <Input.Search
          placeholder="Search title, text or author"
          value={searchInput}
          onChange={(event) => setSearchInput(event.target.value)}
          onSearch={(value) => {
            setQ(value.trim());
            setPage(1);
          }}
          allowClear
          style={{ width: 280, maxWidth: "100%" }}
        />
        <Select
          aria-label="Filter by kind of post"
          value={type}
          onChange={(value) => {
            setType(value);
            setPage(1);
          }}
          options={TYPE_OPTIONS}
          style={{ width: 150, maxWidth: "100%" }}
        />
      </Toolbar>

      <Table
        columns={columns}
        dataSource={items}
        rowKey="id"
        loading={adminTableLoading(loading)}
        locale={adminTableLocale(loading, "No alumni posts found")}
        tableLayout="fixed"
        scroll={{ x: 900 }}
        pagination={{
          current: page,
          pageSize,
          total,
          showSizeChanger: true,
          showTotal: (count) => `${count} ${count === 1 ? "post" : "posts"}`,
          onChange: (nextPage, nextSize) => {
            setPage(nextSize !== pageSize ? 1 : nextPage);
            setPageSize(nextSize);
          },
        }}
      />

      <AlumniPostViewModal
        open={Boolean(viewPost)}
        post={viewPost}
        onClose={() => setViewPost(null)}
        actions={viewPost ? postFooterActions(viewPost) : null}
      />

      <AlumniPostFormModal
        open={formOpen || Boolean(editPost)}
        post={editPost}
        onClose={() => {
          setFormOpen(false);
          setEditPost(null);
        }}
        onSaved={(saved) => {
          setFormOpen(false);
          setEditPost(null);
          afterChange(saved);
        }}
      />

      <ReasonModal
        open={Boolean(rejectPost)}
        title="Not approve this post?"
        intro="The post won't be published. The author can see the reason in their account."
        onCancel={() => setRejectPost(null)}
        onSubmit={async (reason) => {
          const ok = await runAction(rejectPost, "reject", reason);
          if (ok) setRejectPost(null);
        }}
      />
    </>
  );
}

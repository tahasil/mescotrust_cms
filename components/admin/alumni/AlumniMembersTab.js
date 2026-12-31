"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Avatar, Button, Input, Modal, Popconfirm, Select, Table, Tag, Tooltip, message } from "antd";
import {
  StarFilled,
  CheckOutlined,
  CloseOutlined,
  DeleteOutlined,
  EditOutlined,
  EyeOutlined,
  InboxOutlined,
  ReloadOutlined,
  RollbackOutlined,
  StarOutlined,
  UserOutlined,
} from "@ant-design/icons";
import { PROFILE_STATUSES, PROFILE_STATUS_LABELS } from "@/lib/alumni/alumniRules";
import { adminTableLoading, adminTableLocale } from "@/components/admin/loading/AdminLoading";
import AdminExportDropdown from "@/components/admin/AdminExportDropdown";
import {
  ELLIPSIS_STYLE,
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
  AlumniMemberDeleteModal,
  AlumniMemberEditModal,
  AlumniMemberShowcaseModal,
  AlumniMemberViewModal,
} from "@/components/admin/alumni/AlumniMemberModals";

// Keys and labels match ALUMNI_EXPORT_COLUMNS in app/api/admin/alumni/profiles/export/route.js.
const EXPORT_COLUMNS = [
  { key: "fullName", label: "Name" },
  { key: "email", label: "Email" },
  { key: "phone", label: "Phone" },
  { key: "institution", label: "Institution / programme" },
  { key: "batchYear", label: "Batch (year finished)" },
  { key: "course", label: "Course" },
  { key: "country", label: "Country" },
  { key: "city", label: "City" },
  { key: "profession", label: "Profession" },
  { key: "jobTitle", label: "Job title" },
  { key: "organisation", label: "Organisation" },
  { key: "linkedinUrl", label: "LinkedIn" },
  { key: "status", label: "Status" },
  { key: "showInDirectory", label: "Listed in directory" },
  { key: "featured", label: "Featured" },
  { key: "submittedAt", label: "Joined" },
  { key: "reviewedAt", label: "Reviewed" },
];

export const MEMBER_STATUS_FILTERS = PROFILE_STATUSES;

const ALL = "all";
const selectOptions = (list, allLabel) => [
  { value: ALL, label: allLabel },
  ...(Array.isArray(list) ? list : []).map((value) => ({ value: String(value), label: String(value) })),
];

function doneMessage(action, data) {
  const emailed = data?.emailed === true;
  const tried = Boolean(data?.emailKind);
  if (action === "approve") {
    if (!tried) return { type: "success", text: "Approved" };
    return emailed
      ? { type: "success", text: "Approved and emailed" }
      : { type: "warning", text: "Approved. The email couldn't be sent." };
  }
  if (action === "reject") {
    if (!tried) return { type: "success", text: "Marked as not approved" };
    return emailed
      ? { type: "success", text: "Marked as not approved and emailed" }
      : { type: "warning", text: "Marked as not approved. The email couldn't be sent." };
  }
  return { type: "success", text: "Archived. They no longer show in the alumni network." };
}

export default function AlumniMembersTab({ status, onStatusChange, can, headerActions }) {
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState({});
  const [options, setOptions] = useState({});
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [loading, setLoading] = useState(true);
  const [searchInput, setSearchInput] = useState("");
  const [q, setQ] = useState("");
  const [institution, setInstitution] = useState(ALL);
  const [batch, setBatch] = useState(ALL);
  const [country, setCountry] = useState(ALL);
  const [profession, setProfession] = useState(ALL);
  const [busyId, setBusyId] = useState("");

  const [viewId, setViewId] = useState("");
  const [editItem, setEditItem] = useState(null);
  const [showcaseItem, setShowcaseItem] = useState(null);
  const [rejectItem, setRejectItem] = useState(null);
  const [deleteItem, setDeleteItem] = useState(null);
  // Bumped after every change so an open View pop-up reloads the member.
  const [viewVersion, setViewVersion] = useState(0);
  const refreshView = () => setViewVersion((value) => value + 1);

  const filters = useMemo(
    () => ({
      q,
      status: status !== ALL ? status : "",
      institution: institution !== ALL ? institution : "",
      batch: batch !== ALL ? batch : "",
      country: country !== ALL ? country : "",
      profession: profession !== ALL ? profession : "",
    }),
    [q, status, institution, batch, country, profession],
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
      Object.entries(filters).forEach(([key, value]) => {
        if (value) params.set(key, value);
      });
      const data = await alumniRequest(`/api/admin/alumni/profiles?${params.toString()}`, {
        fallbackError: "Couldn't load alumni members.",
      });
      setItems(data.items || []);
      setTotal(data.total || 0);
      setCounts(data.counts || {});
      setOptions(data.options || {});
    } catch (err) {
      message.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [filters, page, pageSize]);

  useEffect(() => {
    load();
  }, [load]);

  const resetPage = (setter) => (value) => {
    setter(value);
    setPage(1);
  };

  const replaceItem = (next) => {
    if (!next?.id) return;
    setItems((prev) => prev.map((item) => (item.id === next.id ? { ...item, ...next } : item)));
  };

  const runAction = async (record, action, reason) => {
    setBusyId(record.id);
    try {
      const data = await alumniRequest(`/api/admin/alumni/profiles/${record.id}`, {
        method: "PUT",
        body: { action, ...(reason ? { reason } : {}) },
        fallbackError: "Couldn't update this member.",
      });
      const note = doneMessage(action, data);
      message[note.type](note.text);
      replaceItem(data.item);
      refreshView();
      await load();
      return true;
    } catch (err) {
      message.error(err.message);
      return false;
    } finally {
      setBusyId("");
    }
  };

  const confirmArchive = (record) => {
    Modal.confirm({
      title: `Archive ${record.fullName}?`,
      content: "Hides them from the alumni network. They can't post or reply. You can restore them later.",
      okText: "Archive",
      okButtonProps: { danger: true },
      onOk: () => runAction(record, "archive", ""),
    });
  };

  /**
   * Everything that can be done to one member, in menu order. Items with a
   * `question` are confirmed first (Popconfirm on buttons, a confirm dialog in menus).
   */
  const memberActionList = (record) => {
    const list = [];
    if (can.edit) {
      if (record.status === "pending" || record.status === "rejected") {
        list.push({
          key: "approve",
          label: "Approve",
          icon: <CheckOutlined />,
          primary: true,
          question: "Approve this member? They'll be emailed and will show in the alumni network.",
          onConfirm: () => runAction(record, "approve", ""),
        });
      }
      if (record.status === "archived") {
        list.push({
          key: "restore",
          label: "Restore",
          icon: <RollbackOutlined />,
          question: "Restore this member? They'll be approved and show in the alumni network again.",
          onConfirm: () => runAction(record, "approve", ""),
        });
      }
      if (record.status === "pending" || record.status === "approved") {
        list.push({ key: "reject", label: "Not approve", icon: <CloseOutlined />, onClick: () => setRejectItem(record) });
      }
      list.push({ key: "edit", label: "Edit details", icon: <EditOutlined />, onClick: () => setEditItem(record) });
      list.push({ key: "showcase", label: "Showcase and notes", icon: <StarOutlined />, onClick: () => setShowcaseItem(record) });
      if (record.status !== "archived") {
        list.push({ key: "archive", label: "Archive", icon: <InboxOutlined />, onClick: () => confirmArchive(record) });
      }
    }
    if (can.delete && record.status === "archived") {
      list.push({
        key: "delete",
        label: "Delete permanently",
        icon: <DeleteOutlined />,
        danger: true,
        divider: true,
        onClick: () => setDeleteItem(record),
      });
    }
    return list;
  };

  /** Labelled buttons for the View pop-up footer. */
  const memberFooterActions = (record) => {
    const busy = busyId === record.id;
    return memberActionList(record).map((action) =>
      action.question ? (
        <Popconfirm key={action.key} title={action.question} okText={action.label} onConfirm={action.onConfirm} placement="left">
          <Button icon={action.icon} loading={busy} type={action.primary ? "primary" : "default"}>
            {action.label}
          </Button>
        </Popconfirm>
      ) : (
        <Button key={action.key} icon={action.icon} danger={action.danger} onClick={action.onClick}>
          {action.label}
        </Button>
      ),
    );
  };

  /** Table row: View, an inline Approve for members waiting, and the rest in "More". */
  const memberRowActions = (record) => {
    const busy = busyId === record.id;
    const list = memberActionList(record);
    const inline = record.status === "pending" ? list.find((action) => action.key === "approve") : null;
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
        <IconAction title="View" icon={<EyeOutlined />} onClick={() => setViewId(record.id)} />
        {inline ? (
          <Popconfirm title={inline.question} okText={inline.label} onConfirm={inline.onConfirm} placement="left">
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
      title: "Member",
      key: "member",
      render: (_, record) => (
        <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
          <Avatar size={32} src={record.photoUrl || undefined} icon={<UserOutlined />} style={{ flex: "none" }} />
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
              <span style={{ ...ELLIPSIS_STYLE, fontWeight: 600 }} title={record.fullName}>
                {record.fullName}
              </span>
              {record.featured ? (
                // A star rather than a tag, so a featured name isn't cut short.
                <Tooltip title="In the Showcase">
                  <StarFilled aria-label="In the Showcase" style={{ color: "#d4a017", flex: "none" }} />
                </Tooltip>
              ) : null}
            </div>
            {record.email ? (
              <Tooltip title={record.email} placement="topLeft">
                <div style={{ ...SUBTEXT_STYLE, ...ELLIPSIS_STYLE }}>{record.email}</div>
              </Tooltip>
            ) : null}
          </div>
        </div>
      ),
    },
    {
      title: "School and batch",
      key: "institution",
      width: 165,
      render: (_, record) => (
        <div>
          <div>{record.institution || "-"}</div>
          {record.batchYear ? <div style={SUBTEXT_STYLE}>Batch {record.batchYear}</div> : null}
        </div>
      ),
    },
    {
      title: "Location",
      key: "country",
      width: 115,
      render: (_, record) => (
        <div>
          <div>{record.country || "-"}</div>
          {record.city ? <div style={SUBTEXT_STYLE}>{record.city}</div> : null}
        </div>
      ),
    },
    { title: "Profession", dataIndex: "profession", key: "profession", width: 125, render: (value) => value || "-" },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      width: 165,
      render: (value) => <StatusTag status={value} labels={PROFILE_STATUS_LABELS} />,
    },
    {
      title: "Joined",
      dataIndex: "submittedAt",
      key: "submittedAt",
      width: 115,
      render: (value) => <ShortDate value={value} />,
    },
    {
      title: "Actions",
      key: "actions",
      width: 160,
      render: (_, record) => memberRowActions(record),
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
        statuses={MEMBER_STATUS_FILTERS}
        labels={PROFILE_STATUS_LABELS}
        counts={counts}
      />

      <HeaderActions target={headerActions}>
        {can.export ? (
          <AdminExportDropdown
            exportUrl="/api/admin/alumni/profiles/export"
            filters={filters}
            availableColumns={EXPORT_COLUMNS}
            defaultFilename="alumni-members"
            requiredPermission="alumni.export_data"
          />
        ) : null}
        <Button icon={<ReloadOutlined />} onClick={load} loading={loading}>
          Refresh
        </Button>
      </HeaderActions>

      <Toolbar>
        <Input.Search
          placeholder="Search name, email, phone, organisation, city"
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
          value={institution}
          onChange={resetPage(setInstitution)}
          options={selectOptions(options.institutions, "All schools and programmes")}
          aria-label="Filter by school or programme"
          showSearch
          optionFilterProp="label"
          style={{ width: 200, maxWidth: "100%" }}
        />
        <Select
          value={batch}
          onChange={resetPage(setBatch)}
          options={selectOptions(options.batches, "All batches")}
          aria-label="Filter by batch"
          showSearch
          optionFilterProp="label"
          style={{ width: 130, maxWidth: "100%" }}
        />
        <Select
          value={country}
          onChange={resetPage(setCountry)}
          options={selectOptions(options.countries, "All countries")}
          aria-label="Filter by country"
          showSearch
          optionFilterProp="label"
          style={{ width: 160, maxWidth: "100%" }}
        />
        <Select
          value={profession}
          onChange={resetPage(setProfession)}
          options={selectOptions(options.professions, "All professions")}
          aria-label="Filter by profession"
          showSearch
          optionFilterProp="label"
          style={{ width: 170, maxWidth: "100%" }}
        />
      </Toolbar>

      <Table
        columns={columns}
        dataSource={items}
        rowKey="id"
        loading={adminTableLoading(loading)}
        locale={adminTableLocale(loading, "No alumni members found")}
        tableLayout="fixed"
        // Fits a laptop screen beside the menu, so Approve is in view without scrolling sideways.
        scroll={{ x: 1040 }}
        pagination={{
          current: page,
          pageSize,
          total,
          showSizeChanger: true,
          showTotal: (count) => `${count} ${count === 1 ? "member" : "members"}`,
          onChange: (nextPage, nextSize) => {
            setPage(nextSize !== pageSize ? 1 : nextPage);
            setPageSize(nextSize);
          },
        }}
      />

      <AlumniMemberViewModal
        open={Boolean(viewId)}
        memberId={viewId}
        version={viewVersion}
        onClose={() => setViewId("")}
        renderActions={(item) => memberFooterActions(item)}
      />

      <AlumniMemberEditModal
        open={Boolean(editItem)}
        item={editItem}
        options={options}
        onClose={() => setEditItem(null)}
        onSaved={(next) => {
          setEditItem(null);
          replaceItem(next);
          refreshView();
          load();
        }}
      />

      <AlumniMemberShowcaseModal
        open={Boolean(showcaseItem)}
        item={showcaseItem}
        onClose={() => setShowcaseItem(null)}
        onSaved={(next) => {
          setShowcaseItem(null);
          replaceItem(next);
          refreshView();
          load();
        }}
      />

      <ReasonModal
        open={Boolean(rejectItem)}
        title={rejectItem ? `Not approve ${rejectItem.fullName}?` : "Not approve"}
        intro="They won't show in the alumni network and can't post. They can fix their details and send them again."
        onCancel={() => setRejectItem(null)}
        onSubmit={async (reason) => {
          const ok = await runAction(rejectItem, "reject", reason);
          if (ok) setRejectItem(null);
        }}
      />

      <AlumniMemberDeleteModal
        open={Boolean(deleteItem)}
        item={deleteItem}
        onClose={() => setDeleteItem(null)}
        onDeleted={(removed) => {
          setDeleteItem(null);
          if (viewId === removed?.id) setViewId("");
          load();
        }}
      />
    </>
  );
}

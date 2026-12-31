"use client";

import { useMemo, useState, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { Table, Button, Input, Select, Space, Tag, Modal, Descriptions, message, Tooltip } from "antd";
import { CheckOutlined, EyeOutlined, ReloadOutlined, SearchOutlined } from "@ant-design/icons";
import { formatDateTime } from "@/lib/formatDate";
import { fetchAllPages } from "@/lib/admin/fetchAllPages";
import { ThemeAdminCard } from "@/styles/Theme";
import AdminExportDropdown from "@/components/admin/AdminExportDropdown";
import { adminTableLoading, adminTableLocale } from "@/components/admin/loading/AdminLoading";

const CONTACT_EXPORT_COLUMNS = [
  { key: "submitted_at", label: "Submitted At" },
  { key: "status", label: "Status" },
  { key: "type", label: "Type" },
  { key: "name", label: "Name" },
  { key: "email", label: "Email" },
  { key: "phone", label: "Phone" },
  { key: "subject", label: "Subject" },
  { key: "message", label: "Message" },
  { key: "page", label: "Page" },
  { key: "source", label: "Source" },
];

export default function AdminContactsPage() {
  const searchParams = useSearchParams();
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [viewItem, setViewItem] = useState(null);
  const [search, setSearch] = useState("");
  // "read", "unread" or "" for all. The dashboard's "unread" link opens the list with ?status=unread.
  const [readFilter, setReadFilter] = useState(() => {
    const asked = searchParams.get("status");
    return asked === "read" || asked === "unread" ? asked : "";
  });

  const shown = useMemo(() => {
    const wanted = search.trim().toLowerCase();
    const inFilter = readFilter ? list.filter((item) => Boolean(item.isRead) === (readFilter === "read")) : list;
    if (!wanted) return inFilter;
    return inFilter.filter(({ payload = {} }) =>
      [payload.name, payload.email, payload.phone, payload.subject, payload.message].some((value) =>
        String(value || "").toLowerCase().includes(wanted),
      ),
    );
  }, [list, search, readFilter]);

  const fetchList = () => {
    setLoading(true);
    fetchAllPages("/api/admin/contacts?submissionType=contact")
      .then(setList)
      .catch(() => message.error("Failed to load"))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchList();
  }, []);

  const setRead = async (id, isRead) => {
    const res = await fetch(`/api/admin/contacts/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isRead }),
    });
    if (!res.ok) return message.error("Failed");
    message.success(isRead ? "Marked as read" : "Marked as unread");
    setList((current) => current.map((item) => (item._id === id ? { ...item, isRead } : item)));
  };

  return (
    <ThemeAdminCard
      title="Contact Us submissions"
      extra={
        <Space wrap>
          <Input
            allowClear
            prefix={<SearchOutlined />}
            placeholder="Search name, email, message..."
            aria-label="Search submissions"
            style={{ width: 240 }}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <Select
            aria-label="Read or unread"
            style={{ width: 120 }}
            value={readFilter}
            onChange={setReadFilter}
            options={[
              { value: "", label: "All" },
              { value: "unread", label: "Unread" },
              { value: "read", label: "Read" },
            ]}
          />
          <AdminExportDropdown
            exportUrl="/api/admin/contacts/export?submissionType=contact"
            filters={{ search, ...(readFilter ? { isRead: readFilter === "read" } : {}) }}
            availableColumns={CONTACT_EXPORT_COLUMNS}
            defaultFilename="contact-submissions"
          />
          <Button icon={<ReloadOutlined />} onClick={fetchList}>
            Refresh
          </Button>
        </Space>
      }
    >
      <p style={{ color: "#595959", marginBottom: 16 }}>Volunteer enquiries are under Volunteer forms.</p>
      <Table
        rowKey="_id"
        loading={adminTableLoading(loading)}
        locale={adminTableLocale(loading)}
        dataSource={shown}
        scroll={{ x: 900 }}
        pagination={{ pageSize: 20, showSizeChanger: false, showTotal: (total) => `${total} in total` }}
        columns={[
          {
            title: "Type",
            dataIndex: "source",
            key: "source",
            width: 110,
            filters: [
              { text: "Feedback", value: "footer-feedback" },
              { text: "Message", value: "message" },
            ],
            onFilter: (value, record) =>
              value === "footer-feedback" ? record.source === "footer-feedback" : record.source !== "footer-feedback",
            render: (sourceValue) =>
              sourceValue === "footer-feedback" ? <Tag color="purple">Feedback</Tag> : <Tag>Message</Tag>,
          },
          { title: "Name", dataIndex: ["payload", "name"], key: "name" },
          { title: "Email", dataIndex: ["payload", "email"], key: "email", render: (value) => value || "—" },
          { title: "Message", dataIndex: ["payload", "message"], key: "message", ellipsis: true },
          {
            title: "Received",
            dataIndex: "createdAt",
            key: "createdAt",
            width: 170,
            render: (value) => formatDateTime(value),
          },
          {
            title: "Read",
            width: 130,
            dataIndex: "isRead",
            key: "isRead",
            render: (read, record) => (
              <Button
                type="link"
                size="small"
                icon={read ? undefined : <CheckOutlined />}
                onClick={() => setRead(record._id, !read)}
              >
                {read ? "Mark unread" : "Mark read"}
              </Button>
            ),
          },
          {
            title: "Actions",
            key: "actions",
            width: 90,
            render: (_, record) => (
              <Space>
                <Tooltip title="View details"><Button type="link" size="small" icon={<EyeOutlined />} onClick={() => setViewItem(record)} aria-label="View details" /></Tooltip>
              </Space>
            ),
          },
        ]}
      />

      <Modal
        open={!!viewItem}
        onCancel={() => setViewItem(null)}
        footer={null}
        title="Submission Details"
        width={600}
      >
        {viewItem && (
          <Descriptions column={1} bordered size="small">
            <Descriptions.Item label="Name">{viewItem.payload?.name}</Descriptions.Item>
            <Descriptions.Item label="Email">{viewItem.payload?.email}</Descriptions.Item>
            <Descriptions.Item label="Phone">{viewItem.payload?.phone || "—"}</Descriptions.Item>
            <Descriptions.Item label="Subject">{viewItem.payload?.subject || "—"}</Descriptions.Item>
            <Descriptions.Item label="Message">{viewItem.payload?.message}</Descriptions.Item>
            <Descriptions.Item label="Page">{viewItem.page || "—"}</Descriptions.Item>
            <Descriptions.Item label="Source">{viewItem.source || "—"}</Descriptions.Item>
            <Descriptions.Item label="Status">{viewItem.isRead ? "Read" : "Unread"}</Descriptions.Item>
            <Descriptions.Item label="Submitted">{formatDateTime(viewItem.createdAt)}</Descriptions.Item>
          </Descriptions>
        )}
      </Modal>
    </ThemeAdminCard>
  );
}

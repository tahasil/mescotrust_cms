"use client";

import { useEffect, useState } from "react";
import dayjs from "dayjs";
import {
  Button,
  DatePicker,
  Descriptions,
  Grid,
  Input,
  Modal,
  Select,
  Space,
  Table,
  Tag,
  Tooltip,
  message,
} from "antd";
import {
  CheckCircleFilled,
  DownloadOutlined,
  ExclamationCircleFilled,
  EyeOutlined,
  MinusCircleOutlined,
  MailOutlined,
  ReloadOutlined,
  SearchOutlined,
  SyncOutlined,
} from "@ant-design/icons";
import { formatDateTime } from "@/lib/formatDate";
import { categoryBreakdown, donationCategoryLabel } from "@/lib/donations/categoryBreakdown";
import { ThemeAdminCard } from "@/styles/Theme";
import { resolveAdminStoredFilter } from "@/lib/adminSearchState";
import { adminTableLoading, adminTableLocale } from "@/components/admin/loading/AdminLoading";
import AdminExportDropdown from "@/components/admin/AdminExportDropdown";
import { useAdminPermission } from "@/components/admin/AdminAuthContext";

const STATUS_COLORS = {
  pending: "orange",
  success: "green",
  failed: "red",
  cancelled: "default",
  aborted: "default",
};

const DONATION_EXPORT_COLUMNS = [
  { key: "createdAt", label: "Submission Date & Time" },
  { key: "donor_name", label: "Donor Name" },
  { key: "email", label: "Email" },
  { key: "mobile", label: "Mobile" },
  { key: "pan", label: "PAN" },
  { key: "address", label: "Address" },
  { key: "city", label: "City" },
  { key: "state", label: "State" },
  { key: "country", label: "Country" },
  { key: "pincode", label: "Pincode" },
  { key: "purpose", label: "Donation Purpose" },
  { key: "amount", label: "Donation Amount" },
  { key: "currency", label: "Currency" },
  { key: "status", label: "Payment Status" },
  { key: "donationCategory", label: "Donation Category" },
  { key: "zakat", label: "Zakat" },
  { key: "interestMoney", label: "Interest Money" },
  { key: "studentsCount", label: "Student Count" },
  { key: "donorType", label: "Donor Type" },
  { key: "orderId", label: "Order ID" },
  { key: "transactionId", label: "Transaction ID" },
  { key: "bankRefNo", label: "Bank Reference" },
  { key: "paymentMode", label: "Payment Mode" },
  { key: "completedAt", label: "Completed Date & Time" },
  { key: "receiptNumber", label: "Receipt Number" },
  { key: "receiptEmail", label: "Receipt Email" },
  { key: "note", label: "Note" },
];

function formatStatus(status) {
  if (["aborted", "cancelled"].includes(String(status || "").toLowerCase())) {
    return "CANCELLED";
  }
  return String(status || "unknown").toUpperCase();
}

// Donations saved before the gateway was recorded default to CCAvenue (models/DonateNowSubmission.js).
function isCcavenueDonation(record) {
  return String(record?.payment?.gateway || "CCAvenue").trim().toLowerCase() === "ccavenue";
}

function formatInr(amount) {
  const parsed = Number(amount);
  if (!Number.isFinite(parsed)) return "₹0";
  return `₹${parsed.toLocaleString("en-IN")}`;
}

function renderMaybeText(value) {
  const text = String(value ?? "").trim();
  return text || "—";
}

function buildDonationQueryParams({
  page,
  search,
  status,
  dateRange,
  includePagination = true,
}) {
  const params = new URLSearchParams();
  if (includePagination) {
    params.set("page", String(page || 1));
    params.set("limit", "20");
  }
  if (status) params.set("status", status);
  if (search) params.set("search", search);
  if (dateRange?.[0]) {
    params.set("from", dateRange[0].startOf("day").toISOString());
  }
  if (dateRange?.[1]) {
    params.set("to", dateRange[1].endOf("day").toISOString());
  }
  return params;
}

const DONATIONS_SEARCH_STORAGE_KEY = "admin-donations-search-query-v1";
const DONATIONS_STATUS_STORAGE_KEY = "admin-donations-status-filter-v1";

/**
 * Sent / Failed / Not sent / Not tracked, with the date and (in the details)
 * the reason. "Sent" stays once the donor has had a receipt; a later failed
 * resend shows underneath it.
 */
function ReceiptEmailTag({ receiptEmail, detailed = false, receiptNumber = "" }) {
  const email = receiptEmail || {};
  const when = email.lastSentAt ? formatDateTime(email.lastSentAt) : "";
  const laterFailure =
    email.lastError && email.lastFailedAt && (!email.lastSentAt || new Date(email.lastFailedAt) > new Date(email.lastSentAt));
  if (email.status === "sent") {
    return (
      <span>
        <Tag color="green" style={{ marginRight: 6 }}>Sent</Tag>
        {when}
        {detailed && email.lastSentBy ? ` · by ${email.lastSentBy}` : ""}
        {detailed && email.sendCount > 1 ? ` · sent ${email.sendCount} times` : ""}
        {detailed && laterFailure ? (
          <div style={{ color: "#a8071a", marginTop: 4 }}>
            Last resend failed {formatDateTime(email.lastFailedAt)}: {email.lastError}
          </div>
        ) : null}
      </span>
    );
  }
  if (email.status === "failed") {
    const failedAt = email.lastFailedAt || email.lastSentAt;
    return (
      <span>
        <Tag color="red" style={{ marginRight: 6 }}>Failed</Tag>
        {failedAt ? formatDateTime(failedAt) : ""}
        {detailed && email.lastError ? <div style={{ color: "#a8071a", marginTop: 4 }}>{email.lastError}</div> : null}
      </span>
    );
  }
  // Donations from before tracking: no record, though the old system emailed
  // them automatically if email was working then.
  const untracked = email.status === "untracked" || (!email.sendCount && !receiptNumber);
  if (untracked) {
    return (
      <span>
        <Tag style={{ marginRight: 6 }}>Not tracked</Tag>
        {detailed ? "From before receipt emails were tracked. Use Send receipt again if the donor needs it." : ""}
      </span>
    );
  }
  return <Tag>Not sent</Tag>;
}

/**
 * The Receipt column in the list: the number, and a small icon for the email
 * (tick = reached the donor, warning = failed, grey = not sent yet). Hover for
 * the date or the reason. Older donations with no email record get no icon;
 * the donation's details say "Not tracked".
 */
function ReceiptCell({ receiptNumber, receiptEmail }) {
  const email = receiptEmail || {};
  let icon = null;
  if (email.status === "sent") {
    const laterFailure =
      email.lastError && email.lastFailedAt && (!email.lastSentAt || new Date(email.lastFailedAt) > new Date(email.lastSentAt));
    icon = (
      <Tooltip
        title={`Emailed ${email.lastSentAt ? formatDateTime(email.lastSentAt) : ""}${laterFailure ? ". The last resend failed, see details." : ""}`}
      >
        <CheckCircleFilled style={{ color: "#389e0d" }} aria-label="Receipt emailed" />
      </Tooltip>
    );
  } else if (email.status === "failed") {
    icon = (
      <Tooltip title={`Email failed${email.lastError ? `: ${email.lastError}` : ""}`}>
        <ExclamationCircleFilled style={{ color: "#cf1322" }} aria-label="Receipt email failed" />
      </Tooltip>
    );
  } else if (email.status !== "untracked" && (email.sendCount || receiptNumber)) {
    icon = (
      <Tooltip title="Receipt not emailed yet">
        <MinusCircleOutlined style={{ color: "#bfbfbf" }} aria-label="Receipt not emailed yet" />
      </Tooltip>
    );
  }
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, whiteSpace: "nowrap" }}>
      {receiptNumber ? (
        <span style={{ fontVariantNumeric: "tabular-nums" }}>{receiptNumber}</span>
      ) : (
        <span style={{ color: "#8c8c8c" }}>Not issued</span>
      )}
      {icon}
    </span>
  );
}

export default function AdminDonationsPage() {
  // On a phone a donation is one block with its amount and status, not eight columns to scroll across.
  const onPhone = Grid.useBreakpoint().sm === false;
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState(() => {
    if (typeof window === "undefined") return "";
    const params = new URLSearchParams(window.location.search);
    return resolveAdminStoredFilter(DONATIONS_STATUS_STORAGE_KEY, params.get("status"));
  });
  const [search, setSearch] = useState(() => {
    if (typeof window === "undefined") return "";
    const params = new URLSearchParams(window.location.search);
    return resolveAdminStoredFilter(DONATIONS_SEARCH_STORAGE_KEY, params.get("search"));
  });
  // The dashboard's "Donations this month" opens with that month chosen (?month=2026-12).
  const [dateRange, setDateRange] = useState(() => {
    if (typeof window === "undefined") return null;
    const month = dayjs(new URLSearchParams(window.location.search).get("month") || "");
    return month.isValid() ? [month.startOf("month"), month.endOf("month")] : null;
  });
  const [viewItem, setViewItem] = useState(null);
  // Resending a receipt changes the record, so it needs edit access.
  const canResendReceipt = useAdminPermission("submissions.edit");
  const [resending, setResending] = useState(false);
  const [checkingGateway, setCheckingGateway] = useState(false);

  const updateReceiptEmail = (id, receiptEmail) => {
    if (!receiptEmail) return;
    setItems((current) => current.map((row) => (row._id === id ? { ...row, receiptEmail } : row)));
    setViewItem((current) => (current && current._id === id ? { ...current, receiptEmail } : current));
  };

  // Asks CCAvenue what happened to a payment that never came back to the site.
  const checkWithGateway = async (record) => {
    setCheckingGateway(true);
    try {
      const res = await fetch(`/api/admin/donations/${record._id}/gateway-status`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "check" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Couldn't check with CCAvenue");
      if (data.donation) {
        const patch = data.donation;
        setItems((current) => current.map((row) => (row._id === record._id ? { ...row, ...patch } : row)));
        setViewItem((current) => (current && current._id === record._id ? { ...current, ...patch } : current));
      }
      Modal[data.changed ? "success" : "info"]({
        title: data.changed ? "Donation updated" : "No change",
        content: data.message,
      });
    } catch (err) {
      message.error(err.message || "Couldn't check with CCAvenue");
    } finally {
      setCheckingGateway(false);
    }
  };

  const resendReceipt = (record) => {
    Modal.confirm({
      title: "Send the receipt again?",
      content: `The receipt for ${formatInr(record.amount)} goes to ${record.donor?.email || "the donor"}.`,
      okText: "Send receipt",
      cancelText: "Cancel",
      onOk: async () => {
        setResending(true);
        try {
          const res = await fetch(`/api/admin/donations/${record._id}/receipt`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "resend" }),
          });
          const data = await res.json().catch(() => ({}));
          updateReceiptEmail(record._id, data.receiptEmail);
          if (!res.ok) throw new Error(data.error || "The receipt wasn't sent");
          message.success(data.message || "Receipt sent");
        } catch (err) {
          message.error(err.message || "The receipt wasn't sent");
        } finally {
          setResending(false);
        }
      },
    });
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (search.trim()) {
      sessionStorage.setItem(DONATIONS_SEARCH_STORAGE_KEY, search);
      url.searchParams.set("search", search);
    } else {
      sessionStorage.removeItem(DONATIONS_SEARCH_STORAGE_KEY);
      url.searchParams.delete("search");
    }
    if (statusFilter) {
      sessionStorage.setItem(DONATIONS_STATUS_STORAGE_KEY, statusFilter);
      url.searchParams.set("status", statusFilter);
    } else {
      sessionStorage.removeItem(DONATIONS_STATUS_STORAGE_KEY);
      url.searchParams.delete("status");
    }
    url.searchParams.delete("month");
    window.history.replaceState(null, "", `${url.pathname}${url.search}`);
  }, [search, statusFilter]);

  const fetchDonations = (
    nextPage = page,
    nextSearch = search,
    nextStatus = statusFilter,
    nextDateRange = dateRange,
  ) => {
    setLoading(true);
    const params = buildDonationQueryParams({
      page: nextPage,
      search: nextSearch,
      status: nextStatus,
      dateRange: nextDateRange,
    });

    fetch(`/api/admin/donations?${params}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || "Failed to load donations");
        return data;
      })
      .then((data) => {
        setItems(Array.isArray(data?.items) ? data.items : []);
        setTotal(Number(data?.total) || 0);
      })
      .catch((error) => message.error(error.message || "Failed to load donations"))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchDonations(1, search, statusFilter, dateRange);
    setPage(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter, search, dateRange]);

  const columns = [
    {
      title: "Received",
      dataIndex: "createdAt",
      key: "createdAt",
      width: 120,
      render: (value) => formatDateTime(value),
    },
    {
      title: "Donor",
      key: "donor",
      width: 192,
      render: (_, row) => (
        <div style={{ overflowWrap: "anywhere" }}>
          <div style={{ fontWeight: 600 }}>{renderMaybeText(row?.donor?.name)}</div>
          <div style={{ fontSize: 12, color: "#777" }}>{renderMaybeText(row?.donor?.email)}</div>
          <div style={{ fontSize: 12, color: "#777" }}>{renderMaybeText(row?.donor?.mobile)}</div>
          {onPhone ? (
            <div style={{ marginTop: 6 }}>
              <strong style={{ marginRight: 8 }}>{formatInr(row?.amount)}</strong>
              <Tag color={STATUS_COLORS[row?.status] || "default"}>{formatStatus(row?.status)}</Tag>
              <div style={{ fontSize: 12, color: "#777" }}>{formatDateTime(row?.createdAt)}</div>
            </div>
          ) : null}
        </div>
      ),
    },
    {
      title: "Purpose",
      key: "purpose",
      width: 142,
      render: (_, row) => <div>{renderMaybeText(row?.purpose)}</div>,
    },
    {
      title: "Amount",
      dataIndex: "amount",
      key: "amount",
      width: 115,
      render: (amount) => formatInr(amount),
    },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      width: 105,
      render: (status) => (
        <Tag color={STATUS_COLORS[status] || "default"}>
          {formatStatus(status)}
        </Tag>
      ),
    },
    {
      title: "Transaction",
      key: "transaction",
      width: 180,
      render: (_, row) => (
        <div style={{ fontSize: 12, overflowWrap: "anywhere" }}>
          <div>Order: {renderMaybeText(row?.orderId)}</div>
          <div>Transaction: {renderMaybeText(row?.payment?.transactionId)}</div>
          <div>Bank Ref: {renderMaybeText(row?.payment?.bankRefNo)}</div>
        </div>
      ),
    },
    {
      title: "Receipt",
      key: "receipt",
      width: 126,
      render: (_, row) =>
        row.status === "success" ? (
          <ReceiptCell receiptNumber={row.receiptNumber} receiptEmail={row.receiptEmail} />
        ) : (
          <span style={{ color: "#bfbfbf" }}>—</span>
        ),
    },
    {
      title: "View",
      key: "actions",
      width: 64,
      fixed: "right",
      render: (_, record) => (
        <Space size={4}>
          <Tooltip title="View donation">
            <Button
              type="text"
              size="small"
              aria-label="View donation"
              icon={<EyeOutlined />}
              onClick={() => setViewItem(record)}
            />
          </Tooltip>
        </Space>
      ),
    },
  ];

  return (
    <ThemeAdminCard
      title="Donate Submissions"
      extra={
        <Space wrap style={{ justifyContent: "flex-end" }}>
          <DatePicker.RangePicker
            value={dateRange}
            onChange={(dates) => setDateRange(dates)}
            allowClear
            format="DD MMM YYYY"
            placeholder={["Start date", "End date"]}
            style={{ width: 260 }}
          />
          <Select
            placeholder="All status"
            allowClear
            style={{ width: 140 }}
            value={statusFilter || undefined}
            onChange={(value) => setStatusFilter(value || "")}
            options={[
              { value: "pending", label: "Pending" },
              { value: "success", label: "Success" },
              { value: "failed", label: "Failed" },
              { value: "cancelled", label: "Cancelled" },
              { value: "aborted", label: "Cancelled (legacy)" },
            ]}
          />
          <Input
            prefix={<SearchOutlined />}
            placeholder="Search donor/order/purpose..."
            allowClear
            style={{ width: 260 }}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <AdminExportDropdown
            exportUrl="/api/admin/donations/export"
            filters={{
              search,
              status: statusFilter,
              dateFrom: dateRange?.[0] ? dateRange[0].startOf("day").toISOString() : "",
              dateTo: dateRange?.[1] ? dateRange[1].endOf("day").toISOString() : "",
            }}
            availableColumns={DONATION_EXPORT_COLUMNS}
            defaultFilename="donations-export"
          />
          <Button
            icon={<ReloadOutlined />}
            onClick={() => fetchDonations(page, search, statusFilter, dateRange)}
          >
            Refresh
          </Button>
        </Space>
      }
    >
      <Table
        rowKey="_id"
        loading={adminTableLoading(loading)}
        locale={adminTableLocale(loading)}
        dataSource={items}
        size="middle"
        scroll={onPhone ? undefined : { x: 1044 }}
        pagination={{
          current: page,
          total,
          pageSize: 20,
          onChange: (nextPage) => {
            setPage(nextPage);
            fetchDonations(nextPage, search, statusFilter, dateRange);
          },
          showTotal: (count) => `${count} submissions`,
          showSizeChanger: false,
          responsive: true,
          showLessItems: true,
        }}
        columns={onPhone ? columns.filter((column) => ["donor", "actions"].includes(column.key)) : columns}
      />

      <Modal
        open={Boolean(viewItem)}
        onCancel={() => setViewItem(null)}
        footer={null}
        title="Donation Details"
        width={760}
      >
        {viewItem ? (
          <Descriptions column={2} bordered size="small">
            <Descriptions.Item label="Submission Date & Time" span={2}>
              {formatDateTime(viewItem.createdAt)}
            </Descriptions.Item>
            <Descriptions.Item label="Donor Name">{renderMaybeText(viewItem.donor?.name)}</Descriptions.Item>
            <Descriptions.Item label="Email">{renderMaybeText(viewItem.donor?.email)}</Descriptions.Item>
            <Descriptions.Item label="Mobile">{renderMaybeText(viewItem.donor?.mobile)}</Descriptions.Item>
            <Descriptions.Item label="PAN">{renderMaybeText(viewItem.donor?.pan)}</Descriptions.Item>
            <Descriptions.Item label="Address" span={2}>{renderMaybeText(viewItem.donor?.address)}</Descriptions.Item>
            <Descriptions.Item label="City">{renderMaybeText(viewItem.donor?.city)}</Descriptions.Item>
            <Descriptions.Item label="State">{renderMaybeText(viewItem.donor?.state)}</Descriptions.Item>
            <Descriptions.Item label="Country">{renderMaybeText(viewItem.donor?.country)}</Descriptions.Item>
            <Descriptions.Item label="Pincode">{renderMaybeText(viewItem.donor?.pincode)}</Descriptions.Item>
            <Descriptions.Item label="Purpose">{renderMaybeText(viewItem.purpose)}</Descriptions.Item>
            {Array.isArray(viewItem.schemes) && viewItem.schemes.length > 0 ? (
              <Descriptions.Item label="Selected Schemes" span={2}>
                {/* Grouped by donation type, with each type's total. */}
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {categoryBreakdown(viewItem).map((group) => (
                    <div key={group.category}>
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, fontWeight: 600 }}>
                        <Tag color={group.category === "Zakat" ? "green" : "blue"}>{group.category}</Tag>
                        <span>{formatInr(group.total)}</span>
                      </div>
                      <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 4 }}>
                        {group.schemes.map((s, idx) => (
                          <div key={`${group.category}-${idx}`}>
                            <strong>{s.schemeName}</strong>: {formatInr(s.amount)} × {s.quantity} = {formatInr(s.subtotal)}
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </Descriptions.Item>
            ) : null}
            <Descriptions.Item label="Amount">{formatInr(viewItem.amount)}</Descriptions.Item>
            <Descriptions.Item label="Payment Status">
              <Tag color={STATUS_COLORS[viewItem.status] || "default"}>
                {formatStatus(viewItem.status)}
              </Tag>
            </Descriptions.Item>
            <Descriptions.Item label="Donation Category">
              {renderMaybeText(donationCategoryLabel(viewItem))}
            </Descriptions.Item>
            <Descriptions.Item label="Zakat">{renderMaybeText(viewItem.zakat)}</Descriptions.Item>
            <Descriptions.Item label="Interest Money">{renderMaybeText(viewItem.interestMoney)}</Descriptions.Item>
            <Descriptions.Item label="Student Count">{renderMaybeText(viewItem.studentsCount)}</Descriptions.Item>
            <Descriptions.Item label="Donor Type">{renderMaybeText(viewItem.donorType)}</Descriptions.Item>
            <Descriptions.Item label="Order ID">{renderMaybeText(viewItem.orderId)}</Descriptions.Item>
            <Descriptions.Item label="Payment Gateway">{renderMaybeText(viewItem.payment?.gateway)}</Descriptions.Item>
            <Descriptions.Item label="Transaction ID">{renderMaybeText(viewItem.payment?.transactionId)}</Descriptions.Item>
            <Descriptions.Item label="Bank Reference">{renderMaybeText(viewItem.payment?.bankRefNo)}</Descriptions.Item>
            <Descriptions.Item label="Payment Mode">{renderMaybeText(viewItem.payment?.paymentMode)}</Descriptions.Item>
            <Descriptions.Item label="Completed At" span={2}>
              {viewItem.completedAt ? formatDateTime(viewItem.completedAt) : "—"}
            </Descriptions.Item>
            <Descriptions.Item label="Note" span={2}>{renderMaybeText(viewItem.note)}</Descriptions.Item>
            {viewItem.status === "success" ? (
              <>
                <Descriptions.Item label="Receipt number">
                  {viewItem.receiptNumber || "Not issued"}
                </Descriptions.Item>
                <Descriptions.Item label="Receipt email">
                  <ReceiptEmailTag receiptEmail={viewItem.receiptEmail} receiptNumber={viewItem.receiptNumber} detailed />
                </Descriptions.Item>
              </>
            ) : null}
          </Descriptions>
        ) : null}
        {viewItem && viewItem.status === "success" ? (
          <Space style={{ marginTop: 16 }} wrap>
            <Button icon={<DownloadOutlined />} href={`/api/admin/donations/${viewItem._id}/receipt`}>
              Download receipt (PDF)
            </Button>
            {canResendReceipt ? (
              <Button
                icon={<MailOutlined />}
                onClick={() => resendReceipt(viewItem)}
                loading={resending}
                disabled={!viewItem.donor?.email}
              >
                Send receipt again
              </Button>
            ) : null}
          </Space>
        ) : null}
        {viewItem && viewItem.status !== "success" && isCcavenueDonation(viewItem) && canResendReceipt ? (
          <Space direction="vertical" size={4} style={{ marginTop: 16 }}>
            <Button icon={<SyncOutlined />} onClick={() => checkWithGateway(viewItem)} loading={checkingGateway}>
              Check with CCAvenue
            </Button>
            <span style={{ fontSize: 12, color: "rgba(0, 0, 0, 0.55)" }}>
              Asks CCAvenue whether this payment went through. A confirmed payment is marked successful and the
              receipt is sent; a failed or cancelled one is marked so.
            </span>
          </Space>
        ) : null}
      </Modal>
    </ThemeAdminCard>
  );
}

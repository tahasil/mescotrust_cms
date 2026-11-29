"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Button, Dropdown, Form, Input, Modal, Segmented, Tag, Tooltip } from "antd";
import { EllipsisOutlined } from "@ant-design/icons";
import { LIMITS } from "@/lib/alumni/alumniRules";
import { formatDateTime, getConfiguredDateTimeMeta } from "@/lib/formatDate";

/** Small grey second line under a table cell's main text. */
export const SUBTEXT_STYLE = { fontSize: 12, color: "#888", lineHeight: 1.5 };

/** One line that ends in "..." when it doesn't fit its cell. */
export const ELLIPSIS_STYLE = { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 };

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function datePartsIn(date, timeZone) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "numeric",
    year: "numeric",
    timeZone,
  }).formatToParts(date);
  return Object.fromEntries(parts.map((part) => [part.type, part.value]));
}

/**
 * Short table date like "28 Sep 2026", in the site's time zone. Month names are
 * fixed so every browser shows "Sep" (some locales print "Sept").
 */
export function formatShortDate(value) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  let parts;
  try {
    parts = datePartsIn(date, getConfiguredDateTimeMeta().timeZone);
  } catch {
    parts = datePartsIn(date, "Asia/Kolkata");
  }
  const month = SHORT_MONTHS[Number(parts.month) - 1];
  if (!month) return "-";
  return `${Number(parts.day)} ${month} ${parts.year}`;
}

/** Short date for a table cell that never wraps; hovering shows the full date and time. */
export function ShortDate({ value }) {
  if (!value) return "-";
  return (
    <Tooltip title={formatDateTime(value)}>
      <span style={{ whiteSpace: "nowrap" }}>{formatShortDate(value)}</span>
    </Tooltip>
  );
}

/**
 * Renders a tab's page actions (Export, Refresh, New post) into the card header.
 * `target` is the element the Alumni page puts in the card's `extra` slot.
 */
export function HeaderActions({ target, children }) {
  if (!target) return null;
  return createPortal(<div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>{children}</div>, target);
}

/** Same confirmation a Popconfirm gave, for actions that now sit in a "More" menu. */
export function confirmAction({ title, okText, danger = false, onOk }) {
  Modal.confirm({
    title,
    okText,
    okButtonProps: danger ? { danger: true } : undefined,
    onOk,
  });
}

/**
 * "More actions" menu for a table row. Each item is
 * `{ key, label, icon, danger, divider, onClick }`; `divider` draws a line above it.
 */
export function MoreActions({ items }) {
  const list = (Array.isArray(items) ? items : []).filter(Boolean);
  if (!list.length) return null;
  const menuItems = [];
  list.forEach((item) => {
    if (item.divider && menuItems.length) menuItems.push({ type: "divider", key: `${item.key}-divider` });
    menuItems.push({ key: item.key, label: item.label, icon: item.icon, danger: item.danger });
  });
  const handleClick = ({ key, domEvent }) => {
    domEvent?.stopPropagation?.();
    list.find((item) => item.key === key)?.onClick?.();
  };
  return (
    <Dropdown trigger={["click"]} placement="bottomRight" menu={{ items: menuItems, onClick: handleClick }}>
      <Tooltip title="More actions">
        <Button type="text" size="small" icon={<EllipsisOutlined />} aria-label="More actions" />
      </Tooltip>
    </Dropdown>
  );
}

/** Keeps the row's action buttons on one line with even spacing. */
export function RowActions({ children }) {
  return <div style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "nowrap" }}>{children}</div>;
}

/** Status tag colours shared by members, posts and replies. */
export const STATUS_COLORS = {
  pending: "gold",
  approved: "green",
  published: "green",
  rejected: "red",
  archived: "default",
  hidden: "default",
};

export const REPLY_STATUS_LABELS = {
  published: "Published",
  pending: "Waiting for approval",
  hidden: "Hidden",
};

export function StatusTag({ status, labels }) {
  return <Tag color={STATUS_COLORS[status] || "default"}>{labels?.[status] || status || "-"}</Tag>;
}

/**
 * Fetch helper for the alumni admin APIs. Always skips the admin fetch cache,
 * and throws an Error carrying the API's `error` text and `fieldErrors`.
 */
export async function alumniRequest(url, { method = "GET", body, formData, fallbackError } = {}) {
  const init = { method, cache: "no-store" };
  if (formData) {
    init.body = formData;
  } else if (body !== undefined) {
    init.headers = { "Content-Type": "application/json" };
    init.body = JSON.stringify(body);
  }
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = new Error(data?.error || fallbackError || "Something went wrong. Please try again.");
    error.fieldErrors = data?.fieldErrors && typeof data.fieldErrors === "object" ? data.fieldErrors : null;
    error.status = res.status;
    throw error;
  }
  return data;
}

/** Puts API field errors (`fullName`, `job.organisation`) on the matching form fields. */
export function applyFieldErrors(form, fieldErrors) {
  if (!form || !fieldErrors) return;
  const fields = Object.entries(fieldErrors).map(([key, msg]) => ({
    name: key.split("."),
    errors: [String(msg)],
  }));
  if (fields.length) {
    form.setFields(fields);
    form.scrollToField(fields[0].name, { block: "center" });
  }
}

/** Icon-only button that always has a tooltip with its name (T3-16). */
export function IconAction({ title, icon, onClick, danger = false, loading = false, disabled = false, href, target }) {
  return (
    <Tooltip title={title}>
      <Button
        type="text"
        size="small"
        icon={icon}
        danger={danger}
        loading={loading}
        disabled={disabled}
        aria-label={title}
        onClick={onClick}
        href={href}
        target={target}
        rel={target === "_blank" ? "noopener noreferrer" : undefined}
      />
    </Tooltip>
  );
}

/**
 * Status filter with counts. `statuses` is the order to show them in;
 * "All" is added at the end with the total.
 */
export function StatusFilter({ value, onChange, statuses, labels, counts }) {
  const allCount = statuses.reduce((sum, status) => sum + (Number(counts?.[status]) || 0), 0);
  const options = [
    ...statuses.map((status) => ({
      value: status,
      label: `${labels[status] || status} (${Number(counts?.[status]) || 0})`,
    })),
    { value: "all", label: `All (${allCount})` },
  ];
  return (
    <div style={{ overflowX: "auto", maxWidth: "100%", marginBottom: 16 }}>
      <Segmented value={value} onChange={onChange} options={options} />
    </div>
  );
}

/**
 * Asks for an optional reason before marking something as not approved.
 * `onSubmit(reason)` should return a promise; the modal closes when it resolves.
 */
export function ReasonModal({ open, title, intro, okText = "Not approve", onCancel, onSubmit }) {
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) setReason("");
  }, [open]);

  const handleOk = async () => {
    setSaving(true);
    try {
      await onSubmit(reason.trim());
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      title={title}
      okText={okText}
      okButtonProps={{ danger: true, loading: saving }}
      onOk={handleOk}
      onCancel={onCancel}
      destroyOnHidden
    >
      {intro ? <p style={{ marginBottom: 12 }}>{intro}</p> : null}
      <Form layout="vertical">
        <Form.Item label="Reason (optional)" extra="This is emailed to them.">
          <Input.TextArea
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            rows={4}
            maxLength={LIMITS.reason}
            showCount
            placeholder="For example: please add the year you finished and your school."
          />
        </Form.Item>
      </Form>
    </Modal>
  );
}

/** Small layout helper so every tab's toolbar wraps the same way on narrow screens. */
export function Toolbar({ children, style }) {
  return (
    <div
      style={{
        display: "flex",
        gap: 12,
        marginBottom: 16,
        flexWrap: "wrap",
        alignItems: "center",
        ...style,
      }}
    >
      {children}
    </div>
  );
}

export function ExternalLink({ href, children }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}

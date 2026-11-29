"use client";

import { useEffect, useState } from "react";
import { Alert, Button, Form, Input, Modal, Space, Typography, message } from "antd";
import {
  DONATION_RECEIPT_EMAIL_DEFAULTS,
  DONATION_RECEIPT_EMAIL_LIMITS,
  DONATION_RECEIPT_EMAIL_PLACEHOLDERS,
} from "@/lib/emailTemplates/donationReceipt";

const API_PATH = "/api/admin/settings/donation-receipt";

/**
 * Admin > Donations > Receipt email (UAT BRD-22). Edits the wording of the
 * receipt donors get after a successful payment. Leaving a field empty keeps
 * the built-in wording. The sender address can't be changed here: it is set on
 * the server because it has to be a verified sending domain.
 */
export default function ReceiptEmailSettingsModal({ open, onClose }) {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setLoadError("");
    fetch(API_PATH, { cache: "no-store" })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data?.error || "Couldn't load the receipt email settings");
        return data;
      })
      .then((data) => {
        if (cancelled) return;
        form.setFieldsValue({
          subject: data?.subject || "",
          openingText: data?.openingText || "",
          closingText: data?.closingText || "",
        });
      })
      .catch((err) => {
        if (!cancelled) setLoadError(err?.message || "Couldn't load the receipt email settings");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, form]);

  const handleSave = async () => {
    let values;
    try {
      values = await form.validateFields();
    } catch {
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(API_PATH, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject: values.subject || "",
          openingText: values.openingText || "",
          closingText: values.closingText || "",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Couldn't save the receipt email settings");
      message.success("Receipt email saved");
      onClose?.();
    } catch (err) {
      message.error(err?.message || "Couldn't save the receipt email settings");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      title="Receipt email"
      width={680}
      footer={
        <Space>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="primary" loading={saving} disabled={loading || Boolean(loadError)} onClick={handleSave}>
            Save
          </Button>
        </Space>
      }
    >
      <Typography.Paragraph type="secondary" style={{ marginTop: 0 }}>
        This is the email donors get after a successful payment. Leave a box empty to keep the built-in wording
        shown in grey. The payment details table is always included. You can use{" "}
        {DONATION_RECEIPT_EMAIL_PLACEHOLDERS.map((item, index) => (
          <span key={item}>
            <Typography.Text code>{item}</Typography.Text>
            {index < DONATION_RECEIPT_EMAIL_PLACEHOLDERS.length - 1 ? " " : ""}
          </span>
        ))}{" "}
        and they are filled in for each donation.
      </Typography.Paragraph>
      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
        message="The sender address is set on the server"
        description="It has to be a verified sending domain, so it can't be changed here. Ask your developer if it needs to change."
      />
      {loadError ? <Alert type="error" showIcon style={{ marginBottom: 16 }} message={loadError} /> : null}
      <Form form={form} layout="vertical" disabled={loading}>
        <Form.Item
          name="subject"
          label="Subject"
          rules={[{ max: DONATION_RECEIPT_EMAIL_LIMITS.subject, message: `At most ${DONATION_RECEIPT_EMAIL_LIMITS.subject} characters` }]}
        >
          <Input placeholder={DONATION_RECEIPT_EMAIL_DEFAULTS.subject} maxLength={DONATION_RECEIPT_EMAIL_LIMITS.subject} />
        </Form.Item>
        <Form.Item
          name="openingText"
          label="Opening text"
          extra={'Shown after "Dear <donor name>," and before the payment details.'}
          rules={[{ max: DONATION_RECEIPT_EMAIL_LIMITS.openingText, message: `At most ${DONATION_RECEIPT_EMAIL_LIMITS.openingText} characters` }]}
        >
          <Input.TextArea
            rows={3}
            placeholder={DONATION_RECEIPT_EMAIL_DEFAULTS.openingText}
            maxLength={DONATION_RECEIPT_EMAIL_LIMITS.openingText}
            showCount
          />
        </Form.Item>
        <Form.Item
          name="closingText"
          label="Closing / footer text"
          extra="Shown at the bottom of the email, for example a thank-you line or a signature."
          rules={[{ max: DONATION_RECEIPT_EMAIL_LIMITS.closingText, message: `At most ${DONATION_RECEIPT_EMAIL_LIMITS.closingText} characters` }]}
        >
          <Input.TextArea
            rows={3}
            placeholder="You are receiving this email because a donation was made using this email address."
            maxLength={DONATION_RECEIPT_EMAIL_LIMITS.closingText}
            showCount
          />
        </Form.Item>
      </Form>
    </Modal>
  );
}

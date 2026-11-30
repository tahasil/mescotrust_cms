"use client";

import { useCallback, useEffect, useState } from "react";
import { Alert, Button, Form, Input, Typography, message } from "antd";
import { ReloadOutlined, SaveOutlined } from "@ant-design/icons";
import { ThemeAdminCard } from "@/styles/Theme";
import { useUnsavedChangesGuard } from "@/components/admin/forms/useUnsavedChangesGuard";
import {
  DONATION_RECEIPT_EMAIL_DEFAULTS,
  DONATION_RECEIPT_EMAIL_LIMITS,
  DONATION_RECEIPT_EMAIL_PLACEHOLDERS,
} from "@/lib/emailTemplates/donationReceipt";

const API_PATH = "/api/admin/settings/donation-receipt";

/**
 * Admin > System > Receipts (UAT BRD-22): the wording of the receipt
 * email donors get after a successful payment, and the footer of the PDF
 * receipt. Leaving a field empty keeps the built-in wording. The sender
 * address can't be changed here: it is set on the server because it has to be
 * a verified sending domain. The MESCO logo on both is a fixed file
 * (public/images/receipt-logo.jpg).
 */
export default function ReceiptSettingsForm() {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [dirty, setDirty] = useState(false);
  useUnsavedChangesGuard(dirty);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const res = await fetch(API_PATH, { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Couldn't load the donation receipt settings");
      form.setFieldsValue({
        subject: data?.subject || "",
        openingText: data?.openingText || "",
        closingText: data?.closingText || "",
        receiptFooterText: data?.receiptFooterText || "",
      });
      setDirty(false);
    } catch (err) {
      setLoadError(err?.message || "Couldn't load the donation receipt settings");
    } finally {
      setLoading(false);
    }
  }, [form]);

  useEffect(() => {
    load();
  }, [load]);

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
          receiptFooterText: values.receiptFooterText || "",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Couldn't save the donation receipt settings");
      setDirty(false);
      message.success("Donation receipt settings saved");
    } catch (err) {
      message.error(err?.message || "Couldn't save the donation receipt settings");
    } finally {
      setSaving(false);
    }
  };

  return (
    <ThemeAdminCard
      title="Donation receipts"
      extra={
        <div style={{ display: "flex", gap: 8 }}>
          <Button icon={<ReloadOutlined />} onClick={load} disabled={saving}>
            Refresh
          </Button>
          <Button
            type="primary"
            icon={<SaveOutlined />}
            loading={saving}
            disabled={loading || Boolean(loadError)}
            onClick={handleSave}
          >
            Save
          </Button>
        </div>
      }
    >
      <div style={{ maxWidth: 760 }}>
        <Typography.Paragraph type="secondary" style={{ marginTop: 0 }}>
          The receipt email goes to donors after a successful payment and again when a receipt is resent. Leave a box
          empty to keep the built-in wording shown in grey. The payment details table and the MESCO logo are always
          included. You can use{" "}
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
        <Form form={form} layout="vertical" disabled={loading} onValuesChange={() => setDirty(true)}>
          <Typography.Title level={5} style={{ marginTop: 8 }}>Receipt email</Typography.Title>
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

          <Typography.Title level={5} style={{ marginTop: 8 }}>PDF receipt</Typography.Title>
          <Form.Item
            name="receiptFooterText"
            label="PDF receipt footer"
            extra="Printed at the bottom of every page of the downloadable PDF receipt, for example the trust's registration and 80G details. Leave empty to print nothing."
            rules={[{ max: DONATION_RECEIPT_EMAIL_LIMITS.receiptFooterText, message: `At most ${DONATION_RECEIPT_EMAIL_LIMITS.receiptFooterText} characters` }]}
          >
            <Input.TextArea rows={3} maxLength={DONATION_RECEIPT_EMAIL_LIMITS.receiptFooterText} showCount />
          </Form.Item>
        </Form>
      </div>
    </ThemeAdminCard>
  );
}

"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Button,
  DatePicker,
  Form,
  Input,
  Space,
  message,
  Spin,
  Switch,
  Row,
  Col,
  Card,
  Tooltip,
  Modal,
} from "antd";
import { ArrowLeftOutlined } from "@ant-design/icons";
import Link from "next/link";
import dayjs from "dayjs";
import RichTextEditor from "@/components/admin/RichTextEditor";
import MediaPickerInput from "@/components/admin/media/MediaPickerInput";
import { SwitchSettingsCard } from "@/components/admin/SettingsCardList";
import EventRsvpFields from "@/components/admin/events/EventRsvpFields";
import EventApplicationFields from "@/components/admin/events/EventApplicationFields";
import { indiaWallClockToInstant } from "@/lib/events/applications";
import { ThemeAdminCard } from "@/styles/Theme";
import { MetaDescriptionField, MetaKeywordsField, MetaTitleField } from "@/components/admin/forms/SeoFields";
import { useSaveFeedback } from "@/components/admin/forms/saveFeedback";
import { useUnsavedChangesGuard } from "@/components/admin/forms/useUnsavedChangesGuard";
import { CONTENT_TITLE_MAX, SLUG_MAX } from "@/lib/admin/fieldLimits";

const { RangePicker } = DatePicker;
const DESKTOP_REQUIRED_WIDTH = 800;
const DESKTOP_REQUIRED_HEIGHT = 400;
const DESKTOP_REQUIRED_TEXT = `${DESKTOP_REQUIRED_WIDTH} \u00D7 ${DESKTOP_REQUIRED_HEIGHT} px`;

function slugify(text) {
  return (text || "")
    .toString()
    .toLowerCase()
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function toIsoStringOrNull(dateVal) {
  if (!dateVal || !dayjs.isDayjs(dateVal) || !dateVal.isValid()) return null;
  return dateVal.toDate().toISOString();
}

function toTimeText(dateVal) {
  if (!dateVal || !dayjs.isDayjs(dateVal) || !dateVal.isValid()) return "";
  return dateVal.format("HH:mm");
}

function getImageDimensions(imageUrl) {
  return new Promise((resolve, reject) => {
    const image = new window.Image();
    image.onload = () =>
      resolve({
        width: Number(image.naturalWidth) || 0,
        height: Number(image.naturalHeight) || 0,
      });
    image.onerror = () => reject(new Error("Failed to load image"));
    image.src = imageUrl;
  });
}

async function validateDesktopImageDimensions(_, value) {
  const imageUrl = String(value || "").trim();
  if (!imageUrl) return Promise.resolve();

  try {
    const { width, height } = await getImageDimensions(imageUrl);
    if (width === DESKTOP_REQUIRED_WIDTH && height === DESKTOP_REQUIRED_HEIGHT) {
      return Promise.resolve();
    }
    return Promise.reject(
      new Error(
        `Desktop Image must be exactly ${DESKTOP_REQUIRED_TEXT}. Selected image is ${width} \u00D7 ${height} px.`,
      ),
    );
  } catch {
    return Promise.reject(
      new Error(
        `Unable to validate desktop image size. Please use ${DESKTOP_REQUIRED_TEXT}.`,
      ),
    );
  }
}

import { useAdminAuth } from "@/components/admin/AdminAuthContext";
import { Tag } from "antd";
import { EVENT_LINK_ERROR, EVENT_LINK_PATTERN } from "@/lib/formValidation";

export default function AdminEventNewPage() {
  const auth = useAdminAuth();
  const normalizedRole = String(auth?.roleKey || auth?.role || "").trim().toLowerCase();
  const isAdmin = normalizedRole === "admin" || normalizedRole === "super_admin";

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form] = Form.useForm();
  const isOnline = Form.useWatch("isOnline", form);
  const status = Form.useWatch("status", form);
  const [dirty, setDirty] = useState(false);
  const markDirty = useCallback(() => setDirty(true), []);
  const guard = useUnsavedChangesGuard(dirty);
  const feedback = useSaveFeedback({ form });

  useEffect(() => {
    form.setFieldsValue({ status: "draft", isOnline: false, featured: false, rsvpEnabled: false });
    setLoading(false);
  }, [form]);

  const onFinish = (values) => {
    if (values.status !== "published" || values.eventDateRange?.[0]) return createEvent(values);
    return Modal.confirm({
      title: "Publish without a date?",
      content: "This event has no date yet. Visitors will see it with the upcoming events, with no date.",
      okText: "Publish anyway",
      cancelText: "Add a date first",
      onOk: () => createEvent(values),
    });
  };

  const createEvent = async (values) => {
    setSaving(true);
    feedback.clear();
    try {
      const [startDateValue, endDateValue] = Array.isArray(values.eventDateRange)
        ? values.eventDateRange
        : [];
      const startT = toTimeText(startDateValue);
      const endT = toTimeText(endDateValue);
      const timeStr =
        startT && endT ? `${startT} - ${endT}` : startT || endT || "";

      const res = await fetch("/api/admin/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...values,
          description: values.description || "",
          content: values.content || "",
          featuredImageDesktop: values.featuredImageDesktop || "",
          featuredImageMobile: values.featuredImageMobile || "",
          startDate: toIsoStringOrNull(startDateValue),
          endDate: toIsoStringOrNull(endDateValue),
          time: timeStr,
          location: values.isOnline ? "" : values.location || "",
          isOnline: !!values.isOnline,
          featured: values.featured === true,
          eventLink: values.eventLink || "",
          // The picker's time is India time (see EventApplicationFields).
          applicationDeadline: values.rsvpEnabled
            ? null
            : indiaWallClockToInstant(values.applicationDeadline?.toDate?.() || null),
          meta: {
            metaTitle: values.metaTitle,
            metaDescription: values.metaDescription,
            metaKeywords: values.metaKeywords,
          },
        }),
      });
      if (!res.ok) {
        await feedback.failFromResponse(res, "Could not create the event");
        return;
      }
      const data = await res.json().catch(() => ({}));
      message.success("Event created");
      if (data?._id) guard.leave(`/admin/events/${data._id}`);
      else guard.leave("/admin/events");
    } catch (err) {
      feedback.failFromException(err, "Could not create the event");
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Spin size="large" />;

  return (
    <ThemeAdminCard
      title={
        <>
          <Link href="/admin/events" style={{ marginRight: 8 }}>
            <Tooltip title="Back to events">
              <Button
                icon={<ArrowLeftOutlined />}
                type="text"
                aria-label="Back to events"
              />
            </Tooltip>
          </Link>
          <span>Add Event</span>
        </>
      }
      extra={
        <Space size={8} wrap style={{ justifyContent: "flex-end", alignItems: "center" }}>
          <span>Status:</span>
          {isAdmin ? (
            <Switch
              checked={status === "published"}
              checkedChildren="Published"
              unCheckedChildren="Draft"
              onChange={(checked) =>
                {
                  form.setFieldValue("status", checked ? "published" : "draft");
                  markDirty();
                }
              }
            />
          ) : (
            <Tag color="default">Draft</Tag>
          )}
        </Space>
      }
    >
      {feedback.alert}
      <Form
        form={form}
        layout="vertical"
        size="large"
        scrollToFirstError
        onValuesChange={(changed) => {
          if (Object.keys(changed).some((key) => key !== "content")) markDirty();
        }}
        onFinish={onFinish}
        onFinishFailed={feedback.onFinishFailed}
      >
        <Row gutter={[16, 16]}>
          <Form.Item name="status" hidden initialValue="draft">
            <Input />
          </Form.Item>

          <Col xs={24} sm={12} xl={6}>
            <Form.Item
              name="title"
              label="Title"
              rules={[{ required: true, whitespace: true, message: "Please enter the event title" }]}
            >
              <Input
                maxLength={CONTENT_TITLE_MAX}
                showCount
                onChange={(e) => {
                  form.setFieldValue("slug", slugify(e.target.value));
                }}
              />
            </Form.Item>
          </Col>
          <Col xs={24} sm={12} xl={6}>
            <Form.Item
              name="slug"
              label="Slug"
              rules={[{ required: true, whitespace: true, message: "Type an address with letters and numbers" }]}
              extra="Auto-generated from title."
            >
              <Input maxLength={SLUG_MAX} />
            </Form.Item>
          </Col>
          <Col xs={24} sm={12} xl={6}>
            <Form.Item
              name="eventLink"
              label="Event / registration link"
              rules={[
                {
                  pattern: EVENT_LINK_PATTERN,
                  message: EVENT_LINK_ERROR,
                },
              ]}
            >
              <Input placeholder="https://..." />
            </Form.Item>
          </Col>
          <Col xs={24} sm={12} xl={6}>
            <Form.Item name="location" label="Location">
              <Input
                disabled={isOnline}
                placeholder={isOnline ? "Online event" : "Venue or address"}
              />
            </Form.Item>
          </Col>

          <Col xs={24} sm={12} xl={12}>
            <Form.Item
              name="eventDateRange"
              label="Event date & time range"
              extra="Pick from the calendar, or type for example 20-01-2027 10:00."
              rules={[
                {
                  validator: (_, range) =>
                    range?.[0] && range?.[1] && range[1].isBefore(range[0])
                      ? Promise.reject(new Error("The end must be after the start."))
                      : Promise.resolve(),
                },
              ]}
            >
              <RangePicker
                showTime={{ format: "HH:mm" }}
                needConfirm={false}
                order={false}
                format={["DD-MM-YYYY HH:mm", "DD/MM/YYYY HH:mm", "YYYY-MM-DD HH:mm"]}
                style={{ width: "100%" }}
                placeholder={["Start date & time", "End date & time"]}
              />
            </Form.Item>
          </Col>
          <Col xs={24} sm={12} xl={6}>
            <Form.Item name="isOnline" label="Online event" valuePropName="checked">
              <Switch />
            </Form.Item>
          </Col>
          <Col xs={24} sm={12} xl={6}>
            <SwitchSettingsCard
              title="Event Options"
              items={[
                {
                  name: "featured",
                  label: "Featured Event",
                  tooltip: "Show this event in the Events Slider when it is published.",
                  checkedChildren: "On",
                  unCheckedChildren: "Off",
                },
              ]}
            />
          </Col>

          <Col span={24}>
            <EventRsvpFields />
            <EventApplicationFields />
          </Col>

          <Col xs={24} sm={12} xl={12}>
            <MetaTitleField />
          </Col>
          <Col xs={24} sm={12} xl={12}>
            <MetaDescriptionField rows={2} />
          </Col>
          <Col xs={24} sm={12} xl={12}>
            <MetaKeywordsField />
          </Col>

          <Col span={24}>
            <Row gutter={[16, 16]}>
              <Col xs={24} xl={12}>
                <Form.Item name="description" label="Short description">
                  <Input.TextArea
                    rows={3}
                    placeholder="Short description for listings"
                  />
                </Form.Item>
                <Form.Item
                  name="content"
                  label="Description"
                  style={{ marginBottom: 0 }}
                >
                  <RichTextEditor onUserEdit={markDirty} />
                </Form.Item>
              </Col>

              <Col xs={24} xl={12}>
                <Card title="Featured Images" size="small">
                  <Row gutter={[12, 12]}>
                    <Col xs={24} md={12}>
                      <Card title="Desktop Image" size="small">
                        <Form.Item
                          name="featuredImageDesktop"
                          validateTrigger={["onChange", "onBlur"]}
                          rules={[{ validator: validateDesktopImageDimensions }]}
                          style={{ marginBottom: 0 }}
                        >
                          <MediaPickerInput
                            placeholder="/media/..."
                            uiVariant="stacked"
                            cropWidth={DESKTOP_REQUIRED_WIDTH}
                            cropHeight={DESKTOP_REQUIRED_HEIGHT}
                            hintText={`Required size: ${DESKTOP_REQUIRED_TEXT}`}
                          />
                        </Form.Item>
                      </Card>
                    </Col>
                    <Col xs={24} md={12}>
                      <Card title="Mobile Image" size="small">
                        <Form.Item name="featuredImageMobile" style={{ marginBottom: 0 }}>
                          <MediaPickerInput
                            placeholder="/media/..."
                            uiVariant="stacked"
                            hintText="Optional for mobile"
                          />
                        </Form.Item>
                      </Card>
                    </Col>
                  </Row>
                </Card>
              </Col>
            </Row>
          </Col>

          <Col span={24}>
            <Form.Item style={{ marginBottom: 0 }}>
              <div style={{ display: "flex", justifyContent: "flex-end", width: "100%" }}>
                <Space wrap>
                  <Button type="primary" htmlType="submit" loading={saving}>
                    Create
                  </Button>
                </Space>
              </div>
            </Form.Item>
          </Col>
        </Row>
      </Form>
    </ThemeAdminCard>
  );
}

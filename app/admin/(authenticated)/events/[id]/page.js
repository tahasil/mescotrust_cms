"use client";

import { useState, useEffect, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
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
  Tag,
  Alert,
  Modal,
  Select,
  Tooltip,
} from "antd";
import {
  ArrowLeftOutlined,
  SendOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  ExclamationCircleOutlined,
  GlobalOutlined,
} from "@ant-design/icons";
import Link from "next/link";
import dayjs from "dayjs";
import RichTextEditor from "@/components/admin/RichTextEditor";
import MediaPickerInput from "@/components/admin/media/MediaPickerInput";
import { SwitchSettingsCard } from "@/components/admin/SettingsCardList";
import EventRsvpFields from "@/components/admin/events/EventRsvpFields";
import EventApplicationFields from "@/components/admin/events/EventApplicationFields";
import { indiaWallClockToInstant, instantToIndiaWallClock } from "@/lib/events/applications";
import { ThemeAdminCard } from "@/styles/Theme";
import LoadFailed from "@/components/admin/loading/LoadFailed";
import { useAdminAuth } from "@/components/admin/AdminAuthContext";
import { CONTENT_STATUSES, getContentStatusMeta, statusSwitchOptions } from "@/lib/workflow/constants";
import { MetaDescriptionField, MetaKeywordsField, MetaTitleField } from "@/components/admin/forms/SeoFields";
import { useSaveFeedback } from "@/components/admin/forms/saveFeedback";
import { useUnsavedChangesGuard } from "@/components/admin/forms/useUnsavedChangesGuard";
import { CONTENT_TITLE_MAX, SLUG_MAX } from "@/lib/admin/fieldLimits";
import { EVENT_LINK_ERROR, EVENT_LINK_PATTERN } from "@/lib/formValidation";

const { RangePicker } = DatePicker;
const DESKTOP_REQUIRED_WIDTH = 800;
const DESKTOP_REQUIRED_HEIGHT = 400;
const DESKTOP_REQUIRED_TEXT = `${DESKTOP_REQUIRED_WIDTH} \u00D7 ${DESKTOP_REQUIRED_HEIGHT} px`;

function toDateTimeValue(v, fallbackTime = "") {
  if (!v) return undefined;
  const base = dayjs(v);
  if (!base.isValid()) return undefined;

  const match = fallbackTime
    .toString()
    .trim()
    .match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return base;

  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (
    Number.isNaN(hours) ||
    Number.isNaN(minutes) ||
    hours < 0 ||
    hours > 23 ||
    minutes < 0 ||
    minutes > 59
  ) {
    return base;
  }

  return base.hour(hours).minute(minutes).second(0).millisecond(0);
}

function parseTimeRangeString(s) {
  const raw = (s || "").toString().trim();
  if (!raw) return { start: "", end: "" };
  const parts = raw
    .split(/\u2013|-|to/i)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length >= 2) return { start: parts[0], end: parts[1] };
  return { start: raw, end: "" };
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

export default function AdminEventEditPage() {
  const params = useParams();
  const router = useRouter();
  const id = params.id;
  const auth = useAdminAuth();

  const normalizedRole = String(auth?.roleKey || auth?.role || "").trim().toLowerCase();
  const isAdmin = normalizedRole === "admin" || normalizedRole === "super_admin";
  const isAuthor = normalizedRole === "author";
  const currentEmail = String(auth?.email || "").trim().toLowerCase();
  const currentUserId = String(auth?.userId || "").trim();

  const [eventData, setEventData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [form] = Form.useForm();
  const isOnline = Form.useWatch("isOnline", form);
  const [dirty, setDirty] = useState(false);
  const markDirty = useCallback(() => setDirty(true), []);
  useUnsavedChangesGuard(dirty);
  const feedback = useSaveFeedback({ form });

  const isOwner = () => {
    if (!eventData) return false;
    const docCreatedBy = String(eventData.createdBy || "").trim().toLowerCase();
    const docCreatorId = eventData.creatorId ? String(eventData.creatorId).trim() : "";
    if (currentEmail && docCreatedBy && currentEmail === docCreatedBy) return true;
    if (currentUserId && docCreatorId && currentUserId === docCreatorId) return true;
    return false;
  };

  const loadEvent = async () => {
    try {
      const res = await fetch(`/api/admin/events/${id}`);
      if (!res.ok) {
        if (res.status === 404 || res.status === 403) {
          message.error("Event not found or access denied");
          router.push("/admin/events");
          return;
        }
        setLoadFailed(true);
        return;
      }
      const data = await res.json();
      setEventData(data);

      const initialSource =
        isAuthor && data.status === CONTENT_STATUSES.PUBLISHED && data.pendingRevision?.hasPendingRevision && data.pendingRevision?.data
          ? data.pendingRevision.data
          : data;

      const tr = parseTimeRangeString(initialSource.time);
      const startDateValue = toDateTimeValue(initialSource.startDate, tr.start);
      const endDateValue = toDateTimeValue(initialSource.endDate, tr.end);

      form.setFieldsValue({
        title: initialSource.title,
        slug: initialSource.slug,
        description: initialSource.description,
        content: initialSource.content,
        featuredImageDesktop: initialSource.featuredImageDesktop,
        featuredImageMobile: initialSource.featuredImageMobile,
        isOnline: initialSource.isOnline,
        featured: initialSource.featured,
        eventLink: initialSource.eventLink,
        rsvpEnabled: initialSource.rsvpEnabled === true,
        rsvpCapacity: initialSource.rsvpCapacity ?? null,
        rsvpClosesAt: initialSource.rsvpClosesAt ? dayjs(initialSource.rsvpClosesAt) : null,
        applicationDeadline: initialSource.applicationDeadline
          ? dayjs(instantToIndiaWallClock(initialSource.applicationDeadline))
          : null,
        location: initialSource.location,
        eventDateRange:
          startDateValue || endDateValue
            ? [startDateValue || undefined, endDateValue || undefined]
            : undefined,
        tags: Array.isArray(initialSource.tags) ? initialSource.tags : [],
        metaTitle: initialSource.meta?.metaTitle,
        metaDescription: initialSource.meta?.metaDescription,
        metaKeywords: initialSource.meta?.metaKeywords,
      });
      setDirty(false);
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!id) return;
    loadEvent();
  }, [id, form, router]);

  // Returns the server's answer, or null when the edits couldn't be saved.
  const saveEdits = async (values, submitForReview = false) => {
    setSaving(true);
    feedback.clear();
    try {
      const range = Array.isArray(values.eventDateRange)
        ? values.eventDateRange
        : [];
      const startVal = range[0];
      const endVal = range[1];
      const startDate = toIsoStringOrNull(startVal);
      const endDate = toIsoStringOrNull(endVal);
      const startTimeText = toTimeText(startVal);
      const endTimeText = toTimeText(endVal);
      const time =
        startTimeText && endTimeText
          ? `${startTimeText} - ${endTimeText}`
          : startTimeText || endTimeText || "";

      // Status is never sent from a normal save: it only changes through the
      // workflow actions (Publish, Unpublish, Approve, Submit for Review...),
      // so saving a published event keeps it published.
      const { status: _ignoredStatus, eventDateRange: _range, ...fields } = values;
      const res = await fetch(`/api/admin/events/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...fields,
          startDate,
          endDate,
          time,
          featuredImageDesktop: values.featuredImageDesktop || "",
          featuredImageMobile: values.featuredImageMobile || "",
          tags: Array.isArray(values.tags) ? values.tags : [],
          // The picker's time is India time (see EventApplicationFields).
          applicationDeadline: values.rsvpEnabled
            ? null
            : indiaWallClockToInstant(values.applicationDeadline?.toDate?.() || null),
          meta: {
            metaTitle: values.metaTitle,
            metaDescription: values.metaDescription,
            metaKeywords: values.metaKeywords,
          },
          submitForReview: Boolean(submitForReview),
        }),
      });
      if (!res.ok) {
        await feedback.failFromResponse(res, "Could not save the event");
        return null;
      }
      const data = await res.json().catch(() => ({}));
      setDirty(false);
      return data;
    } catch (err) {
      feedback.failFromException(err, "Could not save the event");
      return null;
    } finally {
      setSaving(false);
    }
  };

  const onFinish = async (values, submitForReview = false) => {
    const data = await saveEdits(values, submitForReview);
    if (!data) return;
    message.success(data.message || (submitForReview ? "Submitted for Admin review" : "Saved"));
    loadEvent();
  };

  const handleWorkflowAction = async (action, comments = "", reason = "") => {
    setActionLoading(true);
    try {
      // The form reloads after a status change, so edits are saved first.
      if (dirty) {
        const values = await form.validateFields().catch((err) => {
          if (err?.errorFields) feedback.onFinishFailed(err);
          return null;
        });
        if (!values || !(await saveEdits(values))) return;
      }
      const res = await fetch(`/api/admin/events/${id}/workflow`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, comments, reason }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        message.error(data.error || "The status couldn't be changed");
        return;
      }
      message.success(data.message || "Done.");
      loadEvent();
    } catch {
      message.error("The status couldn't be changed. Please try again.");
    } finally {
      setActionLoading(false);
    }
  };

  const publish = () => {
    if (form.getFieldValue("eventDateRange")?.[0]) return handleWorkflowAction("publish");
    return Modal.confirm({
      title: "Publish without a date?",
      content: "This event has no date yet. Visitors will see it with the upcoming events, with no date.",
      okText: "Publish anyway",
      cancelText: "Add a date first",
      onOk: () => handleWorkflowAction("publish"),
    });
  };

  const confirmUnpublish = () =>
    Modal.confirm({
      title: "Take this event off the website?",
      content: "Visitors won't see it any more. It becomes a draft, and you can publish it again later.",
      okText: "Unpublish",
      okButtonProps: { danger: true },
      onOk: () => handleWorkflowAction("unpublish"),
    });

  const promptRequestChanges = () => {
    let inputComments = "";
    Modal.confirm({
      title: "Request Changes on Event",
      content: (
        <div style={{ marginTop: 12 }}>
          <p style={{ marginBottom: 6, fontSize: 13, color: "rgba(0,0,0,0.65)" }}>
            Provide comments on what needs modification:
          </p>
          <Input.TextArea
            rows={3}
            placeholder="e.g. Please update location details and timing..."
            onChange={(e) => {
              inputComments = e.target.value;
            }}
          />
        </div>
      ),
      okText: "Request Changes",
      onOk: async () => {
        if (!inputComments.trim()) {
          message.error("Comments are required");
          return Promise.reject();
        }
        await handleWorkflowAction("request_changes", inputComments);
      },
    });
  };

  const promptReject = () => {
    let inputReason = "";
    Modal.confirm({
      title: "Reject Event",
      content: (
        <div style={{ marginTop: 12 }}>
          <p style={{ marginBottom: 6, fontSize: 13, color: "rgba(0,0,0,0.65)" }}>
            Specify the reason for rejection:
          </p>
          <Input.TextArea
            rows={3}
            placeholder="e.g. Event details are incomplete or not verified..."
            onChange={(e) => {
              inputReason = e.target.value;
            }}
          />
        </div>
      ),
      okText: "Reject",
      okType: "danger",
      onOk: async () => {
        if (!inputReason.trim()) {
          message.error("Rejection reason is required");
          return Promise.reject();
        }
        await handleWorkflowAction("reject", "", inputReason);
      },
    });
  };

  if (loading) return <Spin size="large" />;
  if (!eventData) return loadFailed ? <LoadFailed /> : null;

  const statusMeta = getContentStatusMeta(eventData.status);
  const isLocked = isAuthor && eventData.status === CONTENT_STATUSES.PENDING_REVIEW;
  const isPublished = eventData.status === CONTENT_STATUSES.PUBLISHED;
  const hasRevision = Boolean(eventData.pendingRevision?.hasPendingRevision);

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
          <span>Edit Event</span>
        </>
      }
      extra={
        <Space size={8} wrap style={{ justifyContent: "flex-end", alignItems: "center" }}>
          <span>Status:</span>
          {isAdmin ? (
            <Select
              value={eventData.status}
              style={{ width: 160 }}
              aria-label="Status"
              onChange={(val) => {
                if (val === CONTENT_STATUSES.PUBLISHED) publish();
                else if (val === CONTENT_STATUSES.DRAFT && isPublished) confirmUnpublish();
                else if (val === CONTENT_STATUSES.DRAFT) handleWorkflowAction("unpublish");
              }}
              options={statusSwitchOptions(eventData.status)}
            />
          ) : (
            <Tag color={statusMeta.tagColor} style={{ fontSize: 13, padding: "3px 10px" }}>
              {statusMeta.label}
            </Tag>
          )}

          {hasRevision && (
            <Tag color="purple">Revision Pending Review</Tag>
          )}
        </Space>
      }
    >
      {feedback.alert}

      {/* Workflow Status Banners */}
      {eventData.status === CONTENT_STATUSES.CHANGES_REQUESTED && eventData.reviewComments && (
        <Alert
          message="Changes Requested by Admin"
          description={eventData.reviewComments}
          type="warning"
          showIcon
          icon={<ExclamationCircleOutlined />}
          style={{ marginBottom: 20 }}
        />
      )}

      {eventData.status === CONTENT_STATUSES.REJECTED && eventData.rejectionReason && (
        <Alert
          message="Event Rejected by Admin"
          description={eventData.rejectionReason}
          type="error"
          showIcon
          icon={<CloseCircleOutlined />}
          style={{ marginBottom: 20 }}
        />
      )}

      {isLocked && (
        <Alert
          message="Locked for Review"
          description="This event was submitted for Admin review and cannot be modified until an Admin reviews it."
          type="info"
          showIcon
          style={{ marginBottom: 20 }}
        />
      )}

      {isPublished && isAuthor && (
        <Alert
          message="Published Content Protection"
          description="This event is currently live on the public website. Any changes you make will be held as a pending revision for Admin review; the live website will continue showing the published version."
          type="info"
          showIcon
          icon={<GlobalOutlined />}
          style={{ marginBottom: 20 }}
        />
      )}

      <Form
        form={form}
        layout="vertical"
        size="large"
        disabled={isLocked}
        scrollToFirstError
        onValuesChange={(changed) => {
          // Rich text "content" counts only when the user edits it (see onUserEdit).
          if (Object.keys(changed).some((key) => key !== "content")) markDirty();
        }}
        onFinish={(values) => onFinish(values, false)}
        onFinishFailed={feedback.onFinishFailed}
      >
        <Row gutter={[16, 16]}>
          <Col xs={24} sm={12} xl={6}>
            <Form.Item
              name="title"
              label="Title"
              rules={[{ required: true, whitespace: true, message: "Please enter the event title" }]}
            >
              <Input maxLength={CONTENT_TITLE_MAX} showCount />
            </Form.Item>
          </Col>
          <Col xs={24} sm={12} xl={6}>
            <Form.Item
              name="slug"
              label="Slug"
              rules={[{ required: true, whitespace: true, message: "Type an address with letters and numbers" }]}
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
            <Form.Item
              name="isOnline"
              label="Online event"
              valuePropName="checked"
            >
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

          <Col xs={24} sm={12} xl={6}>
            <MetaTitleField />
          </Col>
          <Col xs={24} sm={12} xl={12}>
            <MetaDescriptionField rows={2} />
          </Col>
          <Col xs={24} sm={12} xl={6}>
            <MetaKeywordsField extra="Comma separated. Example: education, charity, youth" />
          </Col>
          <Col xs={24} sm={12} xl={6}>
            <Form.Item name="tags" label="Tags" extra="Press Enter after each tag">
              <Select mode="tags" placeholder="Add tags" tokenSeparators={[","]} />
            </Form.Item>
          </Col>

          <Col span={24}>
            <Row gutter={[16, 16]}>
              <Col xs={24} xl={12}>
                <Form.Item name="description" label="Short description">
                  <Input.TextArea rows={3} />
                </Form.Item>
                <Form.Item name="content" label="Description">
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
                          extra="Primary image for social sharing previews."
                        >
                          <MediaPickerInput
                            placeholder="/media/..."
                            uiVariant="stacked"
                            showVariants={false}
                            cropWidth={DESKTOP_REQUIRED_WIDTH}
                            cropHeight={DESKTOP_REQUIRED_HEIGHT}
                            hintText={`Required size: ${DESKTOP_REQUIRED_TEXT}`}
                          />
                        </Form.Item>
                      </Card>
                    </Col>
                    <Col xs={24} md={12}>
                      <Card title="Mobile Image" size="small">
                        <Form.Item
                          name="featuredImageMobile"
                          extra="Used as social sharing fallback image when desktop image is missing."
                        >
                          <MediaPickerInput
                            placeholder="/media/..."
                            uiVariant="stacked"
                            showVariants={false}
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

          {/* Action Footer */}
          <Col span={24}>
            <Form.Item style={{ marginBottom: 0 }}>
              <div style={{ display: "flex", justifyContent: "flex-end", width: "100%" }}>
                <Space wrap>
                  {/* Author actions */}
                  {isAuthor && isOwner() && !isLocked && (
                    <>
                      <Button type="default" htmlType="submit" loading={saving}>
                        {isPublished ? "Save Revision Draft" : "Save Draft"}
                      </Button>
                      <Button
                        type="primary"
                        icon={<SendOutlined />}
                        loading={saving}
                        onClick={() => {
                          form
                            .validateFields()
                            .then((vals) => onFinish(vals, true))
                            .catch((err) => {
                              if (err?.errorFields) feedback.onFinishFailed(err);
                            });
                        }}
                        style={{ backgroundColor: "#fa8c16", borderColor: "#fa8c16" }}
                      >
                        {eventData.status === CONTENT_STATUSES.CHANGES_REQUESTED ? "Resubmit for Review" : "Submit for Review"}
                      </Button>
                    </>
                  )}

                  {/* Admin actions */}
                  {isAdmin && (
                    <>
                      <Button type="default" htmlType="submit" loading={saving}>
                        Save Changes
                      </Button>

                      {(eventData.status === CONTENT_STATUSES.PENDING_REVIEW || hasRevision) && (
                        <>
                          <Button
                            type="primary"
                            icon={<CheckCircleOutlined />}
                            loading={actionLoading}
                            onClick={() => handleWorkflowAction("approve")}
                            style={{ backgroundColor: "#13c2c2", borderColor: "#13c2c2" }}
                          >
                            Approve
                          </Button>
                          <Button
                            type="default"
                            loading={actionLoading}
                            onClick={promptRequestChanges}
                            style={{ color: "#fa8c16", borderColor: "#fa8c16" }}
                          >
                            Request Changes
                          </Button>
                          <Button
                            type="primary"
                            danger
                            icon={<CloseCircleOutlined />}
                            loading={actionLoading}
                            onClick={promptReject}
                          >
                            Reject
                          </Button>
                        </>
                      )}

                      {[CONTENT_STATUSES.DRAFT, CONTENT_STATUSES.APPROVED].includes(eventData.status) && (
                        <Button
                          type="primary"
                          icon={<GlobalOutlined />}
                          loading={actionLoading}
                          onClick={publish}
                          style={{ backgroundColor: "#52c41a", borderColor: "#52c41a" }}
                        >
                          Publish Event
                        </Button>
                      )}

                      {isPublished && (
                        <Button
                          type="default"
                          danger
                          loading={actionLoading}
                          onClick={confirmUnpublish}
                        >
                          Unpublish
                        </Button>
                      )}
                    </>
                  )}
                </Space>
              </div>
            </Form.Item>
          </Col>
        </Row>
      </Form>
    </ThemeAdminCard>
  );
}

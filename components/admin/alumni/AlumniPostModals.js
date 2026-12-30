"use client";

import { useEffect, useState } from "react";
import dayjs from "dayjs";
import {
  Alert,
  Button,
  Col,
  DatePicker,
  Descriptions,
  Form,
  Input,
  Modal,
  Row,
  Select,
  Space,
  Switch,
  Tag,
  Upload,
  message,
} from "antd";
import { DeleteOutlined, UploadOutlined } from "@ant-design/icons";
import { formatDate, formatDateTime } from "@/lib/formatDate";
import {
  JOB_WORK_TYPES,
  LIMITS,
  POST_STATUS_LABELS,
  POST_TYPES,
  POST_TYPE_LABELS,
} from "@/lib/alumni/alumniRules";
import { ExternalLink, StatusTag, alumniRequest, applyFieldErrors } from "@/components/admin/alumni/alumniAdminShared";
import { useAskBeforeClose } from "@/components/admin/forms/useAskBeforeClose";

const IMAGE_MAX_BYTES = 5 * 1024 * 1024;
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

export const POST_TYPE_COLORS = { job: "blue", story: "magenta", community: "cyan", meetup: "orange" };

export function PostTypeTag({ type }) {
  return <Tag color={POST_TYPE_COLORS[type] || "default"}>{POST_TYPE_LABELS[type] || type || "-"}</Tag>;
}

export function postAuthorName(post) {
  return post?.authorType === "admin" ? "MESCO" : post?.authorName || "Alumni member";
}

const workTypeLabel = (value) => JOB_WORK_TYPES.find((item) => item.value === value)?.label || value || "-";

/** One post in full, with its job or meetup details. */
export function AlumniPostViewModal({ post, open, onClose, actions }) {
  return (
    <Modal
      open={open}
      title={post ? post.title : "Post"}
      onCancel={onClose}
      width={820}
      footer={
        <Space wrap style={{ justifyContent: "flex-end", width: "100%" }}>
          {actions}
          <Button onClick={onClose}>Close</Button>
        </Space>
      }
    >
      {post ? (
        <>
          <Space wrap style={{ marginBottom: 16 }}>
            <PostTypeTag type={post.type} />
            <StatusTag status={post.status} labels={POST_STATUS_LABELS} />
            {post.job?.closed ? <Tag>Closed for applications</Tag> : null}
          </Space>

          {post.status === "rejected" && post.rejectionReason ? (
            <Alert
              type="warning"
              showIcon
              style={{ marginBottom: 16 }}
              message="Reason given when not approved"
              description={<div style={{ whiteSpace: "pre-wrap" }}>{post.rejectionReason}</div>}
            />
          ) : null}

          {post.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={post.imageUrl}
              alt=""
              style={{ display: "block", maxWidth: "100%", maxHeight: 320, borderRadius: 8, marginBottom: 16 }}
            />
          ) : null}

          <div style={{ whiteSpace: "pre-wrap", marginBottom: 16, lineHeight: 1.6 }}>{post.body}</div>

          <Descriptions bordered size="small" column={{ xs: 1, sm: 2, md: 2, lg: 2, xl: 2, xxl: 2 }}>
            <Descriptions.Item label="Written by">
              {postAuthorName(post)}
              {post.authorType !== "admin" && post.authorEmail ? (
                <div style={{ fontSize: 12, color: "#888" }}>{post.authorEmail}</div>
              ) : null}
            </Descriptions.Item>
            <Descriptions.Item label="Replies">{post.replyCount}</Descriptions.Item>
            <Descriptions.Item label="Sent">{post.createdAt ? formatDateTime(post.createdAt) : "-"}</Descriptions.Item>
            <Descriptions.Item label="Published">{post.publishedAt ? formatDateTime(post.publishedAt) : "-"}</Descriptions.Item>

            {post.job ? (
              <>
                <Descriptions.Item label="Organisation">{post.job.organisation || "-"}</Descriptions.Item>
                <Descriptions.Item label="Location">{post.job.location || "-"}</Descriptions.Item>
                <Descriptions.Item label="Type of work">{workTypeLabel(post.job.workType)}</Descriptions.Item>
                <Descriptions.Item label="Applications close">
                  {post.job.closesAt ? formatDate(post.job.closesAt) : "No closing date"}
                </Descriptions.Item>
                <Descriptions.Item label="Apply by link">
                  {post.job.applyUrl ? <ExternalLink href={post.job.applyUrl}>{post.job.applyUrl}</ExternalLink> : "-"}
                </Descriptions.Item>
                <Descriptions.Item label="Apply by email">
                  {post.job.applyEmail ? <a href={`mailto:${post.job.applyEmail}`}>{post.job.applyEmail}</a> : "-"}
                </Descriptions.Item>
              </>
            ) : null}

            {post.meetup ? (
              <>
                <Descriptions.Item label="Date and time">
                  {post.meetup.startsAt ? formatDateTime(post.meetup.startsAt) : "-"}
                </Descriptions.Item>
                <Descriptions.Item label="Where">{post.meetup.isOnline ? "Online" : "In person"}</Descriptions.Item>
                <Descriptions.Item label="City">{post.meetup.city || "-"}</Descriptions.Item>
                <Descriptions.Item label="Venue">{post.meetup.venue || "-"}</Descriptions.Item>
                <Descriptions.Item label="Joining link" span={2}>
                  {post.meetup.joinUrl ? <ExternalLink href={post.meetup.joinUrl}>{post.meetup.joinUrl}</ExternalLink> : "-"}
                </Descriptions.Item>
              </>
            ) : null}

            <Descriptions.Item label="Last reviewed by">{post.reviewedBy || "-"}</Descriptions.Item>
            <Descriptions.Item label="On the website">
              {post.status === "published" ? (
                <ExternalLink href={`/alumni/posts/${post.id}`}>Open the post</ExternalLink>
              ) : (
                "Not visible until it's published"
              )}
            </Descriptions.Item>
          </Descriptions>
        </>
      ) : null}
    </Modal>
  );
}

function postFormValues(post) {
  if (!post) return { type: "story", meetup: { isOnline: false }, job: { workType: "full_time" } };
  return {
    type: post.type,
    title: post.title,
    body: post.body,
    job: {
      organisation: post.job?.organisation || "",
      location: post.job?.location || "",
      workType: post.job?.workType || "full_time",
      applyUrl: post.job?.applyUrl || "",
      applyEmail: post.job?.applyEmail || "",
      closesAt: post.job?.closesAt ? dayjs(post.job.closesAt) : null,
    },
    meetup: {
      startsAt: post.meetup?.startsAt ? dayjs(post.meetup.startsAt) : null,
      isOnline: post.meetup?.isOnline === true,
      city: post.meetup?.city || "",
      venue: post.meetup?.venue || "",
      joinUrl: post.meetup?.joinUrl || "",
    },
  };
}

function toPostFields(values) {
  const fields = { type: values.type, title: values.title || "", body: values.body || "" };
  if (values.type === "job") {
    const job = values.job || {};
    fields.job = {
      organisation: job.organisation || "",
      location: job.location || "",
      workType: job.workType || "full_time",
      applyUrl: job.applyUrl || "",
      applyEmail: job.applyEmail || "",
      closesAt: job.closesAt && dayjs.isDayjs(job.closesAt) ? job.closesAt.format("YYYY-MM-DD") : "",
    };
  }
  if (values.type === "meetup") {
    const meetup = values.meetup || {};
    fields.meetup = {
      startsAt: meetup.startsAt && dayjs.isDayjs(meetup.startsAt) ? meetup.startsAt.toISOString() : "",
      isOnline: meetup.isOnline === true,
      city: meetup.city || "",
      venue: meetup.venue || "",
      joinUrl: meetup.joinUrl || "",
    };
  }
  return fields;
}

/**
 * Create (no `post`) or edit a post. New posts are published straight away
 * under MESCO's name. When an image is attached the request is multipart:
 * `data` is the JSON body and `image` the file.
 */
export function AlumniPostFormModal({ post, open, onClose, onSaved }) {
  const ask = useAskBeforeClose(open);
  const [form] = Form.useForm();
  const type = Form.useWatch("type", form);
  const isOnline = Form.useWatch(["meetup", "isOnline"], form);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [imageFile, setImageFile] = useState(null);
  const [removeImage, setRemoveImage] = useState(false);
  const isNew = !post;

  useEffect(() => {
    if (open) {
      setFormError("");
      setImageFile(null);
      setRemoveImage(false);
    }
  }, [open]);

  const beforeUpload = (file) => {
    if (!IMAGE_TYPES.includes(file.type)) {
      message.error("Please choose a JPG, PNG or WebP image.");
      return Upload.LIST_IGNORE;
    }
    if (file.size > IMAGE_MAX_BYTES) {
      message.error("The image is larger than 5 MB. Please choose a smaller one.");
      return Upload.LIST_IGNORE;
    }
    setImageFile(file);
    setRemoveImage(false);
    return false;
  };

  const handleSave = async () => {
    let values;
    try {
      values = await form.validateFields();
    } catch {
      return;
    }
    const fields = toPostFields(values);
    const payload = isNew ? fields : { fields, ...(removeImage ? { removeImage: true } : {}) };
    let request;
    if (imageFile) {
      const formData = new FormData();
      formData.append("data", JSON.stringify(payload));
      formData.append("image", imageFile);
      request = { formData };
    } else {
      request = { body: payload };
    }

    setSaving(true);
    setFormError("");
    try {
      const data = await alumniRequest(isNew ? "/api/admin/alumni/posts" : `/api/admin/alumni/posts/${post.id}`, {
        method: isNew ? "POST" : "PUT",
        ...request,
        fallbackError: "Couldn't save the post.",
      });
      message.success(isNew ? "Post published" : "Changes saved");
      onSaved?.(data.item);
    } catch (err) {
      message.error(err.message);
      setFormError(err.message);
      applyFieldErrors(form, err.fieldErrors);
    } finally {
      setSaving(false);
    }
  };

  const currentImage = !removeImage && !imageFile ? post?.imageUrl : "";

  return (
    <Modal
      open={open}
      title={isNew ? "New post from MESCO" : "Edit post"}
      okText={isNew ? "Publish" : "Save changes"}
      onOk={handleSave}
      okButtonProps={{ loading: saving }}
      onCancel={ask.before(onClose)}
      width={820}
      destroyOnHidden
    >
      {isNew ? (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
          message="MESCO posts are published straight away, under the organisation's name."
        />
      ) : null}
      {formError ? <Alert type="error" showIcon message={formError} style={{ marginBottom: 16 }} /> : null}

      <div {...ask.watch}>
        <Form form={form} layout="vertical" initialValues={postFormValues(post)} key={post?.id || "new"}>
          <Row gutter={16}>
            <Col xs={24} md={8}>
              <Form.Item name="type" label="Kind of post" rules={[{ required: true, message: "Choose what kind of post this is." }]}>
                <Select options={POST_TYPES.map((value) => ({ value, label: POST_TYPE_LABELS[value] }))} />
              </Form.Item>
            </Col>
            <Col xs={24} md={16}>
              <Form.Item
                name="title"
                label="Title"
                rules={[{ required: true, min: 4, message: "Add a title (at least 4 characters)." }]}
              >
                <Input maxLength={LIMITS.postTitle} showCount />
              </Form.Item>
            </Col>
            <Col xs={24}>
              <Form.Item
                name="body"
                label="Text"
                rules={[{ required: true, min: 20, message: "Write a little more (at least 20 characters)." }]}
              >
                <Input.TextArea rows={8} maxLength={LIMITS.postBody} showCount />
              </Form.Item>
            </Col>
          </Row>

          {type === "job" ? (
            <Row gutter={16}>
              <Col xs={24} md={12}>
                <Form.Item name={["job", "organisation"]} label="Organisation" rules={[{ required: true, message: "Add the organisation." }]}>
                  <Input maxLength={LIMITS.organisation} />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item name={["job", "location"]} label="Location">
                  <Input maxLength={LIMITS.location} placeholder="City, or Remote" />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item name={["job", "workType"]} label="Type of work">
                  <Select options={JOB_WORK_TYPES} />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item name={["job", "closesAt"]} label="Applications close" extra="Leave empty if there's no closing date.">
                  <DatePicker format="DD-MM-YYYY" style={{ width: "100%" }} />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item
                  name={["job", "applyUrl"]}
                  label="Link for applying"
                  extra="Add a link, an email, or both."
                  rules={[{ type: "url", message: "Enter a full link starting with https://" }]}
                >
                  <Input maxLength={LIMITS.url} placeholder="https://" />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item
                  name={["job", "applyEmail"]}
                  label="Email for applying"
                  rules={[{ type: "email", message: "Enter a valid email." }]}
                >
                  <Input maxLength={254} />
                </Form.Item>
              </Col>
            </Row>
          ) : null}

          {type === "meetup" ? (
            <Row gutter={16}>
              <Col xs={24} md={12}>
                <Form.Item name={["meetup", "startsAt"]} label="Date and time" rules={[{ required: true, message: "Choose the date and time." }]}>
                  <DatePicker needConfirm={false} showTime={{ format: "h:mm A", use12Hours: true }} format="DD-MM-YYYY h:mm A" style={{ width: "100%" }} />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item name={["meetup", "isOnline"]} label="Online meetup" valuePropName="checked">
                  <Switch />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item
                  name={["meetup", "city"]}
                  label="City"
                  rules={isOnline ? [] : [{ required: true, message: "Add the city." }]}
                >
                  <Input maxLength={LIMITS.city} />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item name={["meetup", "venue"]} label="Venue">
                  <Input maxLength={LIMITS.venue} />
                </Form.Item>
              </Col>
              <Col xs={24}>
                <Form.Item
                  name={["meetup", "joinUrl"]}
                  label="Joining link"
                  extra="For online meetups, or a registration page."
                  rules={[{ type: "url", message: "Enter a full link starting with https://" }]}
                >
                  <Input maxLength={LIMITS.url} placeholder="https://" />
                </Form.Item>
              </Col>
            </Row>
          ) : null}

          <Form.Item label="Image" extra="Optional. JPG, PNG or WebP, up to 5 MB.">
            {currentImage ? (
              <div style={{ marginBottom: 12 }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={currentImage} alt="" style={{ display: "block", maxWidth: 240, maxHeight: 160, borderRadius: 6, marginBottom: 8 }} />
                <Button size="small" danger icon={<DeleteOutlined />} onClick={() => setRemoveImage(true)}>
                  Remove image
                </Button>
              </div>
            ) : null}
            {removeImage ? (
              <div style={{ marginBottom: 8, color: "#888" }}>
                The image will be removed when you save.{" "}
                <Button type="link" size="small" onClick={() => setRemoveImage(false)} style={{ padding: 0 }}>
                  Keep it
                </Button>
              </div>
            ) : null}
            <Upload
              accept={IMAGE_TYPES.join(",")}
              maxCount={1}
              beforeUpload={beforeUpload}
              onRemove={() => setImageFile(null)}
              fileList={imageFile ? [{ uid: "new-image", name: imageFile.name, status: "done" }] : []}
            >
              <Button icon={<UploadOutlined />}>{post?.imageUrl ? "Replace image" : "Add an image"}</Button>
            </Upload>
          </Form.Item>
        </Form>
      </div>
    </Modal>
  );
}

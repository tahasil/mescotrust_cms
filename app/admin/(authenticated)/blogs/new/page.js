"use client";

import { useState, useEffect, useCallback } from "react";
import { Button, Form, Input, Select, Space, Switch, message, Spin, Row, Col, Card, Tooltip } from "antd";
import { ArrowLeftOutlined } from "@ant-design/icons";
import Link from "next/link";
import RichTextEditor from "@/components/admin/RichTextEditor";
import MediaPickerInput from "@/components/admin/media/MediaPickerInput";
import { ThemeAdminCard } from "@/styles/Theme";
import { MetaDescriptionField, MetaKeywordsField, MetaTitleField } from "@/components/admin/forms/SeoFields";
import { useSaveFeedback } from "@/components/admin/forms/saveFeedback";
import { useUnsavedChangesGuard } from "@/components/admin/forms/useUnsavedChangesGuard";
import { CONTENT_TITLE_MAX, SLUG_MAX } from "@/lib/admin/fieldLimits";

const DESKTOP_REQUIRED_WIDTH = 1200;
const DESKTOP_REQUIRED_HEIGHT = 1000;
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

export default function AdminBlogNewPage() {
  const auth = useAdminAuth();
  const normalizedRole = String(auth?.roleKey || auth?.role || "").trim().toLowerCase();
  const isAdmin = normalizedRole === "admin" || normalizedRole === "super_admin";

  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form] = Form.useForm();
  const status = Form.useWatch("status", form);
  const [dirty, setDirty] = useState(false);
  const markDirty = useCallback(() => setDirty(true), []);
  const guard = useUnsavedChangesGuard(dirty);
  const feedback = useSaveFeedback({ form });

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/admin/blog-categories");
        if (res.ok) setCategories(await res.json());
      } finally {
        form.setFieldsValue({ status: "draft" });
        setLoading(false);
      }
    })();
  }, [form]);

  const onFinish = async (values) => {
    setSaving(true);
    feedback.clear();
    try {
      const res = await fetch("/api/admin/blogs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...values,
          featuredImage: values.featuredImage || "",
          featuredImageMobile: values.featuredImageMobile || "",
          category: values.category || null,
          tags: Array.isArray(values.tags) ? values.tags : [],
          meta: {
            metaTitle: values.metaTitle,
            metaDescription: values.metaDescription,
            metaKeywords: values.metaKeywords,
          },
        }),
      });
      if (!res.ok) {
        await feedback.failFromResponse(res, "Could not create the post");
        return;
      }
      const data = await res.json().catch(() => ({}));
      message.success("Post created");
      guard.leave(data?._id ? `/admin/blogs/${data._id}` : "/admin/blogs");
    } catch (err) {
      feedback.failFromException(err, "Could not create the post");
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Spin size="large" />;

  return (
    <ThemeAdminCard
      title={
        <>
          <Link href="/admin/blogs" style={{ marginRight: 8 }}>
            <Tooltip title="Back to blogs">
              <Button icon={<ArrowLeftOutlined />} type="text" aria-label="Back to blogs" />
            </Tooltip>
          </Link>
          <span>Add post</span>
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
              rules={[{ required: true, whitespace: true, message: "Please enter the post title" }]}
            >
              <Input
                placeholder="Post title"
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
              <Input placeholder="post-slug" maxLength={SLUG_MAX} />
            </Form.Item>
          </Col>
          <Col xs={24} sm={12} xl={6}>
            <Form.Item name="category" label="Category">
              <Select
                allowClear
                placeholder="Select category"
                options={categories.map((c) => ({ value: c._id, label: c.name }))}
              />
            </Form.Item>
          </Col>
          <Col xs={24} sm={12} xl={6}>
            <Form.Item name="tags" label="Tags" extra="Press Enter after each tag">
              <Select mode="tags" placeholder="Add tags" tokenSeparators={[","]} />
            </Form.Item>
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
                <Form.Item name="excerpt" label="Short description">
                  <Input.TextArea rows={3} />
                </Form.Item>
                <Form.Item name="content" label="Description" style={{ marginBottom: 0 }}>
                  <RichTextEditor onUserEdit={markDirty} />
                </Form.Item>
              </Col>

              <Col xs={24} xl={12}>
                <Card title="Featured Images" size="small">
                  <Row gutter={[12, 12]}>
                    <Col xs={24} md={12}>
                      <Card title="Desktop Image" size="small">
                        <Form.Item
                          name="featuredImage"
                          validateTrigger={["onChange", "onBlur"]}
                          rules={[{ validator: validateDesktopImageDimensions }]}
                          extra="Primary image for social sharing previews."
                          style={{ marginBottom: 0 }}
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
                          style={{ marginBottom: 0 }}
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

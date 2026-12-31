"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { Button, Form, Input, Select, Space, message, Modal, Collapse, Tooltip } from "antd";
import { ArrowLeftOutlined, SettingOutlined, SaveOutlined } from "@ant-design/icons";
import Link from "next/link";
import PageBuilder from "@/components/admin/PageBuilder";
import { ThemeAdminCard } from "@/styles/Theme";
import SeoFields from "@/components/admin/forms/SeoFields";
import { SaveErrorAlert, useSaveFeedback } from "@/components/admin/forms/saveFeedback";
import { useUnsavedChangesGuard } from "@/components/admin/forms/useUnsavedChangesGuard";
import { useAdminPermission } from "@/components/admin/AdminAuthContext";
import {
  PAGE_SETTINGS_MODAL_CLASS,
  PageStatusPill,
  SaveStateText,
  usePageSaveShortcut,
} from "@/components/admin/pages/pageEditorBar";
import { getPublicPagePath } from "@/lib/pagePreviewUrl.mjs";
import { addressWhileTyping } from "@/lib/admin/addressWhileTyping";
import { publishQuestion } from "@/lib/admin/sampleText";
import { CONTENT_TITLE_MAX, SLUG_MAX } from "@/lib/admin/fieldLimits";
import useHydrated from "@/components/admin/useHydrated";

function toUrlSlug(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Which Page Settings section holds each field, so errors can open it. */
const FIELD_SECTION = {
  title: "page-settings",
  slug: "page-settings",
  metaTitle: "seo",
  metaDescription: "seo",
  metaKeywords: "seo",
  metaImage: "seo",
};

/** New page: same UI as edit page (Page Builder, Layers, drag-and-drop). Save creates the page via POST then redirects to edit. */
export default function AdminPageNewPage() {
  const [layout, setLayout] = useState([]);
  const layoutRef = useRef([]);
  const [saving, setSaving] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsSections, setSettingsSections] = useState(["page-settings"]);
  const [form] = Form.useForm();
  // Mount the hidden settings form only once the page is live (see useHydrated).
  const hydrated = useHydrated();
  const [parentFolders, setParentFolders] = useState([]);
  const [selectedParent, setSelectedParent] = useState("");
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(false);
  const watchedSlug = Form.useWatch("slug", form);
  const watchedTitle = Form.useWatch("title", form);
  const canPublish = useAdminPermission("pages.publish");
  const fullSlugFor = (slugValue) => {
    const base = toUrlSlug(slugValue || "");
    return selectedParent ? `${selectedParent}/${base}` : base;
  };
  const draftPath = getPublicPagePath(fullSlugFor(watchedSlug)) || "/";
  const savingRef = useRef(false);

  const [dirty, setDirty] = useState(false);
  const [builderEditing, setBuilderEditing] = useState(false);
  const markDirty = useCallback(() => setDirty(true), []);
  const guard = useUnsavedChangesGuard(dirty || builderEditing);

  const revealField = useCallback((namePath) => {
    const key = FIELD_SECTION[Array.isArray(namePath) ? namePath[0] : namePath];
    setSettingsOpen(true);
    if (key) setSettingsSections((prev) => (prev.includes(key) ? prev : [...prev, key]));
    return true;
  }, []);
  const feedback = useSaveFeedback({ form, revealField });

  useEffect(() => {
    Promise.all([
      fetch("/api/admin/pages?limit=500&fields=slug&includeTotal=0").then((res) =>
        res.ok ? res.json() : { items: [] },
      ),
      fetch("/api/admin/menus").then((res) => (res.ok ? res.json() : [])),
    ])
      .then(([pages, menus]) => {
        const folders = new Set();
        const pageItems = Array.isArray(pages?.items) ? pages.items : [];
        // From existing page slugs
        pageItems.forEach((p) => {
          if (p.slug && p.slug.includes("/")) {
            folders.add(p.slug.split("/")[0]);
          }
        });
        // From menu items that have children (act as parent groups)
        (Array.isArray(menus) ? menus : []).forEach((menu) => {
          (Array.isArray(menu.items) ? menu.items : []).forEach((item) => {
            if (Array.isArray(item.children) && item.children.length > 0) {
              const slug = (item.label || "").trim().toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "");
              if (slug) folders.add(slug);
            }
          });
        });
        setParentFolders([...folders].sort());
      })
      .catch(() => {});
  }, []);

  const setLayoutAndRef = useCallback((next) => {
    const nextLayout = typeof next === "function" ? next(layoutRef.current) : next;
    layoutRef.current = Array.isArray(nextLayout) ? nextLayout : [];
    setLayout(layoutRef.current);
    setDirty(true);
  }, []);

  /** Form values when they pass validation, otherwise null (errors shown). */
  const validatedValues = async () => {
    feedback.clear();
    try {
      return await form.validateFields();
    } catch (e) {
      if (e?.errorFields) feedback.onFinishFailed(e);
      return null;
    }
  };

  /** Create the page as a draft, or published when `status` is "published". */
  const handleSave = async (status = "draft") => {
    if (savingRef.current) return;
    const values = await validatedValues();
    if (!values) return;
    savingRef.current = true;
    setSaving(true);
    try {
      const layoutToSave = layoutRef.current;
      const res = await fetch("/api/admin/pages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: String(values.title || "").trim(),
          slug: fullSlugFor(values.slug),
          status: status === "published" ? "published" : "draft",
          layout: layoutToSave,
          meta: {
            metaTitle: values.metaTitle,
            metaDescription: values.metaDescription,
            metaKeywords: values.metaKeywords,
            metaImage: values.metaImage || "",
          },
        }),
      });
      if (!res.ok) {
        await feedback.failFromResponse(res, "Could not create the page");
        return;
      }
      const data = await res.json().catch(() => ({}));
      message.success(data?.status === "published" ? "Page published" : "Draft saved");
      guard.leave(data?._id ? `/admin/pages/${data._id}` : "/admin/pages");
    } catch (e) {
      feedback.failFromException(e, "Could not create the page");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handlePublish = async () => {
    const values = await validatedValues();
    if (!values) return;
    const path = getPublicPagePath(fullSlugFor(values.slug)) || "/";
    Modal.confirm({
      title: "Publish this page?",
      content: publishQuestion(path, layoutRef.current),
      okText: "Publish",
      cancelText: "Cancel",
      onOk: () => handleSave("published"),
    });
  };

  // Ctrl+S / Cmd+S saves a new page as a draft.
  usePageSaveShortcut(() => handleSave("draft"), { disabled: saving });

  return (
    <ThemeAdminCard
      title={
        <>
          <Link href="/admin/pages" style={{ textDecoration: "none", marginRight: 8 }}>
            <Tooltip title="Back to pages">
              <Button icon={<ArrowLeftOutlined />} type="text" aria-label="Back to pages" />
            </Tooltip>
          </Link>
          <Space size={10} wrap style={{ display: "inline-flex", verticalAlign: "middle" }}>
            <span>New Page</span>
            <PageStatusPill status="draft" />
            <SaveStateText unsaved={dirty || builderEditing} neverSaved />
          </Space>
        </>
      }
      extra={
        <Space wrap>
          <Button icon={<SettingOutlined />} onClick={() => setSettingsOpen(true)}>
            Page Settings
          </Button>
          <Button icon={<SaveOutlined />} loading={saving} onClick={() => handleSave("draft")}>
            Save draft
          </Button>
          {canPublish && (
            <Button type="primary" loading={saving} onClick={handlePublish}>
              Publish
            </Button>
          )}
        </Space>
      }
    >
      {feedback.alert}
      <p style={{ fontSize: 12, color: "#666", marginBottom: 16 }}>
        Drag blocks to reorder them, or use Move up and Move down in the Layers panel. Press Ctrl+S (Cmd+S on a Mac) to save a draft.
      </p>
      <PageBuilder
        layout={layout}
        onChange={setLayoutAndRef}
        showLayers={true}
        onUnsavedEditsChange={setBuilderEditing}
      />

      <Modal
        title="Page Settings"
        open={settingsOpen}
        onCancel={() => setSettingsOpen(false)}
        width={640}
        forceRender={hydrated}
        centered
        wrapClassName={PAGE_SETTINGS_MODAL_CLASS}
        styles={{ body: { maxHeight: "calc(100vh - 220px)", overflowY: "auto", paddingRight: 4 } }}
        footer={[
          <Button key="close" onClick={() => setSettingsOpen(false)}>
            Close
          </Button>,
          <Button key="save" type="primary" icon={<SaveOutlined />} loading={saving} onClick={() => handleSave("draft")}>
            Save draft
          </Button>,
        ]}
      >
        <SaveErrorAlert error={feedback.error} onClose={feedback.clear} />
        <Form
          form={form}
          layout="vertical"
          size="large"
          preserve={true}
          initialValues={{ title: "", slug: "", metaImage: "" }}
          onValuesChange={markDirty}
        >
          <Collapse
            activeKey={settingsSections}
            onChange={(keys) => setSettingsSections(Array.isArray(keys) ? keys : [keys])}
            destroyInactivePanel={false}
            style={{ border: "1px solid #e8e8e8", borderRadius: 8, overflow: "hidden" }}
            items={[
              {
                key: "page-settings",
                label: "Page settings",
                forceRender: true,
                children: (
                  <>
                    <Form.Item
                      name="title"
                      label="Title"
                      rules={[{ required: true, whitespace: true, message: "Please enter a page title" }]}
                    >
                      <Input
                        placeholder="Page title"
                        showCount
                        maxLength={CONTENT_TITLE_MAX}
                        onChange={(e) => {
                          const nextTitle = e.target.value;
                          if (!slugManuallyEdited) {
                            form.setFieldValue("slug", toUrlSlug(nextTitle));
                          }
                        }}
                      />
                    </Form.Item>
                    <Form.Item label="Parent Menu">
                      <Select
                        showSearch
                        allowClear
                        placeholder="None (root level)"
                        value={selectedParent || undefined}
                        onChange={(val) => {
                          setSelectedParent(val || "");
                          markDirty();
                        }}
                        onSearch={() => {}}
                        options={parentFolders.map((f) => ({ label: f, value: f }))}
                      />
                      {selectedParent && (
                        <span style={{ fontSize: 12, color: "#999", marginTop: 4, display: "block" }}>
                          URL: /{selectedParent}/{watchedSlug || "page-slug"}
                        </span>
                      )}
                    </Form.Item>
                    <Form.Item
                      name="slug"
                      label="Slug"
                      rules={[
                        { required: true, message: "Slug is required" },
                        {
                          pattern: /^[a-z0-9-]+$/,
                          message: "Use only lowercase letters, numbers, and hyphens",
                        },
                      ]}
                      extra="Use slug 'home' for the homepage (/)."
                    >
                      <Input
                        placeholder="e.g. home, about"
                        maxLength={SLUG_MAX}
                        onChange={(e) => {
                          setSlugManuallyEdited(true);
                          form.setFieldValue("slug", addressWhileTyping(e.target.value));
                        }}
                        onBlur={(e) => form.setFieldValue("slug", toUrlSlug(e.target.value))}
                      />
                    </Form.Item>
                    <Form.Item label="Status">
                      <Space size={8} wrap>
                        <PageStatusPill status="draft" />
                        <span style={{ fontSize: 13, color: "#595959" }}>
                          {canPublish
                            ? "Hidden from visitors until you publish it."
                            : "Hidden from visitors. Your role can save drafts but can't publish pages."}
                        </span>
                      </Space>
                    </Form.Item>
                  </>
                ),
              },
              {
                key: "seo",
                label: "SEO & Advanced",
                forceRender: true,
                children: (
                  <SeoFields
                    descriptionProps={{ rows: 3 }}
                    showSocialImage
                    googlePreview={{ path: draftPath, pageTitle: watchedTitle }}
                  />
                ),
              },
            ]}
          />
        </Form>
      </Modal>
    </ThemeAdminCard>
  );
}

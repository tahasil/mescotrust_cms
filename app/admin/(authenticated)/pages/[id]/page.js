"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import { Button, Dropdown, Form, Input, Select, Space, message, Modal, Collapse, Tooltip } from "antd";
import { ArrowLeftOutlined, DownOutlined, SettingOutlined, SaveOutlined } from "@ant-design/icons";
import Link from "next/link";
import PageBuilder from "@/components/admin/PageBuilder";
import { ThemeAdminCard } from "@/styles/Theme";
import LoadFailed from "@/components/admin/loading/LoadFailed";
import { getPagePreviewUrl, getPublicPagePath } from "@/lib/pagePreviewUrl.mjs";
import { addressWhileTyping } from "@/lib/admin/addressWhileTyping";
import { publishQuestion } from "@/lib/admin/sampleText";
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
import { CONTENT_TITLE_MAX, SLUG_MAX } from "@/lib/admin/fieldLimits";
import AdminPageSkeleton from "@/components/admin/loading/AdminLoading";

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

/** "about-us" + "history" -> "about-us/history". */
function joinSlug(parentFolder, pageSlug) {
  const base = toUrlSlug(pageSlug || "");
  return parentFolder ? `${parentFolder}/${base}` : base;
}

export default function AdminPageEditPage() {
  const params = useParams();
  const router = useRouter();
  const id = params.id;
  const [page, setPage] = useState(null);
  const [layout, setLayout] = useState([]);
  const layoutRef = useRef([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsSections, setSettingsSections] = useState(["page-settings"]);
  const [form] = Form.useForm();
  const [parentFolders, setParentFolders] = useState([]);
  const [selectedParent, setSelectedParent] = useState("");
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(false);
  const selectedParentRef = useRef("");
  const watchedSlug = Form.useWatch("slug", form);
  const watchedTitle = Form.useWatch("title", form);
  const previewUrl = getPagePreviewUrl(page?.slug, process.env.NEXT_PUBLIC_SITE_URL);
  const canPublish = useAdminPermission("pages.publish");
  // The saved status is the one source of truth; only Publish / Unpublish change it.
  const savedStatus = page?.status === "published" ? "published" : "draft";
  const isPublished = savedStatus === "published";
  const draftSlug = joinSlug(selectedParent, watchedSlug);
  const draftPath = getPublicPagePath(draftSlug) || "/";
  const addressChanged = Boolean(page?.slug) && Boolean(watchedSlug) && draftSlug !== page.slug;

  const [dirty, setDirty] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [builderEditing, setBuilderEditing] = useState(false);
  const markDirty = useCallback(() => setDirty(true), []);
  useUnsavedChangesGuard(dirty || builderEditing);
  const savingRef = useRef(false);

  const revealField = useCallback((namePath) => {
    const key = FIELD_SECTION[Array.isArray(namePath) ? namePath[0] : namePath];
    setSettingsOpen(true);
    if (key) setSettingsSections((prev) => (prev.includes(key) ? prev : [...prev, key]));
    return true;
  }, []);
  const feedback = useSaveFeedback({ form, revealField });

  const updateSelectedParent = (val) => {
    setSelectedParent(val);
    selectedParentRef.current = val;
  };

  const setLayoutAndRef = useCallback((next) => {
    const nextLayout = typeof next === "function" ? next(layoutRef.current) : next;
    layoutRef.current = Array.isArray(nextLayout) ? nextLayout : [];
    setLayout(layoutRef.current);
    setDirty(true);
  }, []);

  // Load page (including layout) from pages collection only — GET /api/admin/pages/[id] returns Page document
  useEffect(() => {
    if (!id) return;
    (async () => {
      try {
        const res = await fetch(`/api/admin/pages/${id}`);
        if (!res.ok) {
          if (res.status === 404) router.push("/admin/pages");
          else setLoadFailed(true);
          return;
        }
        const data = await res.json();
        setPage(data);
        const initialLayout = Array.isArray(data.layout) ? data.layout : [];
        layoutRef.current = initialLayout;
        setLayout(initialLayout);
        // Split slug into parent folder and page slug
        const fullSlug = (data.slug || "").replace(/\/undefined$/,"");
        const lastSlash = fullSlug.lastIndexOf("/");
        const parent = lastSlash > 0 ? fullSlug.substring(0, lastSlash) : "";
        const pageSlug = lastSlash > 0 ? fullSlug.substring(lastSlash + 1) : fullSlug;
        if (parent) updateSelectedParent(parent);
        form.setFieldsValue({
          title: data.title,
          slug: toUrlSlug(pageSlug || ""),
          _parentFolder: parent || "",
          metaTitle: data.meta?.metaTitle,
          metaDescription: data.meta?.metaDescription,
          metaKeywords: data.meta?.metaKeywords,
          metaImage: data.meta?.metaImage || "",
        });
        setSlugManuallyEdited(false);
      } catch (e) {
        setLoadFailed(true);
      } finally {
        setLoading(false);
      }
    })();
  }, [id, form, router]);

  /**
   * Build the "Parent Menu" options from the pages and menus currently on
   * disk. Re-run after a save so a Parent Menu change is reflected here too.
   */
  const loadParentFolders = useCallback(async () => {
    try {
      const [pagesRes, menusRes] = await Promise.all([
        fetch("/api/admin/pages?limit=500&fields=slug&includeTotal=0"),
        fetch("/api/admin/menus"),
      ]);
      const pages = pagesRes.ok ? await pagesRes.json() : { items: [] };
      const menus = menusRes.ok ? await menusRes.json() : [];

      const folders = new Set();
      const pageItems = Array.isArray(pages?.items) ? pages.items : [];
      // From existing page slugs
      pageItems.forEach((p) => {
        if (p.slug && p.slug.includes("/")) {
          folders.add(p.slug.substring(0, p.slug.lastIndexOf("/")));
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
    } catch {
      /* keep the previous options */
    }
  }, []);

  useEffect(() => {
    loadParentFolders();
  }, [loadParentFolders]);

  useEffect(() => {
    if (!selectedParent) return;
    setParentFolders((prev) => {
      if (prev.includes(selectedParent)) return prev;
      return [...prev, selectedParent].sort();
    });
  }, [selectedParent]);

  /** Form values when they pass validation, otherwise null (errors shown). */
  const validatedValues = async () => {
    feedback.clear();
    try {
      const values = form.getFieldsValue(true);
      await form.validateFields();
      return values;
    } catch (e) {
      if (e?.errorFields) feedback.onFinishFailed(e);
      return null;
    }
  };

  /**
   * Save the page. `nextStatus` is only sent when it differs from the saved
   * status, so "Save draft" / "Update live page" never publish or unpublish.
   */
  const handleSave = async (nextStatus = savedStatus) => {
    if (savingRef.current) return;
    const values = await validatedValues();
    if (!values) return;
    const statusBefore = savedStatus;
    const changesStatus = nextStatus !== statusBefore;
    try {
      savingRef.current = true;
      setSaving(true);
      const layoutToSave = layoutRef.current;
      const parentFolder = values._parentFolder || selectedParentRef.current || "";
      const fullSlug = joinSlug(parentFolder, values.slug);
      const meta = {
        metaTitle: values.metaTitle,
        metaDescription: values.metaDescription,
        metaKeywords: values.metaKeywords,
        metaImage: values.metaImage || "",
      };
      const res = await fetch(`/api/admin/pages/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: String(values.title || "").trim(),
          slug: fullSlug,
          ...(changesStatus ? { status: nextStatus } : {}),
          layout: layoutToSave,
          meta,
        }),
      });
      if (!res.ok) {
        await feedback.failFromResponse(res, "Could not save the page");
        return;
      }
      const saved = await res.json().catch(() => ({}));
      const statusAfter = saved.status || (changesStatus ? nextStatus : statusBefore);
      setDirty(false);
      setPage((prev) =>
        prev
          ? {
              ...prev,
              title: values.title,
              slug: saved.slug || fullSlug,
              status: statusAfter,
              layout: layoutToSave,
              meta,
            }
          : prev,
      );
      if (statusAfter === "published" && statusBefore !== "published") {
        message.success("Page published");
      } else if (statusAfter !== "published" && statusBefore === "published") {
        message.success("Page unpublished");
      } else if (statusAfter === "published") {
        message.success("Live page updated");
      } else {
        message.success("Draft saved");
      }

      // Menus are synced server-side on every address change. Surface what
      // moved so the admin knows the header/footer has been updated too.
      const sync = saved.menuSync;
      if (sync) {
        if (Array.isArray(sync.movedPages) && sync.movedPages.length) {
          sync.movedPages.forEach((m) =>
            message.success(`/${m.from} → /${m.to}`, 5),
          );
        }
        if (Array.isArray(sync.warnings)) {
          sync.warnings.forEach((w) => message.warning(w, 8));
        }
      }

      // Keep the Parent Menu dropdown in step with the menus on disk.
      loadParentFolders();
    } catch (e) {
      feedback.failFromException(e, "Could not save the page");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handlePublish = async () => {
    const values = await validatedValues();
    if (!values) return;
    const path =
      getPublicPagePath(joinSlug(values._parentFolder || selectedParentRef.current || "", values.slug)) || "/";
    Modal.confirm({
      title: "Publish this page?",
      content: publishQuestion(path, layoutRef.current),
      okText: "Publish",
      cancelText: "Cancel",
      onOk: () => handleSave("published"),
    });
  };

  const handleUnpublish = () => {
    const path = getPublicPagePath(page?.slug) || "/";
    Modal.confirm({
      title: "Unpublish this page?",
      content: `Visitors will no longer see it at ${path}. It stays here as a draft, and any unsaved changes are saved with it.`,
      okText: "Unpublish",
      okButtonProps: { danger: true },
      cancelText: "Cancel",
      onOk: () => handleSave("draft"),
    });
  };

  // Ctrl+S / Cmd+S keeps the current status: Save draft or Update live page.
  usePageSaveShortcut(() => handleSave(), { disabled: loading || saving });

  // An in-page placeholder, not a fixed overlay: Next.js skips fixed elements
  // when it scrolls a new screen to the top, so a fixed-only loader left the
  // editor opening as far down as the list had been scrolled.
  if (loading) {
    return <AdminPageSkeleton toolbar={false} rows={6} columns={3} />;
  }
  // Without the page there's nothing to edit: an empty editor would save an empty page.
  if (!page) return loadFailed ? <LoadFailed /> : null;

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
            <span>{page?.title || "Edit Page"}</span>
            <PageStatusPill status={savedStatus} />
            <SaveStateText unsaved={dirty || builderEditing} />
          </Space>
        </>
      }
      extra={
        <Space wrap>
          <Button icon={<SettingOutlined />} onClick={() => setSettingsOpen(true)}>
            Page Settings
          </Button>
          <Link
            href={previewUrl}
            target="_blank"
            style={{ textDecoration: "none" }}
          >
            <Button disabled={!page?.slug} style={{ textDecoration: "none" }}>
              Preview
            </Button>
          </Link>
          {isPublished ? (
            <Space.Compact>
              <Button type="primary" icon={<SaveOutlined />} loading={saving} onClick={() => handleSave()}>
                Update live page
              </Button>
              {canPublish && (
                <Dropdown
                  trigger={["click"]}
                  placement="bottomRight"
                  menu={{
                    items: [{ key: "unpublish", label: "Unpublish", danger: true }],
                    onClick: ({ key }) => {
                      if (key === "unpublish") handleUnpublish();
                    },
                  }}
                >
                  <Button type="primary" icon={<DownOutlined />} aria-label="More publishing options" disabled={saving} />
                </Dropdown>
              )}
            </Space.Compact>
          ) : (
            <>
              <Button icon={<SaveOutlined />} loading={saving} onClick={() => handleSave()}>
                Save draft
              </Button>
              {canPublish && (
                <Button type="primary" loading={saving} onClick={handlePublish}>
                  Publish
                </Button>
              )}
            </>
          )}
        </Space>
      }
    >
      {feedback.alert}
      <p style={{ fontSize: 12, color: "#666", marginBottom: 16 }}>
        Drag blocks to reorder them, or use Move up and Move down in the Layers panel. Press Ctrl+S (Cmd+S on a Mac) to save.
      </p>
      <PageBuilder
        layout={layout}
        onChange={setLayoutAndRef}
        showLayers={true}
        onUnsavedEditsChange={setBuilderEditing}
      />

      {/* Page settings modal — accordion sections, scrolls inside */}
      <Modal
        title="Page Settings"
        open={settingsOpen}
        onCancel={() => setSettingsOpen(false)}
        width={640}
        forceRender
        centered
        wrapClassName={PAGE_SETTINGS_MODAL_CLASS}
        styles={{ body: { maxHeight: "calc(100vh - 220px)", overflowY: "auto", paddingRight: 4 } }}
        footer={[
          <Button key="close" onClick={() => setSettingsOpen(false)}>
            Close
          </Button>,
          <Button key="save" type="primary" icon={<SaveOutlined />} loading={saving} onClick={() => handleSave()}>
            {isPublished ? "Update live page" : "Save draft"}
          </Button>,
        ]}
      >
        <SaveErrorAlert error={feedback.error} onClose={feedback.clear} />
        <Form form={form} layout="vertical" size="large" preserve={true} onValuesChange={markDirty}>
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
                          updateSelectedParent(val || "");
                          form.setFieldValue("_parentFolder", val || "");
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
                      extra={
                        isPublished && addressChanged
                          ? `This page is live. After saving, its address becomes ${draftPath} and the old address redirects there.`
                          : "Use slug 'home' for the homepage (/)."
                      }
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
                      <Space direction="vertical" size={6}>
                        <Space size={8} wrap>
                          <PageStatusPill status={savedStatus} />
                          <span style={{ fontSize: 13, color: "#595959" }}>
                            {isPublished
                              ? `Live on the site at ${getPublicPagePath(page?.slug) || "/"}.`
                              : "Hidden from visitors."}
                          </span>
                        </Space>
                        {canPublish ? (
                          isPublished ? (
                            <Button danger onClick={handleUnpublish} disabled={saving}>
                              Unpublish
                            </Button>
                          ) : (
                            <Button type="primary" onClick={handlePublish} disabled={saving}>
                              Publish
                            </Button>
                          )
                        ) : (
                          <span style={{ fontSize: 12, color: "#8c8c8c" }}>
                            Your role can save changes but can&apos;t publish or unpublish pages.
                          </span>
                        )}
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
                    googlePreview={{ path: draftPath, pageTitle: watchedTitle || page?.title }}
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

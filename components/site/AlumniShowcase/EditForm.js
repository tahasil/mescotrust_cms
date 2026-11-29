"use client";

import { useEffect, useRef, useState, forwardRef, useImperativeHandle } from "react";
import { Col, Collapse, Form, Input, InputNumber, Row, Select, Spin, message } from "antd";
import ManageSectionFields from "@/components/admin/ManageSectionFields";
import TitleAndColorsSection from "@/components/admin/TitleAndColorsSection";
import { SwitchSettingsCard } from "@/components/admin/SettingsCardList";
import { getManageSectionInitialValues, getManageSectionPayload } from "@/lib/manageSectionFields";
import {
  normalizeTitleHighlightColorItems,
  normalizeTitleListItems,
} from "@/lib/titleAndColorsConfig";
import {
  ALUMNI_SHOWCASE_COLUMN_OPTIONS,
  ALUMNI_SHOWCASE_MAX,
  ALUMNI_SHOWCASE_MIN,
  ALUMNI_SHOWCASE_PREFIX,
  normalizeAlumniShowcaseProps,
} from "./alumniShowcaseData";

const API_PATH = "/api/theme/AlumniShowcase";
const PREFIX = ALUMNI_SHOWCASE_PREFIX;

const TITLE_COLORS = {
  titleListHeader: "Section heading",
  titleListItems: normalizeTitleListItems("AlumniShowcase", [
    { key: "subTitleEnabled", type: "switch", name: "alumniShowcaseSubTitleEnabled", label: "Show subtitle", tooltip: "Show or hide the small heading above the title" },
    { key: "subTitle", type: "input", name: "alumniShowcaseSubTitle", label: "Subtitle", tooltip: "Small heading above the title", placeholder: "e.g. Alumni showcase" },
    { key: "titleEnabled", type: "switch", name: "alumniShowcaseTitleEnabled", label: "Show title", tooltip: "Show or hide the section title" },
    { key: "mainTitle", type: "input", name: "alumniShowcaseMainTitle", label: "Main title", tooltip: "Wrap accent text in *asterisks*", placeholder: "e.g. Meet our *alumni*" },
  ]),
  colorListItems: normalizeTitleHighlightColorItems([
    { name: "alumniShowcaseSubTitleColorKey", label: "Subtitle", tooltip: "Theme color for the subtitle" },
    { name: "alumniShowcaseMainTitleColorKey", label: "Main title", tooltip: "Theme color for the main title" },
    { name: "alumniShowcaseTextColorKey", label: "Intro text", tooltip: "Theme color for the text under the title" },
  ]),
};

function themeOptionsFromTheme(theme) {
  const palette = theme?.themePalette || {};
  const custom = Array.isArray(theme?.colors) ? theme.colors : [];
  const names = [
    ...new Set([...Object.keys(palette), ...custom.map((c) => c?.name).filter(Boolean)]),
  ].sort();
  return names.map((name) => ({ label: name, value: name }));
}

function toFormValues(data) {
  return {
    ...normalizeAlumniShowcaseProps(data),
    ...getManageSectionInitialValues(PREFIX, data),
  };
}

/** A path on this site (/alumni) or a full https:// link. */
function validateLink(_, value) {
  const text = String(value || "").trim();
  if (!text) return Promise.reject(new Error("Add a link, for example /alumni"));
  if (text.startsWith("/") && !text.startsWith("//")) return Promise.resolve();
  if (/^https?:\/\/[^\s/]+/i.test(text)) return Promise.resolve();
  return Promise.reject(new Error("Use a page path like /alumni or a full link starting with https://"));
}

function AlumniShowcaseEditForm(
  { source, initialData: initialDataProp, onSaveToPage, onSuccess, themeColorOptions: themeColorOptionsProp = [] },
  ref,
) {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [themeColorOptions, setThemeColorOptions] = useState(themeColorOptionsProp);
  const themeFetchedRef = useRef(false);
  const isPageBlock = source === "page";
  const showLink = Form.useWatch("alumniShowcaseShowLink", form);

  useEffect(() => {
    if (themeColorOptionsProp?.length > 0) setThemeColorOptions(themeColorOptionsProp);
  }, [themeColorOptionsProp]);

  useEffect(() => {
    setLoading(true);
    if (isPageBlock) {
      form.setFieldsValue(toFormValues(initialDataProp ?? {}));
      if (themeFetchedRef.current || themeColorOptionsProp?.length > 0) {
        setLoading(false);
        return;
      }
      themeFetchedRef.current = true;
      fetch("/api/theme", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : {}))
        .then((theme) => setThemeColorOptions(themeOptionsFromTheme(theme)))
        .catch(() => {})
        .finally(() => setLoading(false));
      return;
    }
    fetch(API_PATH, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : {}))
      .then((data) => {
        const { themePalette, colors, ...props } = data || {};
        setThemeColorOptions(themeOptionsFromTheme({ themePalette, colors }));
        form.setFieldsValue(toFormValues(props));
      })
      .catch(() => message.error("Failed to load Alumni Showcase"))
      .finally(() => setLoading(false));
    // themeColorOptionsProp only seeds the options; reloading on it would reset edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form, isPageBlock, initialDataProp]);

  const handleUpdate = () =>
    form
      .validateFields()
      .then(() => {
        const values = form.getFieldsValue(true);
        const payload = {
          ...normalizeAlumniShowcaseProps(values),
          ...getManageSectionPayload(PREFIX, values),
        };
        if (isPageBlock && onSaveToPage) {
          onSaveToPage(payload);
          message.success("Changes will be saved with the page");
          onSuccess?.();
          return;
        }
        setSaving(true);
        return fetch(API_PATH, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        })
          .then((res) => {
            if (!res.ok) return res.json().then((d) => Promise.reject(d));
            return null;
          })
          .then(() => {
            message.success("Alumni Showcase saved");
            onSuccess?.();
          })
          .catch((err) => message.error(err?.error || "Failed to save"))
          .finally(() => setSaving(false));
      })
      .catch(() => {
        message.error("Please check the highlighted fields");
      });

  useImperativeHandle(ref, () => ({ update: handleUpdate }));

  if (loading) {
    return (
      <div style={{ padding: 48, textAlign: "center" }}>
        <Spin />
      </div>
    );
  }

  return (
    <Form preserve form={form} layout="vertical" disabled={saving}>
      <p style={{ marginTop: 0, color: "rgba(0,0,0,0.55)" }}>
        Shows the alumni marked as featured in Alumni → Members, with the quote set there. If no one
        is featured, this section doesn&apos;t appear on the site.
      </p>
      <Collapse
        destroyInactivePanel={false}
        defaultActiveKey={["people"]}
        items={[
          {
            key: "manage-section",
            label: "Manage Section",
            forceRender: true,
            children: <ManageSectionFields prefix={PREFIX} form={form} themeColorOptions={themeColorOptions} />,
          },
          {
            key: "title-colors",
            label: "Title & Colors",
            forceRender: true,
            children: <TitleAndColorsSection form={form} themeColorOptions={themeColorOptions} {...TITLE_COLORS} />,
          },
          {
            key: "content",
            label: "Intro",
            forceRender: true,
            children: (
              <Form.Item name="alumniShowcaseIntro" label="Intro text (optional)" style={{ marginBottom: 0 }}>
                <Input.TextArea rows={3} maxLength={600} showCount placeholder="A sentence or two under the title" />
              </Form.Item>
            ),
          },
          {
            key: "people",
            label: "People & Layout",
            forceRender: true,
            children: (
              <>
                <Row gutter={[16, 0]}>
                  <Col xs={24} md={12}>
                    <Form.Item
                      name="alumniShowcaseLimit"
                      label="How many people to show"
                      tooltip="In the order set in Alumni → Members"
                      rules={[{ required: true, message: "Choose how many" }]}
                    >
                      <InputNumber min={ALUMNI_SHOWCASE_MIN} max={ALUMNI_SHOWCASE_MAX} precision={0} style={{ width: "100%" }} />
                    </Form.Item>
                  </Col>
                  <Col xs={24} md={12}>
                    <Form.Item
                      name="alumniShowcaseColumns"
                      label="Cards per row on large screens"
                      tooltip="Tablets show 2 per row. Phones show 1 per row with quotes, 2 without."
                    >
                      <Select options={ALUMNI_SHOWCASE_COLUMN_OPTIONS} />
                    </Form.Item>
                  </Col>
                </Row>
                <SwitchSettingsCard
                  title="Display"
                  items={[
                    { name: "alumniShowcaseShowQuote", label: "Show quotes", tooltip: "The featured quote under each person, when one is set" },
                  ]}
                />
              </>
            ),
          },
          {
            key: "link",
            label: "See All Link",
            forceRender: true,
            children: (
              <>
                <SwitchSettingsCard
                  title="Link"
                  items={[
                    { name: "alumniShowcaseShowLink", label: "Show the link", tooltip: "A button next to the title, for example to the page with the alumni directory" },
                  ]}
                />
                {showLink !== false ? (
                  <Row gutter={[16, 0]} style={{ marginTop: 16 }}>
                    <Col xs={24} md={12}>
                      <Form.Item
                        name="alumniShowcaseLinkLabel"
                        label="Button label"
                        rules={[{ required: true, whitespace: true, message: "Add a label" }]}
                      >
                        <Input maxLength={60} placeholder="See all alumni" />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={12}>
                      <Form.Item
                        name="alumniShowcaseLinkHref"
                        label="Link to"
                        rules={[{ validator: validateLink }]}
                      >
                        <Input maxLength={300} placeholder="/alumni" />
                      </Form.Item>
                    </Col>
                  </Row>
                ) : null}
              </>
            ),
          },
        ]}
      />
    </Form>
  );
}

export default forwardRef(AlumniShowcaseEditForm);

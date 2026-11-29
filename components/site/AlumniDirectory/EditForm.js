"use client";

import { useEffect, useRef, useState, forwardRef, useImperativeHandle } from "react";
import { Col, Collapse, Form, Input, Row, Select, Spin, message } from "antd";
import ManageSectionFields from "@/components/admin/ManageSectionFields";
import TitleAndColorsSection from "@/components/admin/TitleAndColorsSection";
import { SwitchSettingsCard } from "@/components/admin/SettingsCardList";
import { getManageSectionInitialValues, getManageSectionPayload } from "@/lib/manageSectionFields";
import {
  normalizeTitleHighlightColorItems,
  normalizeTitleListItems,
} from "@/lib/titleAndColorsConfig";
import {
  ALUMNI_DIRECTORY_COLUMN_OPTIONS,
  ALUMNI_DIRECTORY_PAGE_SIZE_OPTIONS,
  ALUMNI_DIRECTORY_PREFIX,
  normalizeAlumniDirectoryProps,
} from "./alumniDirectoryData";

const API_PATH = "/api/theme/AlumniDirectory";
const PREFIX = ALUMNI_DIRECTORY_PREFIX;

const TITLE_COLORS = {
  titleListHeader: "Section heading",
  titleListItems: normalizeTitleListItems("AlumniDirectory", [
    { key: "subTitleEnabled", type: "switch", name: "alumniDirectorySubTitleEnabled", label: "Show subtitle", tooltip: "Show or hide the small heading above the title" },
    { key: "subTitle", type: "input", name: "alumniDirectorySubTitle", label: "Subtitle", tooltip: "Small heading above the title", placeholder: "e.g. Alumni network" },
    { key: "titleEnabled", type: "switch", name: "alumniDirectoryTitleEnabled", label: "Show title", tooltip: "Show or hide the section title" },
    { key: "mainTitle", type: "input", name: "alumniDirectoryMainTitle", label: "Main title", tooltip: "Wrap accent text in *asterisks*", placeholder: "e.g. Find your *classmates*" },
  ]),
  colorListItems: normalizeTitleHighlightColorItems([
    { name: "alumniDirectorySubTitleColorKey", label: "Subtitle", tooltip: "Theme color for the subtitle" },
    { name: "alumniDirectoryMainTitleColorKey", label: "Main title", tooltip: "Theme color for the main title" },
    { name: "alumniDirectoryTextColorKey", label: "Intro text", tooltip: "Theme color for the text under the title" },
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
    ...normalizeAlumniDirectoryProps(data),
    ...getManageSectionInitialValues(PREFIX, data),
  };
}

function AlumniDirectoryEditForm(
  { source, initialData: initialDataProp, onSaveToPage, onSuccess, themeColorOptions: themeColorOptionsProp = [] },
  ref,
) {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [themeColorOptions, setThemeColorOptions] = useState(themeColorOptionsProp);
  const themeFetchedRef = useRef(false);
  const isPageBlock = source === "page";
  const showAccountButton = Form.useWatch("alumniDirectoryShowAccountButton", form);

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
      .catch(() => message.error("Failed to load Alumni Directory"))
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
          ...normalizeAlumniDirectoryProps(values),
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
            message.success("Alumni Directory saved");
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
        The list shows approved alumni who chose to appear in the directory. Who can see it
        (everyone, or signed-in alumni only) is set in Alumni → Settings.
      </p>
      <Collapse
        destroyInactivePanel={false}
        defaultActiveKey={["content", "filters"]}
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
            label: "Intro & Search",
            forceRender: true,
            children: (
              <>
                <Form.Item name="alumniDirectoryIntro" label="Intro text (optional)">
                  <Input.TextArea rows={3} maxLength={600} showCount placeholder="A sentence or two under the title" />
                </Form.Item>
                <Form.Item
                  name="alumniDirectorySearchPlaceholder"
                  label="Search box hint"
                  tooltip="Grey text inside the empty search box. Search looks at name, organisation, job title, city and course."
                  style={{ marginBottom: 0 }}
                >
                  <Input maxLength={120} placeholder="Search by name, job or city" />
                </Form.Item>
              </>
            ),
          },
          {
            key: "filters",
            label: "Filters",
            forceRender: true,
            children: (
              <>
                <SwitchSettingsCard
                  title="Show these filters"
                  items={[
                    { name: "alumniDirectoryFilterInstitution", label: "Institution", tooltip: "Lists the institutions members have chosen" },
                    { name: "alumniDirectoryFilterBatch", label: "Batch", tooltip: "Lists the batch years members have entered" },
                    { name: "alumniDirectoryFilterCountry", label: "Country", tooltip: "Lists the countries members live in" },
                    { name: "alumniDirectoryFilterProfession", label: "Profession", tooltip: "Lists the professions members have chosen" },
                  ]}
                />
                <p style={{ margin: "12px 0 0", color: "rgba(0,0,0,0.45)" }}>
                  A filter with nothing to choose from is hidden on the site.
                </p>
              </>
            ),
          },
          {
            key: "layout",
            label: "Layout",
            forceRender: true,
            children: (
              <Row gutter={[16, 0]}>
                <Col xs={24} md={12}>
                  <Form.Item
                    name="alumniDirectoryColumns"
                    label="Cards per row on large screens"
                    tooltip="Tablets show 2 per row and phones 2 smaller cards per row"
                  >
                    <Select options={ALUMNI_DIRECTORY_COLUMN_OPTIONS} />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item name="alumniDirectoryPageSize" label="Alumni per page">
                    <Select options={ALUMNI_DIRECTORY_PAGE_SIZE_OPTIONS} />
                  </Form.Item>
                </Col>
              </Row>
            ),
          },
          {
            key: "account-button",
            label: "Join / Account Button",
            forceRender: true,
            children: (
              <>
                <SwitchSettingsCard
                  title="Button"
                  items={[
                    {
                      name: "alumniDirectoryShowAccountButton",
                      label: "Show the button",
                      tooltip: "Links to the alumni account page, where people sign in, join or edit their profile",
                    },
                  ]}
                />
                {showAccountButton !== false ? (
                  <Row gutter={[16, 0]} style={{ marginTop: 16 }}>
                    <Col xs={24} md={12}>
                      <Form.Item
                        name="alumniDirectoryJoinLabel"
                        label="Label for visitors"
                        tooltip="Shown to people who aren't signed in"
                        rules={[{ required: true, whitespace: true, message: "Add a label" }]}
                      >
                        <Input maxLength={60} placeholder="Join the alumni network" />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={12}>
                      <Form.Item
                        name="alumniDirectoryAccountLabel"
                        label="Label for signed-in alumni"
                        rules={[{ required: true, whitespace: true, message: "Add a label" }]}
                      >
                        <Input maxLength={60} placeholder="My alumni account" />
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

export default forwardRef(AlumniDirectoryEditForm);

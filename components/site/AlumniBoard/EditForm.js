"use client";

import { useEffect, useRef, useState, forwardRef, useImperativeHandle } from "react";
import { Col, Collapse, Form, Input, Row, Select, Spin, Switch, message } from "antd";
import ManageSectionFields from "@/components/admin/ManageSectionFields";
import TitleAndColorsSection from "@/components/admin/TitleAndColorsSection";
import SortableFormList from "@/components/admin/SortableFormList";
import { SwitchSettingsCard } from "@/components/admin/SettingsCardList";
import { getManageSectionInitialValues, getManageSectionPayload } from "@/lib/manageSectionFields";
import {
  normalizeTitleHighlightColorItems,
  normalizeTitleListItems,
} from "@/lib/titleAndColorsConfig";
import {
  ALUMNI_BOARD_COLUMN_OPTIONS,
  ALUMNI_BOARD_PREFIX,
  ALUMNI_BOARD_TAB_INFO,
  normalizeAlumniBoardProps,
} from "./alumniBoardData";

const API_PATH = "/api/theme/AlumniBoard";
const PREFIX = ALUMNI_BOARD_PREFIX;

const TYPE_HINTS = {
  job: "Job openings posted by alumni or MESCO",
  community: "Questions, news and conversations between alumni",
  story: "Alumni stories. Always visible to everyone.",
  meetup: "MESCO events tagged for alumni, then meetups posted by members",
};

const TITLE_COLORS = {
  titleListHeader: "Section heading",
  titleListItems: normalizeTitleListItems("AlumniBoard", [
    { key: "subTitleEnabled", type: "switch", name: "alumniBoardSubTitleEnabled", label: "Show subtitle", tooltip: "Show or hide the small heading above the title" },
    { key: "subTitle", type: "input", name: "alumniBoardSubTitle", label: "Subtitle", tooltip: "Small heading above the title", placeholder: "e.g. Alumni board" },
    { key: "titleEnabled", type: "switch", name: "alumniBoardTitleEnabled", label: "Show title", tooltip: "Show or hide the section title" },
    { key: "mainTitle", type: "input", name: "alumniBoardMainTitle", label: "Main title", tooltip: "Wrap accent text in *asterisks*", placeholder: "e.g. Jobs, stories and *meetups*" },
  ]),
  colorListItems: normalizeTitleHighlightColorItems([
    { name: "alumniBoardSubTitleColorKey", label: "Subtitle", tooltip: "Theme color for the subtitle" },
    { name: "alumniBoardMainTitleColorKey", label: "Main title", tooltip: "Theme color for the main title" },
    { name: "alumniBoardTextColorKey", label: "Intro text", tooltip: "Theme color for the text under the title" },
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
    ...normalizeAlumniBoardProps(data),
    ...getManageSectionInitialValues(PREFIX, data),
  };
}

function useReorderTransition() {
  const [movedIndex, setMovedIndex] = useState(-1);
  const [direction, setDirection] = useState("up");
  return {
    reorderMovedIndex: movedIndex,
    reorderDirection: direction,
    onMoveWithTransition: (from, to) => {
      setDirection(to < from ? "up" : "down");
      setMovedIndex(to);
      setTimeout(() => setMovedIndex(-1), 400);
    },
  };
}

function TabsEditor({ form }) {
  const tabs = Form.useWatch("alumniBoardTabs", form) || [];
  const reorder = useReorderTransition();
  return (
    <Form.List name="alumniBoardTabs">
      {(fields, { add, remove, move }) => (
        <SortableFormList
          fields={fields}
          add={add}
          remove={remove}
          move={move}
          itemLabel="Tab"
          hideAdd
          hideRemove
          resolveItemTitle={(name) => {
            const tab = tabs?.[name] || {};
            const label = String(tab.label || "").trim() || ALUMNI_BOARD_TAB_INFO[tab.type]?.label || "Tab";
            return `${name + 1}. ${label}${tab.enabled === false ? " (hidden)" : ""}`;
          }}
          {...reorder}
          renderItemContent={(name, restField) => {
            const type = tabs?.[name]?.type;
            return (
              <Row gutter={[12, 0]} align="bottom">
                <Form.Item {...restField} name={[name, "type"]} hidden>
                  <Input />
                </Form.Item>
                <Col xs={24} md={16}>
                  <Form.Item
                    {...restField}
                    name={[name, "label"]}
                    label="Tab label"
                    tooltip={TYPE_HINTS[type]}
                    rules={[{ required: true, whitespace: true, message: "Add a label" }]}
                  >
                    <Input maxLength={40} placeholder={ALUMNI_BOARD_TAB_INFO[type]?.label} />
                  </Form.Item>
                </Col>
                <Col xs={24} md={8}>
                  <Form.Item
                    {...restField}
                    name={[name, "enabled"]}
                    label="Show this tab"
                    valuePropName="checked"
                  >
                    <Switch />
                  </Form.Item>
                </Col>
              </Row>
            );
          }}
        />
      )}
    </Form.List>
  );
}

function AlumniBoardEditForm(
  { source, initialData: initialDataProp, onSaveToPage, onSuccess, themeColorOptions: themeColorOptionsProp = [] },
  ref,
) {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [themeColorOptions, setThemeColorOptions] = useState(themeColorOptionsProp);
  const themeFetchedRef = useRef(false);
  const isPageBlock = source === "page";
  const watchedTabs = Form.useWatch("alumniBoardTabs", form);
  const showPostButton = Form.useWatch("alumniBoardShowPostButton", form);

  const enabledTabs = (Array.isArray(watchedTabs) ? watchedTabs : []).filter((tab) => tab?.enabled !== false && tab?.type);
  const defaultTabOptions = enabledTabs.map((tab) => ({
    value: tab.type,
    label: String(tab.label || "").trim() || ALUMNI_BOARD_TAB_INFO[tab.type]?.label || tab.type,
  }));

  // Keep the default tab pointing at a tab that is shown.
  const enabledTypesKey = enabledTabs.map((tab) => tab.type).join(",");
  useEffect(() => {
    const types = enabledTypesKey ? enabledTypesKey.split(",") : [];
    if (!types.length) return;
    const current = form.getFieldValue("alumniBoardDefaultTab");
    if (!types.includes(current)) form.setFieldValue("alumniBoardDefaultTab", types[0]);
  }, [enabledTypesKey, form]);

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
      .catch(() => message.error("Failed to load Alumni Board"))
      .finally(() => setLoading(false));
    // themeColorOptionsProp only seeds the options; reloading on it would reset edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form, isPageBlock, initialDataProp]);

  const handleUpdate = () =>
    form
      .validateFields()
      .then(() => {
        const values = form.getFieldsValue(true);
        const tabs = Array.isArray(values.alumniBoardTabs) ? values.alumniBoardTabs : [];
        if (!tabs.some((tab) => tab?.enabled !== false)) {
          message.error("Show at least one tab");
          return;
        }
        const payload = {
          ...normalizeAlumniBoardProps(values),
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
            message.success("Alumni Board saved");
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
        Posts appear here once MESCO publishes them in Alumni → Posts. Who can see jobs, community
        posts and meetups (everyone, or signed-in alumni only) is set in Alumni → Settings. Stories
        are always public.
      </p>
      <Collapse
        destroyInactivePanel={false}
        defaultActiveKey={["tabs"]}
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
              <Form.Item name="alumniBoardIntro" label="Intro text (optional)" style={{ marginBottom: 0 }}>
                <Input.TextArea rows={3} maxLength={600} showCount placeholder="A sentence or two under the title" />
              </Form.Item>
            ),
          },
          {
            key: "tabs",
            label: "Tabs",
            forceRender: true,
            children: (
              <>
                <p style={{ marginTop: 0, color: "rgba(0,0,0,0.45)" }}>
                  Drag to change the order. Switch off a tab to hide it.
                </p>
                <TabsEditor form={form} />
                <Form.Item
                  name="alumniBoardDefaultTab"
                  label="Tab that opens first"
                  style={{ marginBottom: 0 }}
                >
                  <Select options={defaultTabOptions} placeholder="Show at least one tab" />
                </Form.Item>
              </>
            ),
          },
          {
            key: "layout",
            label: "Layout",
            forceRender: true,
            children: (
              <Form.Item
                name="alumniBoardColumns"
                label="Cards per row on large screens"
                tooltip="Tablets show 2 per row and phones 1"
                style={{ marginBottom: 0 }}
              >
                <Select options={ALUMNI_BOARD_COLUMN_OPTIONS} />
              </Form.Item>
            ),
          },
          {
            key: "post-button",
            label: "Post Button",
            forceRender: true,
            children: (
              <>
                <SwitchSettingsCard
                  title="Button"
                  items={[
                    {
                      name: "alumniBoardShowPostButton",
                      label: "Show the post button",
                      tooltip:
                        "Approved alumni see the first label and go straight to writing a post of that tab's kind. Visitors see the second label and go to sign in. Hidden for kinds members can't post (Alumni → Settings).",
                    },
                  ]}
                />
                {showPostButton !== false ? (
                  <Row gutter={[16, 0]} style={{ marginTop: 16 }}>
                    <Col xs={24} md={12}>
                      <Form.Item
                        name="alumniBoardWriteLabel"
                        label="Label for approved alumni"
                        rules={[{ required: true, whitespace: true, message: "Add a label" }]}
                      >
                        <Input maxLength={60} placeholder="Write a post" />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={12}>
                      <Form.Item
                        name="alumniBoardSignInLabel"
                        label="Label for visitors"
                        rules={[{ required: true, whitespace: true, message: "Add a label" }]}
                      >
                        <Input maxLength={60} placeholder="Sign in to post" />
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

export default forwardRef(AlumniBoardEditForm);

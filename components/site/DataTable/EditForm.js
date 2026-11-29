"use client";

import { useEffect, useRef, useState, forwardRef, useImperativeHandle } from "react";
import { Button, Col, Collapse, Form, Input, Row, Select, Spin, Switch, message } from "antd";
import { PlusOutlined } from "@ant-design/icons";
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
  DATA_TABLE_COLUMN_TYPE_OPTIONS,
  DATA_TABLE_MAX_COLUMNS,
  DATA_TABLE_MAX_ROWS,
  DATA_TABLE_MOBILE_LAYOUT_OPTIONS,
  DATA_TABLE_PREFIX,
  newColumnId,
  normalizeDataTableProps,
} from "./dataTableData";

const API_PATH = "/api/theme/DataTable";
const PREFIX = DATA_TABLE_PREFIX;

// Kept next to the component (instead of lib/titleAndColorsConfig.js) so the
// table stays self-contained; same shape the shared Title & Colors UI expects.
const TITLE_COLORS = {
  titleListHeader: "Section heading",
  titleListItems: normalizeTitleListItems("DataTable", [
    { key: "subTitleEnabled", type: "switch", name: "dataTableSubTitleEnabled", label: "Show subtitle", tooltip: "Show or hide the small heading above the title" },
    { key: "subTitle", type: "input", name: "dataTableSubTitle", label: "Subtitle", tooltip: "Small heading above the title", placeholder: "e.g. At a glance" },
    { key: "titleEnabled", type: "switch", name: "dataTableTitleEnabled", label: "Show title", tooltip: "Show or hide the section title" },
    { key: "mainTitle", type: "input", name: "dataTableMainTitle", label: "Main title", tooltip: "Wrap accent text in *asterisks*", placeholder: "e.g. Scholarships *awarded*" },
  ]),
  colorListItems: normalizeTitleHighlightColorItems([
    { name: "dataTableSubTitleColorKey", label: "Subtitle", tooltip: "Theme color for the subtitle" },
    { name: "dataTableMainTitleColorKey", label: "Main title", tooltip: "Theme color for the main title" },
    { name: "dataTableTextColorKey", label: "Table text", tooltip: "Theme color for cell text" },
    { name: "dataTableHeaderBgColorKey", label: "Header background", tooltip: "Used when header highlight is on (default: theme primary)" },
    { name: "dataTableHeaderTextColorKey", label: "Header text", tooltip: "Used when header highlight is on (default: white)" },
    { name: "dataTableStripeBgColorKey", label: "Striped row background", tooltip: "Background of every second row" },
    { name: "dataTableBorderColorKey", label: "Borders", tooltip: "Table and row borders" },
    { name: "dataTableCardBgColorKey", label: "Table background", tooltip: "Background behind the table" },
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
    ...normalizeDataTableProps(data),
    dataTableTitleAlign: data?.dataTableTitleAlign ?? data?.titleAlign ?? "left",
    titleAlign: data?.titleAlign ?? data?.dataTableTitleAlign ?? "left",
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

function ColumnsEditor({ form }) {
  const columns = Form.useWatch("dataTableColumns", form) || [];
  const reorder = useReorderTransition();
  return (
    <Form.List name="dataTableColumns">
      {(fields, { add, remove, move }) => (
        <>
          <SortableFormList
            fields={fields}
            add={add}
            remove={remove}
            move={move}
            itemLabel="Column"
            hideAdd
            resolveItemTitle={(name) => {
              const label = String(columns?.[name]?.label || "").trim();
              return label ? `${name + 1}. ${label}` : `Column ${name + 1}`;
            }}
            {...reorder}
            renderItemContent={(name, restField) => (
              <Row gutter={[12, 0]}>
                <Form.Item {...restField} name={[name, "id"]} hidden>
                  <Input />
                </Form.Item>
                <Col xs={24} md={14}>
                  <Form.Item
                    {...restField}
                    name={[name, "label"]}
                    label="Column heading"
                    rules={[{ required: true, message: "Add a heading" }]}
                  >
                    <Input placeholder="e.g. Amount (₹)" maxLength={80} />
                  </Form.Item>
                </Col>
                <Col xs={24} md={10}>
                  <Form.Item
                    {...restField}
                    name={[name, "type"]}
                    label="Content"
                    tooltip="Number columns are right aligned so figures line up"
                  >
                    <Select options={DATA_TABLE_COLUMN_TYPE_OPTIONS} />
                  </Form.Item>
                </Col>
              </Row>
            )}
          />
          <Button
            block
            icon={<PlusOutlined />}
            disabled={fields.length >= DATA_TABLE_MAX_COLUMNS}
            onClick={() => add({ id: newColumnId(), label: "", type: "text" })}
          >
            Add column
          </Button>
        </>
      )}
    </Form.List>
  );
}

function RowsEditor({ form }) {
  const columns = Form.useWatch("dataTableColumns", form) || [];
  const rows = Form.useWatch("dataTableRows", form) || [];
  const reorder = useReorderTransition();
  const usableColumns = columns.filter((column) => column?.id);
  const firstId = usableColumns[0]?.id;

  if (!usableColumns.length) {
    return <p style={{ color: "rgba(0,0,0,0.45)" }}>Add at least one column first.</p>;
  }

  return (
    <Form.List name="dataTableRows">
      {(fields, { add, remove, move }) => (
        <>
          <SortableFormList
            fields={fields}
            add={add}
            remove={remove}
            move={move}
            itemLabel="Row"
            allowDeleteLast
            hideAdd
            resolveItemTitle={(name) => {
              const first = String(rows?.[name]?.cells?.[firstId] || "").trim();
              return first ? `${name + 1}. ${first}` : `Row ${name + 1}`;
            }}
            {...reorder}
            renderItemContent={(name, restField) => (
              <Row gutter={[12, 0]}>
                {usableColumns.map((column, index) => (
                  <Col xs={24} md={12} key={column.id}>
                    <Form.Item
                      {...restField}
                      name={[name, "cells", column.id]}
                      label={String(column.label || "").trim() || `Column ${index + 1}`}
                    >
                      <Input
                        maxLength={400}
                        inputMode={column.type === "number" ? "decimal" : undefined}
                        placeholder={column.type === "number" ? "e.g. 16450000 or ₹4.17 Cr" : ""}
                      />
                    </Form.Item>
                  </Col>
                ))}
                <Col span={24}>
                  <Form.Item
                    {...restField}
                    name={[name, "emphasis"]}
                    label="Highlight this row (e.g. a total)"
                    valuePropName="checked"
                    style={{ marginBottom: 0 }}
                  >
                    <Switch />
                  </Form.Item>
                </Col>
              </Row>
            )}
          />
          <Button
            block
            icon={<PlusOutlined />}
            disabled={fields.length >= DATA_TABLE_MAX_ROWS}
            onClick={() => add({ cells: {}, emphasis: false })}
          >
            Add row
          </Button>
        </>
      )}
    </Form.List>
  );
}

function DataTableEditForm(
  { source, initialData: initialDataProp, onSaveToPage, onSuccess, themeColorOptions: themeColorOptionsProp = [] },
  ref,
) {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [themeColorOptions, setThemeColorOptions] = useState(themeColorOptionsProp);
  const themeFetchedRef = useRef(false);
  const isPageBlock = source === "page";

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
      .catch(() => message.error("Failed to load Data Table"))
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
          ...normalizeDataTableProps(values),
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
            message.success("Data Table saved");
            onSuccess?.();
          })
          .catch((err) => message.error(err?.error || "Failed to save"))
          .finally(() => setSaving(false));
      })
      .catch(() => {
        message.error("Every column needs a heading");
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
      <Collapse
        destroyInactivePanel={false}
        defaultActiveKey={["columns", "rows"]}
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
            label: "Intro & Source",
            forceRender: true,
            children: (
              <>
                <Form.Item name="dataTableIntro" label="Intro text (optional)">
                  <Input.TextArea rows={3} maxLength={800} showCount placeholder="A sentence or two above the table" />
                </Form.Item>
                <Form.Item name="dataTableSourceNote" label="Source note (optional)" style={{ marginBottom: 0 }}>
                  <Input maxLength={300} placeholder="e.g. Source: Annual Report 2024-25" />
                </Form.Item>
              </>
            ),
          },
          {
            key: "columns",
            label: "Columns",
            forceRender: true,
            children: <ColumnsEditor form={form} />,
          },
          {
            key: "rows",
            label: "Rows",
            forceRender: true,
            children: <RowsEditor form={form} />,
          },
          {
            key: "table-settings",
            label: "Table Settings",
            forceRender: true,
            children: (
              <Row gutter={[0, 16]}>
                <Col span={24}>
                  <SwitchSettingsCard
                    title="Display"
                    items={[
                      { name: "dataTableHeaderHighlight", label: "Highlight header row", tooltip: "Header row in the theme colour (set under Title & Colors)" },
                      { name: "dataTableStriped", label: "Striped rows", tooltip: "Shade every second row" },
                      { name: "dataTableFirstColumnIsHeader", label: "First column is the row name", tooltip: "Shows the first column in bold and reads it out as the row heading" },
                      { name: "dataTableStickyFirstColumn", label: "Keep first column visible when scrolling", tooltip: "On narrow screens the first column stays in place while the rest scrolls" },
                      { name: "dataTableFormatNumbers", label: "Format plain numbers", tooltip: "In Number columns, 16450000 is shown as 1,64,50,000. Text such as ₹4.17 Cr is left as typed." },
                    ]}
                  />
                </Col>
                <Col span={24}>
                  <Form.Item name="dataTableMobileLayout" label="On phones" style={{ marginBottom: 0 }}>
                    <Select options={DATA_TABLE_MOBILE_LAYOUT_OPTIONS} />
                  </Form.Item>
                </Col>
              </Row>
            ),
          },
        ]}
      />
    </Form>
  );
}

export default forwardRef(DataTableEditForm);

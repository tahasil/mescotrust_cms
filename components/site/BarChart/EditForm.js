"use client";

import { useEffect, useRef, useState, forwardRef, useImperativeHandle } from "react";
import {
  Button,
  Card,
  Col,
  Collapse,
  Form,
  Input,
  InputNumber,
  Row,
  Select,
  Spin,
  Switch,
  message,
} from "antd";
import { DeleteOutlined, PlusOutlined } from "@ant-design/icons";
import ManageSectionFields from "@/components/admin/ManageSectionFields";
import TitleAndColorsSection from "@/components/admin/TitleAndColorsSection";
import SortableFormList from "@/components/admin/SortableFormList";
import { getManageSectionInitialValues, getManageSectionPayload } from "@/lib/manageSectionFields";
import {
  normalizeTitleHighlightColorItems,
  normalizeTitleListItems,
} from "@/lib/titleAndColorsConfig";
import {
  BAR_CHART_DEFAULT_CHART,
  BAR_CHART_DEFAULT_ROW,
  BAR_CHART_MAX_CHARTS,
  BAR_CHART_MAX_ROWS,
  BAR_CHART_NUMBER_FORMAT_OPTIONS,
  BAR_CHART_PREFIX,
  BAR_CHART_TYPE_OPTIONS,
  normalizeBarChartProps,
} from "./barChartData";

const API_PATH = "/api/theme/BarChart";
const PREFIX = BAR_CHART_PREFIX;

// Kept next to the component (instead of lib/titleAndColorsConfig.js) so the
// chart stays self-contained; same shape the shared Title & Colors UI expects.
const TITLE_COLORS = {
  titleListHeader: "Section heading",
  titleListItems: normalizeTitleListItems("BarChart", [
    { key: "subTitleEnabled", type: "switch", name: "barChartSubTitleEnabled", label: "Show subtitle", tooltip: "Show or hide the small heading above the title" },
    { key: "subTitle", type: "input", name: "barChartSubTitle", label: "Subtitle", tooltip: "Small heading above the title", placeholder: "e.g. In numbers" },
    { key: "titleEnabled", type: "switch", name: "barChartTitleEnabled", label: "Show title", tooltip: "Show or hide the section title" },
    { key: "mainTitle", type: "input", name: "barChartMainTitle", label: "Main title", tooltip: "Wrap accent text in *asterisks*", placeholder: "e.g. Where the money *goes*" },
  ]),
  colorListItems: normalizeTitleHighlightColorItems([
    { name: "barChartSubTitleColorKey", label: "Subtitle", tooltip: "Theme color for the subtitle" },
    { name: "barChartMainTitleColorKey", label: "Main title", tooltip: "Theme color for the main title" },
    { name: "barChartTextColorKey", label: "Chart text", tooltip: "Theme color for labels and descriptions" },
    { name: "barChartCardBgColorKey", label: "Chart card background", tooltip: "Theme color behind each chart" },
    { name: "barChartCardBorderColorKey", label: "Chart card border", tooltip: "Theme color for the chart card border" },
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
  const normalized = normalizeBarChartProps(data);
  return {
    ...normalized,
    barChartTitleAlign: data?.barChartTitleAlign ?? data?.titleAlign ?? "left",
    titleAlign: data?.titleAlign ?? data?.barChartTitleAlign ?? "left",
    ...getManageSectionInitialValues(PREFIX, data),
  };
}

function ChartRows({ chartName, form, themeColorOptions }) {
  const [movedIndex, setMovedIndex] = useState(-1);
  const [direction, setDirection] = useState("up");
  const rows = Form.useWatch(["barChartCharts", chartName, "rows"], form) || [];

  return (
    <Form.List name={[chartName, "rows"]}>
      {(fields, { add, remove, move }) => (
        <>
          <SortableFormList
            fields={fields}
            add={add}
            remove={remove}
            move={move}
            itemLabel="Bar"
            allowDeleteLast
            hideAdd
            resolveItemTitle={(name) => {
              const label = String(rows?.[name]?.label || "").trim();
              return label ? `${name + 1}. ${label}` : `Bar ${name + 1}`;
            }}
            reorderMovedIndex={movedIndex}
            reorderDirection={direction}
            onMoveWithTransition={(from, to) => {
              setDirection(to < from ? "up" : "down");
              setMovedIndex(to);
              setTimeout(() => setMovedIndex(-1), 400);
            }}
            renderItemContent={(name, restField) => (
              <Row gutter={[12, 0]}>
                <Col xs={24} md={14}>
                  <Form.Item
                    {...restField}
                    name={[name, "label"]}
                    label="Label"
                    rules={[{ required: true, message: "Add a label" }]}
                  >
                    <Input placeholder="e.g. Education" maxLength={120} />
                  </Form.Item>
                </Col>
                <Col xs={24} md={10}>
                  <Form.Item
                    {...restField}
                    name={[name, "value"]}
                    label="Value"
                    tooltip="The number that sets the bar length. Use the full figure, e.g. 41700000."
                    rules={[{ required: true, message: "Add a number" }]}
                  >
                    <InputNumber min={0} style={{ width: "100%" }} placeholder="e.g. 41700000" />
                  </Form.Item>
                </Col>
                <Col xs={24} md={14}>
                  <Form.Item
                    {...restField}
                    name={[name, "displayText"]}
                    label="Display text (optional)"
                    tooltip="Shown instead of the number, e.g. ₹4.17 Cr. Leave empty to show the formatted number."
                  >
                    <Input placeholder="e.g. ₹4.17 Cr" maxLength={40} />
                  </Form.Item>
                </Col>
                <Col xs={24} md={10}>
                  <Form.Item
                    {...restField}
                    name={[name, "colorKey"]}
                    label="Colour (optional)"
                    tooltip="Leave empty to use the theme colours"
                  >
                    <Select allowClear placeholder="Theme default" options={themeColorOptions} />
                  </Form.Item>
                </Col>
              </Row>
            )}
          />
          <Button
            block
            icon={<PlusOutlined />}
            disabled={fields.length >= BAR_CHART_MAX_ROWS}
            onClick={() => add({ ...BAR_CHART_DEFAULT_ROW })}
          >
            Add bar
          </Button>
        </>
      )}
    </Form.List>
  );
}

function ChartFields({ chartName, form, themeColorOptions }) {
  const type = Form.useWatch(["barChartCharts", chartName, "type"], form);
  const isStacked = type === "stacked";

  return (
    <>
      <Row gutter={[12, 0]}>
        <Col xs={24} md={12}>
          <Form.Item name={[chartName, "title"]} label="Chart title">
            <Input placeholder="e.g. Programme spend 2024-25" maxLength={160} />
          </Form.Item>
        </Col>
        <Col xs={24} md={12}>
          <Form.Item name={[chartName, "type"]} label="Chart type">
            <Select options={BAR_CHART_TYPE_OPTIONS} />
          </Form.Item>
        </Col>
        <Col span={24}>
          <Form.Item name={[chartName, "subtitle"]} label="Chart subtitle">
            <Input placeholder="e.g. Share of total spend by programme" maxLength={240} />
          </Form.Item>
        </Col>
        <Col xs={24} md={12}>
          <Form.Item name={[chartName, "numberFormat"]} label="Number format">
            <Select options={BAR_CHART_NUMBER_FORMAT_OPTIONS} />
          </Form.Item>
        </Col>
        <Col xs={24} md={12}>
          <Form.Item name={[chartName, "decimals"]} label="Decimal places">
            <InputNumber min={0} max={4} style={{ width: "100%" }} />
          </Form.Item>
        </Col>
        <Col xs={12} md={6}>
          <Form.Item name={[chartName, "prefix"]} label="Prefix" tooltip="Added before numbers, e.g. ₹">
            <Input placeholder="₹" maxLength={12} />
          </Form.Item>
        </Col>
        <Col xs={12} md={6}>
          <Form.Item name={[chartName, "suffix"]} label="Suffix" tooltip="Added after numbers, e.g. % or students">
            <Input placeholder="%" maxLength={16} />
          </Form.Item>
        </Col>
        <Col xs={24} md={12}>
          <Form.Item name={[chartName, "unitLabel"]} label="Unit note" tooltip="Small note above the chart, e.g. Amount in rupees">
            <Input placeholder="e.g. Amount in rupees" maxLength={80} />
          </Form.Item>
        </Col>
        <Col span={24}>
          <Form.Item name={[chartName, "sourceNote"]} label="Source note">
            <Input placeholder="e.g. Source: Annual Report 2024-25" maxLength={300} />
          </Form.Item>
        </Col>
        {!isStacked ? (
          <>
            <Col xs={24} md={12}>
              <Form.Item name={[chartName, "barColorKey"]} label="Bar colour" tooltip="Used for every bar that has no colour of its own">
                <Select allowClear placeholder="Theme primary" options={themeColorOptions} />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item
                name={[chartName, "height"]}
                label="Chart height (px)"
                tooltip="Vertical bars only. Phones use at most 260px."
              >
                <InputNumber min={200} max={560} step={20} style={{ width: "100%" }} disabled={type !== "vertical"} />
              </Form.Item>
            </Col>
            <Col xs={12} md={8}>
              <Form.Item name={[chartName, "multiColor"]} label="Colour per bar" valuePropName="checked">
                <Switch />
              </Form.Item>
            </Col>
            <Col xs={12} md={8}>
              <Form.Item name={[chartName, "showValues"]} label="Show values" valuePropName="checked">
                <Switch />
              </Form.Item>
            </Col>
            <Col xs={12} md={8}>
              <Form.Item name={[chartName, "showGridlines"]} label="Gridlines" valuePropName="checked">
                <Switch />
              </Form.Item>
            </Col>
          </>
        ) : (
          <Col span={24}>
            <p style={{ color: "rgba(0,0,0,0.45)", fontSize: 12, marginTop: -8 }}>
              Each bar below becomes one segment. Segments are sized by their share of the total and listed in a legend.
            </p>
          </Col>
        )}
      </Row>
      <div style={{ fontSize: 13, fontWeight: 600, color: "rgba(0,0,0,0.65)", margin: "4px 0 8px" }}>
        {isStacked ? "Segments" : "Bars"}
      </div>
      <ChartRows chartName={chartName} form={form} themeColorOptions={themeColorOptions} />
    </>
  );
}

function BarChartEditForm(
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
      .catch(() => message.error("Failed to load Bar Chart"))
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
          ...normalizeBarChartProps(values),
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
            message.success("Bar Chart saved");
            onSuccess?.();
          })
          .catch((err) => message.error(err?.error || "Failed to save"))
          .finally(() => setSaving(false));
      })
      .catch(() => {
        message.error("Some chart rows are missing a label or value");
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
        defaultActiveKey={["charts"]}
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
            children: (
              <>
                <TitleAndColorsSection form={form} themeColorOptions={themeColorOptions} {...TITLE_COLORS} />
                <Form.Item name="barChartIntro" label="Intro text (optional)" style={{ marginTop: 16 }}>
                  <Input.TextArea rows={3} maxLength={600} showCount placeholder="One or two sentences above the charts" />
                </Form.Item>
              </>
            ),
          },
          {
            key: "charts",
            label: "Charts",
            forceRender: true,
            children: (
              <Form.List name="barChartCharts">
                {(fields, { add, remove }) => (
                  <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                    {fields.map(({ key, name }) => (
                      <Card
                        key={key}
                        size="small"
                        title={`Chart ${name + 1}`}
                        extra={
                          <Button
                            type="text"
                            danger
                            size="small"
                            icon={<DeleteOutlined />}
                            onClick={() => remove(name)}
                            aria-label={`Remove chart ${name + 1}`}
                          />
                        }
                      >
                        <ChartFields chartName={name} form={form} themeColorOptions={themeColorOptions} />
                      </Card>
                    ))}
                    {fields.length < BAR_CHART_MAX_CHARTS ? (
                      <Button
                        type="dashed"
                        icon={<PlusOutlined />}
                        onClick={() =>
                          add({
                            ...BAR_CHART_DEFAULT_CHART,
                            title: "",
                            subtitle: "",
                            sourceNote: "",
                            rows: [{ ...BAR_CHART_DEFAULT_ROW }],
                          })
                        }
                      >
                        {fields.length ? "Add a second chart (shown side by side)" : "Add chart"}
                      </Button>
                    ) : null}
                    {fields.length === 2 ? (
                      <Form.Item
                        name="barChartSideBySide"
                        label="Show the two charts side by side on wide screens"
                        valuePropName="checked"
                        style={{ marginBottom: 0 }}
                      >
                        <Switch />
                      </Form.Item>
                    ) : null}
                  </div>
                )}
              </Form.List>
            ),
          },
        ]}
      />
    </Form>
  );
}

export default forwardRef(BarChartEditForm);

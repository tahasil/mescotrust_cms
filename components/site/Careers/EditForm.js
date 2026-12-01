"use client";

import { useState, useEffect, useRef, forwardRef, useImperativeHandle } from "react";
import { Alert, Form, Input, Row, Col, Collapse, message, Spin, Select, Switch } from "antd";
import ManageSectionFields from "@/components/admin/ManageSectionFields";
import SortableFormList from "@/components/admin/SortableFormList";
import TitleAndColorsSection from "@/components/admin/TitleAndColorsSection";
import { getManageSectionInitialValues, getManageSectionPayload } from "@/lib/manageSectionFields";
import { getTitleAndColorsConfig } from "@/lib/titleAndColorsConfig";
import { getBlockName, getDefaultOpeningKind, resolveOpeningKind } from "@/lib/careers/openings";

const API_PATH = "/api/theme/Careers";
const PREFIX = "careers";

const OPENING_TYPE_OPTIONS = [
  { label: "Job", value: "job" },
  { label: "Internship", value: "internship" },
];

function isExternalUrl(url) {
  return /^(https?:\/\/|mailto:)/i.test(String(url || "").trim());
}

const DEFAULT_ITEMS = [
  { title: "Programme Coordinator", department: "Education Dept.", location: "Mumbai", type: "Full-time", applyUrl: "Programme Coordinator", btnText: "Apply Now" },
  { title: "Medical Officer", department: "Healthcare", location: "Mumbai", type: "Full-time", applyUrl: "Medical Officer", btnText: "Apply Now" },
  { title: "Content & Communications Executive", department: "Media", location: "Mumbai", type: "Full-time", applyUrl: "Content & Communications Executive", btnText: "Apply Now" },
];

// The card title is the role offered in the application form on the page
// (NEW-03), so the old "Apply URL" role name is no longer needed. Only a real
// external link (https:// or mailto:) is kept; anything else is dropped.
function normalizeItem(it, defaultKind = "job") {
  const applyUrl = it?.applyUrl != null ? String(it.applyUrl).trim() : "";
  return {
    title: it?.title != null ? String(it.title).trim() : "",
    openingType: resolveOpeningKind(it, defaultKind),
    department: it?.department != null ? String(it.department).trim() : "",
    location: it?.location != null ? String(it.location).trim() : "",
    type: it?.type != null ? String(it.type).trim() : "",
    applyUrl: isExternalUrl(applyUrl) ? applyUrl : "",
    btnText: it?.btnText != null ? String(it.btnText).trim() : "Apply Now",
  };
}

function CareersEditForm({ source, initialData: initialDataProp, onSaveToPage, onSuccess, onCancel, themeColorOptions: themeColorOptionsProp = [], allPageBlocks = [] }, ref) {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [themeColorOptions, setThemeColorOptions] = useState(themeColorOptionsProp);
  const [reorderMovedIndex, setReorderMovedIndex] = useState(-1);
  const [reorderDirection, setReorderDirection] = useState("up");
  const themeFetchedForColorsRef = useRef(false);
  const isPageBlock = source === "page";
  const pageBlockNames = Array.isArray(allPageBlocks) ? allPageBlocks.map(getBlockName) : [];
  const pageHasCareersForm = pageBlockNames.includes("CareersUpload");
  const pageHasInternshipForm = pageBlockNames.includes("InternshipUpload");
  const defaultKind = getDefaultOpeningKind({
    hasCareersForm: pageHasCareersForm,
    hasInternshipForm: pageHasInternshipForm,
  });

  useEffect(() => {
    if (themeColorOptionsProp?.length > 0) setThemeColorOptions(themeColorOptionsProp);
  }, [themeColorOptionsProp]);

  useEffect(() => {
    setLoading(true);
    const setFormAndColors = (data, theme) => {
      const items = Array.isArray(data?.careersItems)
        ? data.careersItems.map((it) => normalizeItem(it, defaultKind))
        : [];
      form.setFieldsValue({
        ...getManageSectionInitialValues(PREFIX, data),
        mainTitle: data?.mainTitle != null ? String(data.mainTitle).trim() : "",
        subTitle: data?.subTitle != null ? String(data.subTitle).trim() : "",
        titleColorKey: data?.titleColorKey != null ? String(data.titleColorKey).trim() : "",
        careersTitleEnabled: data?.careersTitleEnabled !== false,
        careersSubTitleEnabled: data?.careersSubTitleEnabled !== false,
        careersSubTitleColorKey: data?.careersSubTitleColorKey != null ? String(data.careersSubTitleColorKey).trim() : "",
        careersJobTitleColorKey: data?.careersJobTitleColorKey != null ? String(data.careersJobTitleColorKey).trim() : "",
        careersMetaIconColorKey: data?.careersMetaIconColorKey != null ? String(data.careersMetaIconColorKey).trim() : "",
        careersMetaTextColorKey: data?.careersMetaTextColorKey != null ? String(data.careersMetaTextColorKey).trim() : "",
        careersBtnBgColorKey: data?.careersBtnBgColorKey != null ? String(data.careersBtnBgColorKey).trim() : "",
        careersBtnTextColorKey: data?.careersBtnTextColorKey != null ? String(data.careersBtnTextColorKey).trim() : "",
        careersShowInternshipOpenings: data?.careersShowInternshipOpenings === true,
        careersInternshipLinkEnabled: data?.careersInternshipLinkEnabled !== false,
        careersInternshipLinkText: data?.careersInternshipLinkText != null ? String(data.careersInternshipLinkText) : "",
        careersItems: items.length > 0 ? items : DEFAULT_ITEMS.map((it) => normalizeItem(it, defaultKind)),
      });
      if (theme) {
        const palette = theme?.themePalette || {};
        const customColors = Array.isArray(theme?.colors) ? theme.colors : [];
        const names = [...new Set([...Object.keys(palette), ...customColors.map((c) => c?.name).filter(Boolean)])].sort();
        setThemeColorOptions(names.map((name) => ({ label: name, value: name })));
      }
    };

    if (isPageBlock) {
      const data = initialDataProp ?? {};
      setFormAndColors(data);
      if (!themeFetchedForColorsRef.current) {
        themeFetchedForColorsRef.current = true;
        fetch("/api/theme", { cache: "no-store" })
          .then((res) => (res.ok ? res.json() : {}))
          .then((theme) => setFormAndColors(data, theme))
          .catch(() => {})
          .finally(() => setLoading(false));
      } else {
        setLoading(false);
      }
      return;
    }
    Promise.all([
      fetch(API_PATH, { cache: "no-store" }).then((res) => (res.ok ? res.json() : {})),
      fetch("/api/theme", { cache: "no-store" }).then((res) => (res.ok ? res.json() : {})),
    ])
      .then(([data, theme]) => setFormAndColors(data, theme))
      .catch(() => message.error("Failed to load Careers"))
      .finally(() => setLoading(false));
  }, [form, isPageBlock, initialDataProp, defaultKind]);

  const handleUpdate = () => {
    form.validateFields().then(() => {
      const values = form.getFieldsValue(true);
      const rawItems = values.careersItems ?? [];
      const items = Array.isArray(rawItems) ? rawItems.map((it) => normalizeItem(it, defaultKind)) : [];
      const payload = {
        ...getManageSectionPayload(PREFIX, values),
        mainTitle: values.mainTitle != null ? String(values.mainTitle).trim() : "",
        subTitle: values.subTitle != null ? String(values.subTitle).trim() : "",
        titleColorKey: values.titleColorKey != null ? String(values.titleColorKey).trim() : "",
        careersTitleEnabled: values.careersTitleEnabled !== false,
        careersSubTitleEnabled: values.careersSubTitleEnabled !== false,
        careersSubTitleColorKey: values.careersSubTitleColorKey != null ? String(values.careersSubTitleColorKey).trim() : "",
        careersJobTitleColorKey: values.careersJobTitleColorKey != null ? String(values.careersJobTitleColorKey).trim() : "",
        careersMetaIconColorKey: values.careersMetaIconColorKey != null ? String(values.careersMetaIconColorKey).trim() : "",
        careersMetaTextColorKey: values.careersMetaTextColorKey != null ? String(values.careersMetaTextColorKey).trim() : "",
        careersBtnBgColorKey: values.careersBtnBgColorKey != null ? String(values.careersBtnBgColorKey).trim() : "",
        careersBtnTextColorKey: values.careersBtnTextColorKey != null ? String(values.careersBtnTextColorKey).trim() : "",
        careersShowInternshipOpenings: values.careersShowInternshipOpenings === true,
        careersInternshipLinkEnabled: values.careersInternshipLinkEnabled !== false,
        careersInternshipLinkText: values.careersInternshipLinkText != null ? String(values.careersInternshipLinkText).trim() : "",
        careersItems: items,
      };
      if (isPageBlock && onSaveToPage) {
        onSaveToPage(payload);
        message.success("Changes will be saved with the page");
        onSuccess?.();
        return;
      }
      setSaving(true);
      fetch(API_PATH, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
        .then((res) => { if (!res.ok) return res.json().then((d) => Promise.reject(d)); })
        .then(() => { message.success("Careers saved"); onSuccess?.(); })
        .catch((err) => message.error(err?.error || "Failed to save"))
        .finally(() => setSaving(false));
    }).catch(() => {});
  };

  useImperativeHandle(ref, () => ({ update: handleUpdate }), [defaultKind]);

  if (loading) {
    return <div style={{ padding: 48, textAlign: "center" }}><Spin /></div>;
  }

  return (
    <Form preserve={true} form={form} layout="vertical">
      <Collapse
        destroyInactivePanel={false}
        defaultActiveKey={[]}
        items={[
          {
            key: "manage-section",
            label: "Manage Section",
            children: <ManageSectionFields prefix={PREFIX} form={form} themeColorOptions={themeColorOptions} />,
          },
          {
            key: "title-colors",
            label: "Title & Colors",
            children: <TitleAndColorsSection form={form} themeColorOptions={themeColorOptions} {...getTitleAndColorsConfig("Careers")} />,
          },
          {
            key: "items",
            label: "Manage Jobs",
            children: (
              <>
              <Alert
                type="info"
                showIcon
                style={{ marginBottom: 16 }}
                message="These cards are the current openings"
                description={
                  <>
                    The application form on this page lists exactly these openings, plus Other: the Careers
                    form shows the Job cards and the Internship form shows the Internship cards. To close a
                    role, remove its card. Internship cards get an Internship label, and Apply takes people to
                    the internship form.
                  </>
                }
              />
              <Form.Item
                name="careersShowInternshipOpenings"
                label="Also show internship openings from the Internships page"
                valuePropName="checked"
                extra="Lists the openings from the page that has the internship application form, marked Internship, so they are kept in one place. Leave this off on the Internships page itself."
              >
                <Switch />
              </Form.Item>
              {defaultKind !== "internship" ? (
                <>
                  <Form.Item
                    name="careersInternshipLinkEnabled"
                    label="Show a link to the Internships page under the job list"
                    valuePropName="checked"
                    extra="So people looking for an internship can find the Internships page from Careers."
                  >
                    <Switch />
                  </Form.Item>
                  <Form.Item name="careersInternshipLinkText" label="Internships link text">
                    <Input placeholder="Looking for an internship? See internship opportunities" size="large" />
                  </Form.Item>
                </>
              ) : null}
              <Form.List name="careersItems">
                {(fields, { add, remove, move }) => (
                  <SortableFormList
                    fields={fields}
                    add={add}
                    remove={remove}
                    move={move}
                    itemLabel="Job"
                    addButtonText="Add job"
                    defaultAddPayload={{
                      title: "",
                      openingType: defaultKind,
                      department: "",
                      location: "",
                      type: defaultKind === "internship" ? "Internship" : "Full-time",
                      applyUrl: "",
                      btnText: "Apply Now",
                    }}
                    reorderMovedIndex={reorderMovedIndex}
                    reorderDirection={reorderDirection}
                    onMoveWithTransition={(from, to) => {
                      setReorderDirection(to < from ? "up" : "down");
                      setReorderMovedIndex(to);
                      setTimeout(() => setReorderMovedIndex(-1), 400);
                    }}
                    renderItemContent={(name, restField) => (
                      <Row gutter={[16, 16]}>
                        <Col span={16}>
                          <Form.Item
                            {...restField}
                            name={[name, "title"]}
                            label="Job Title"
                            extra="Shown on the card and offered as a role in the application form."
                            rules={[{ required: true, message: "Title is required" }]}
                          >
                            <Input placeholder="e.g. Programme Coordinator" size="large" />
                          </Form.Item>
                        </Col>
                        <Col span={8}>
                          <Form.Item {...restField} name={[name, "openingType"]} label="Opening type">
                            <Select size="large" options={OPENING_TYPE_OPTIONS} />
                          </Form.Item>
                        </Col>
                        <Col span={12}>
                          <Form.Item {...restField} name={[name, "department"]} label="Department">
                            <Input placeholder="e.g. Education Dept." size="large" />
                          </Form.Item>
                        </Col>
                        <Col span={12}>
                          <Form.Item {...restField} name={[name, "location"]} label="Location">
                            <Input placeholder="e.g. Mumbai" size="large" />
                          </Form.Item>
                        </Col>
                        <Col span={12}>
                          <Form.Item {...restField} name={[name, "type"]} label="Job Type">
                            <Input placeholder="e.g. Full-time" size="large" />
                          </Form.Item>
                        </Col>
                        <Col span={12}>
                          <Form.Item {...restField} name={[name, "btnText"]} label="Button Text">
                            <Input placeholder="Apply Now" size="large" />
                          </Form.Item>
                        </Col>
                        <Col span={24}>
                          <Form.Item
                            {...restField}
                            name={[name, "applyUrl"]}
                            label="External apply link (optional)"
                            extra="Leave empty so Apply opens the application form with this role selected. Only use this for a link to another site (https://...) or an email (mailto:...)."
                            rules={[
                              {
                                validator: (_, value) =>
                                  !value || isExternalUrl(value)
                                    ? Promise.resolve()
                                    : Promise.reject(new Error("Use a full https:// or mailto: link, or leave it empty")),
                              },
                            ]}
                          >
                            <Input placeholder="https://..." size="large" allowClear />
                          </Form.Item>
                        </Col>
                      </Row>
                    )}
                  />
                )}
              </Form.List>
              </>
            ),
          },
        ]}
      />
    </Form>
  );
}

export default forwardRef(CareersEditForm);

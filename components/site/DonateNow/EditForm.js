"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import {
  Alert,
  Col,
  Collapse,
  Form,
  Input,
  InputNumber,
  Row,
  Select,
  Space,
  Spin,
  message,
} from "antd";
import ManageSectionFields from "@/components/admin/ManageSectionFields";
import { SwitchSettingsCard } from "@/components/admin/SettingsCardList";
import SortableFormList from "@/components/admin/SortableFormList";
import TitleAndColorsSection from "@/components/admin/TitleAndColorsSection";
import MediaPickerInput from "@/components/admin/media/MediaPickerInput";
import {
  getManageSectionInitialValues,
  getManageSectionPayload,
} from "@/lib/manageSectionFields";
import { getTitleAndColorsConfig } from "@/lib/titleAndColorsConfig";
import {
  DONATE_NOW_BASE_FIELDS,
  DONATE_NOW_OTHER_PURPOSE_ID,
  DONATION_CATEGORY_OPTIONS,
  isNonZakatOnlyByDefault,
  isSchemeShownForType,
  MAX_SCHEME_QUANTITY,
  normalizeDonateNowConfig,
  normalizeDonationTypeSelector,
  PAN_REQUIRED_MIN_AMOUNT,
} from "@/lib/donateNowConfig";
import { findTrustedScheme } from "@/lib/donations/trustedSchemePrices";

const API_PATH = "/api/theme/DonateNow";
const PREFIX = "donateNow";

const VALIDATION_OPTIONS = [
  { label: "None", value: "none" },
  { label: "Lookup (email/mobile)", value: "lookup" },
  { label: "Email", value: "email" },
  { label: "Mobile", value: "phone" },
  { label: "PAN", value: "pan" },
  { label: "Name", value: "name" },
  { label: "Number", value: "number" },
  { label: "Amount", value: "amount" },
];

function toTrimmedString(value) {
  return String(value ?? "").trim();
}

function slugify(value) {
  return toTrimmedString(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

function resolvePurposeId(purpose = {}, index = 0) {
  const explicitId = toTrimmedString(purpose.id);
  if (explicitId) return explicitId;
  const nameSlug = slugify(purpose.name);
  if (nameSlug) return nameSlug;
  return `purpose-${index + 1}`;
}

function ensureUniquePurposeIds(purposes = []) {
  const seen = new Map();
  return purposes.map((purpose) => {
    const baseId = toTrimmedString(purpose.id) || "purpose";
    const nextCount = (seen.get(baseId) || 0) + 1;
    seen.set(baseId, nextCount);
    if (nextCount === 1) return purpose;
    return { ...purpose, id: `${baseId}-${nextCount}` };
  });
}

// OWN-02: the payment route charges the built-in price for each scheme, so the
// editor shows that price read-only and saves it back, instead of letting a
// different price be typed in. Schemes the payment route doesn't know are
// hidden on the website (see lib/donations/trustedSchemePrices.js).
function withTrustedPrice(purpose = {}) {
  if (!purpose || purpose.id === DONATE_NOW_OTHER_PURPOSE_ID) return purpose;
  const trusted = findTrustedScheme(purpose);
  if (!trusted) return { ...purpose, notChargeable: true };
  return {
    ...purpose,
    amount: trusted.fixedAmount,
    defaultAmount: trusted.fixedAmount,
    fixedAmount: trusted.fixedAmount,
    cardAmountText: trusted.cardAmountText,
    notChargeable: false,
  };
}

function getPurposeSelectOptions(values = []) {
  const seen = new Map();
  return values.map((purpose, index) => {
    const baseId = resolvePurposeId(purpose, index);
    const count = (seen.get(baseId) || 0) + 1;
    seen.set(baseId, count);
    const value = count === 1 ? baseId : `${baseId}-${count}`;
    return {
      label: toTrimmedString(purpose?.name) || value,
      value,
    };
  });
}

function normalizeFieldConfigForForm(fieldConfigMap, orderedFields = []) {
  const baseByKey = new Map(
    DONATE_NOW_BASE_FIELDS.map((baseField) => [baseField.key, baseField]),
  );
  const normalizedMap = {};
  DONATE_NOW_BASE_FIELDS.forEach((baseField) => {
    normalizedMap[baseField.key] = {
      ...baseField,
      ...(fieldConfigMap?.[baseField.key] || {}),
      label: toTrimmedString(fieldConfigMap?.[baseField.key]?.label || baseField.label),
      placeholder: toTrimmedString(
        fieldConfigMap?.[baseField.key]?.placeholder
          ? fieldConfigMap?.[baseField.key]?.placeholder
          : baseField.placeholder || "",
      ),
    };
  });

  const fieldsList =
    Array.isArray(orderedFields) && orderedFields.length > 0
      ? orderedFields.map((item, idx) => ({
          ...(baseByKey.get(item.key) || {}),
          ...item,
          key: item.key,
          label: toTrimmedString(item.label || normalizedMap[item.key]?.label || item.key),
          placeholder: toTrimmedString(
            item.placeholder
              ? item.placeholder
              : normalizedMap[item.key]?.placeholder || "",
          ),
          displayOrder: idx + 1,
        }))
      : DONATE_NOW_BASE_FIELDS.map((baseField, idx) => ({
          ...baseField,
          ...(normalizedMap[baseField.key] || {}),
          displayOrder: idx + 1,
        }));

  return { normalizedMap, fieldsList };
}

function normalizePurposeForSave(purpose = {}, index = 0) {
  const purposeId = resolvePurposeId(purpose, index);
  const isOtherDonation =
    purposeId === DONATE_NOW_OTHER_PURPOSE_ID ||
    toTrimmedString(purpose.name).toLowerCase() === "other donation";
  const amount =
    isOtherDonation
      ? 0
      : Number.isFinite(Number(purpose.amount)) && Number(purpose.amount) >= 0
        ? Number(purpose.amount)
        : Number.isFinite(Number(purpose.defaultAmount)) && Number(purpose.defaultAmount) >= 0
          ? Number(purpose.defaultAmount)
          : Number.isFinite(Number(purpose.fixedAmount)) && Number(purpose.fixedAmount) >= 0
            ? Number(purpose.fixedAmount)
            : 0;
  const showStudentsCount = isOtherDonation
    ? false
    : Boolean(purpose.showStudentsCount);
  const defaultStudentsCount =
    Number.isFinite(Number(purpose.defaultStudentsCount)) &&
    Number(purpose.defaultStudentsCount) >= 1
      ? Math.min(MAX_SCHEME_QUANTITY, Math.round(Number(purpose.defaultStudentsCount)))
      : 1;
  const name = toTrimmedString(purpose.name);
  const id = isOtherDonation ? DONATE_NOW_OTHER_PURPOSE_ID : purposeId;
  // The "Zakat Scheme" switch decides; a scheme saved before it uses the older
  // "Non-Zakat only" switch, or else the built-in rule.
  const isZakatScheme =
    typeof purpose.isZakatScheme === "boolean"
      ? purpose.isZakatScheme
      : typeof purpose.isNonZakatOnly === "boolean"
        ? !purpose.isNonZakatOnly
        : !isNonZakatOnlyByDefault({ id, name });
  const isNonZakatOnly = !isZakatScheme;
  const generatedAmountText =
    amount > 0
      ? `Rs. ${amount.toLocaleString("en-IN")}${
          showStudentsCount ? "/- per student" : "/-"
        }`
      : "";

  return {
    id,
    name: isOtherDonation ? "Other Donation" : name,
    cardTitle: isOtherDonation ? "Other Donation" : name,
    cardIcon: toTrimmedString(purpose.cardIcon),
    cardAmountText: toTrimmedString(purpose.cardAmountText) || generatedAmountText,
    cardDescription: toTrimmedString(purpose.cardDescription),
    amount,
    defaultAmount: amount,
    fixedAmount: amount,
    amountMode: isOtherDonation ? "custom" : "fixed",
    quantityFieldKey: "studentsCount",
    defaultStudentsCount,
    hiddenFields: showStudentsCount ? [] : ["studentsCount"],
    disabledFields: [],
    requiredFields: showStudentsCount ? ["studentsCount"] : [],
    additionalFields: [],
    displayOrder:
      Number.isFinite(Number(purpose.displayOrder)) && Number(purpose.displayOrder) > 0
        ? Number(purpose.displayOrder)
        : index + 1,
    active: isOtherDonation ? true : purpose.active !== false,
    showOnCard: !isOtherDonation,
    showStudentsCount,
    isZakatScheme: isOtherDonation ? true : isZakatScheme,
    isNonZakatOnly: isOtherDonation ? false : isNonZakatOnly,
    allowedDonationTypes:
      !isOtherDonation && isNonZakatOnly
        ? ["Non-Zakat"]
        : DONATION_CATEGORY_OPTIONS.map((option) => option.value),
    highlight: false,
    badgeText: "",
  };
}

function DonateNowEditForm(
  {
    source,
    initialData: initialDataProp,
    onSaveToPage,
    onSuccess,
    themeColorOptions: themeColorOptionsProp = [],
  },
  ref,
) {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [themeColorOptions, setThemeColorOptions] = useState(themeColorOptionsProp);
  const [reorderMovedIndex, setReorderMovedIndex] = useState(-1);
  const [reorderDirection, setReorderDirection] = useState("up");
  const [fieldReorderMovedIndex, setFieldReorderMovedIndex] = useState(-1);
  const [fieldReorderDirection, setFieldReorderDirection] = useState("up");
  const themeFetchedForColorsRef = useRef(false);
  const isPageBlock = source === "page";

  useEffect(() => {
    if (Array.isArray(themeColorOptionsProp) && themeColorOptionsProp.length > 0) {
      setThemeColorOptions(themeColorOptionsProp);
    }
  }, [themeColorOptionsProp]);

  useEffect(() => {
    setLoading(true);

    const setFormValues = (data, theme) => {
      const normalized = normalizeDonateNowConfig(data || {});
      const { normalizedMap: normalizedFieldConfig, fieldsList: normalizedFieldsList } =
        normalizeFieldConfigForForm(normalized.fieldConfig, normalized.fields);
      const reusableFields = Object.entries(normalizedFieldConfig)
        .filter(([, config]) => config.reusable)
        .map(([fieldKey]) => fieldKey);

      form.setFieldsValue({
        ...getManageSectionInitialValues(PREFIX, data || {}),
        mainTitle: toTrimmedString(data?.mainTitle),
        subTitle: toTrimmedString(data?.subTitle),
        titleColorKey: toTrimmedString(data?.titleColorKey),
        donateNowTitleEnabled: data?.donateNowTitleEnabled !== false,
        donateNowSubTitleEnabled: data?.donateNowSubTitleEnabled !== false,
        donateNowSubTitleColorKey: toTrimmedString(data?.donateNowSubTitleColorKey),
        donateNowCardBgColorKey: toTrimmedString(data?.donateNowCardBgColorKey),
        donateNowCardBorderColorKey: toTrimmedString(data?.donateNowCardBorderColorKey),
        donateNowCardTitleColorKey: toTrimmedString(data?.donateNowCardTitleColorKey),
        donateNowCardAmountColorKey: toTrimmedString(data?.donateNowCardAmountColorKey),
        donateNowCardDescriptionColorKey: toTrimmedString(data?.donateNowCardDescriptionColorKey),
        donateNowCardHoverBgColorKey: toTrimmedString(data?.donateNowCardHoverBgColorKey),
        donateNowCardHoverBorderColorKey: toTrimmedString(data?.donateNowCardHoverBorderColorKey),
        donateNowCardHoverTextColorKey: toTrimmedString(data?.donateNowCardHoverTextColorKey),
        donateNowCardHoverAmountColorKey: toTrimmedString(data?.donateNowCardHoverAmountColorKey),
        donateNowCardActiveBgColorKey: toTrimmedString(data?.donateNowCardActiveBgColorKey),
        donateNowCardActiveBorderColorKey: toTrimmedString(data?.donateNowCardActiveBorderColorKey),
        donateNowCardActiveTextColorKey: toTrimmedString(data?.donateNowCardActiveTextColorKey),
        donateNowCardActiveAmountColorKey: toTrimmedString(data?.donateNowCardActiveAmountColorKey),
        donateNowBtnBgColorKey: toTrimmedString(data?.donateNowBtnBgColorKey),
        donateNowBtnTextColorKey: toTrimmedString(data?.donateNowBtnTextColorKey),
        donateNowQrBtnBorderColorKey: toTrimmedString(data?.donateNowQrBtnBorderColorKey),
        donateNowQrBtnTextColorKey: toTrimmedString(data?.donateNowQrBtnTextColorKey),
        donateNowPkgActiveColorKey: toTrimmedString(data?.donateNowPkgActiveColorKey),
        donateNowFormHeadingColorKey: toTrimmedString(data?.donateNowFormHeadingColorKey),
        donateNowQrImageDesktop: toTrimmedString(
          data?.donateNowQrImageDesktop || data?.donateNowQrImageUrl,
        ),
        donateNowQrImageMobile: toTrimmedString(data?.donateNowQrImageMobile),
        donateNowCopy: normalized.copy,
        donateNowFieldConfig: normalizedFieldConfig,
        donateNowFields: normalizedFieldsList,
        donateNowLookupSettings: {
          ...normalized.lookupSettings,
          reusableFields:
            normalized.lookupSettings.reusableFields?.length > 0
              ? normalized.lookupSettings.reusableFields
              : reusableFields,
        },
        donateNowPaymentSettings: normalized.paymentSettings,
        donateNowHistoryLink: normalized.historyLink,
        donateNowDonationTypeSelector: normalized.donationTypeSelector,
        donateNowPurposes: normalized.purposes.map(withTrustedPrice),
        donateNowDefaultPurposeId: normalized.defaultPurposeId,
      });

      if (theme) {
        const palette = theme?.themePalette || {};
        const customColors = Array.isArray(theme?.colors) ? theme.colors : [];
        const names = [
          ...new Set([
            ...Object.keys(palette),
            ...customColors.map((color) => color?.name).filter(Boolean),
          ]),
        ].sort();
        setThemeColorOptions(names.map((name) => ({ label: name, value: name })));
      }
    };

    if (isPageBlock) {
      const data = initialDataProp ?? {};
      setFormValues(data);
      if (!themeFetchedForColorsRef.current) {
        themeFetchedForColorsRef.current = true;
        fetch("/api/theme", { cache: "no-store" })
          .then((res) => (res.ok ? res.json() : {}))
          .then((theme) => setFormValues(data, theme))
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
      .then(([data, theme]) => setFormValues(data, theme))
      .catch(() => message.error("Failed to load DonateNow"))
      .finally(() => setLoading(false));
  }, [form, isPageBlock, initialDataProp]);

  const handleUpdate = () => {
    return form
      .validateFields()
      .then(() => {
        const values = form.getFieldsValue(true);
        const rawFieldsList = values?.donateNowFields;
        const rawFieldConfig = values?.donateNowFieldConfig || {};
        const fieldConfig = {};
        const orderedFields = [];

        if (Array.isArray(rawFieldsList) && rawFieldsList.length > 0) {
          rawFieldsList.forEach((item, index) => {
            const key = item?.key;
            if (!key) return;
            const baseDef = DONATE_NOW_BASE_FIELDS.find((b) => b.key === key) || {};
            const normalizedItem = {
              ...baseDef,
              ...item,
              key,
              label: toTrimmedString(item.label || baseDef.label),
              placeholder: toTrimmedString(item.placeholder) || baseDef.placeholder || "",
              required: Boolean(item.required),
              active: item.active !== false,
              disabled: Boolean(item.disabled),
              width: item.width === "full" ? "full" : "half",
              reusable: Boolean(item.reusable),
              sensitive: Boolean(item.sensitive || baseDef.sensitive),
              validation: toTrimmedString(item.validation || baseDef.validation || "none"),
              defaultValue: toTrimmedString(item.defaultValue || ""),
              options: Array.isArray(item.options) ? item.options : baseDef.options || [],
              inputType: toTrimmedString(item.inputType || baseDef.inputType || ""),
              displayOrder: index + 1,
            };
            fieldConfig[key] = normalizedItem;
            orderedFields.push(normalizedItem);
          });
        }

        DONATE_NOW_BASE_FIELDS.forEach((baseDef) => {
          if (!fieldConfig[baseDef.key]) {
            const item = rawFieldConfig[baseDef.key] || {};
            const normalizedItem = {
              ...baseDef,
              label: toTrimmedString(item.label || baseDef.label),
              placeholder: toTrimmedString(
                item.placeholder !== undefined ? item.placeholder : baseDef.placeholder,
              ),
              required: Boolean(item.required),
              active: item.active !== false,
              disabled: Boolean(item.disabled),
              width: item.width === "full" ? "full" : "half",
              reusable: Boolean(item.reusable),
              sensitive: Boolean(item.sensitive || baseDef.sensitive),
              validation: toTrimmedString(item.validation || baseDef.validation || "none"),
              defaultValue: toTrimmedString(item.defaultValue || ""),
              options: Array.isArray(item.options) ? item.options : baseDef.options || [],
              inputType: toTrimmedString(item.inputType || baseDef.inputType || ""),
              displayOrder: orderedFields.length + 1,
            };
            fieldConfig[baseDef.key] = normalizedItem;
            orderedFields.push(normalizedItem);
          }
        });

        const purposes = ensureUniquePurposeIds(
          Array.isArray(values.donateNowPurposes)
            ? values.donateNowPurposes.map((purpose, index) =>
                normalizePurposeForSave(withTrustedPrice(purpose), index),
              )
            : [],
        );

        const lookupSettings = values?.donateNowLookupSettings || {};
        const defaultReusable = Object.entries(fieldConfig)
          .filter(([, config]) => config.reusable)
          .map(([fieldKey]) => fieldKey);

        const payload = {
          ...getManageSectionPayload(PREFIX, values),
          mainTitle: toTrimmedString(values.mainTitle),
          subTitle: toTrimmedString(values.subTitle),
          titleColorKey: toTrimmedString(values.titleColorKey),
          donateNowTitleEnabled: values.donateNowTitleEnabled !== false,
          donateNowSubTitleEnabled: values.donateNowSubTitleEnabled !== false,
          donateNowSubTitleColorKey: toTrimmedString(values.donateNowSubTitleColorKey),
          donateNowCardBgColorKey: toTrimmedString(values.donateNowCardBgColorKey),
          donateNowCardBorderColorKey: toTrimmedString(values.donateNowCardBorderColorKey),
          donateNowCardTitleColorKey: toTrimmedString(values.donateNowCardTitleColorKey),
          donateNowCardAmountColorKey: toTrimmedString(values.donateNowCardAmountColorKey),
          donateNowCardDescriptionColorKey: toTrimmedString(values.donateNowCardDescriptionColorKey),
          donateNowCardHoverBgColorKey: toTrimmedString(values.donateNowCardHoverBgColorKey),
          donateNowCardHoverBorderColorKey: toTrimmedString(values.donateNowCardHoverBorderColorKey),
          donateNowCardHoverTextColorKey: toTrimmedString(values.donateNowCardHoverTextColorKey),
          donateNowCardHoverAmountColorKey: toTrimmedString(values.donateNowCardHoverAmountColorKey),
          donateNowCardActiveBgColorKey: toTrimmedString(values.donateNowCardActiveBgColorKey),
          donateNowCardActiveBorderColorKey: toTrimmedString(values.donateNowCardActiveBorderColorKey),
          donateNowCardActiveTextColorKey: toTrimmedString(values.donateNowCardActiveTextColorKey),
          donateNowCardActiveAmountColorKey: toTrimmedString(values.donateNowCardActiveAmountColorKey),
          donateNowBtnBgColorKey: toTrimmedString(values.donateNowBtnBgColorKey),
          donateNowBtnTextColorKey: toTrimmedString(values.donateNowBtnTextColorKey),
          donateNowQrBtnBorderColorKey: toTrimmedString(values.donateNowQrBtnBorderColorKey),
          donateNowQrBtnTextColorKey: toTrimmedString(values.donateNowQrBtnTextColorKey),
          donateNowPkgActiveColorKey: toTrimmedString(values.donateNowPkgActiveColorKey),
          donateNowFormHeadingColorKey: toTrimmedString(values.donateNowFormHeadingColorKey),
          donateNowQrImageDesktop: toTrimmedString(values.donateNowQrImageDesktop),
          donateNowQrImageMobile: toTrimmedString(values.donateNowQrImageMobile),
          donateNowQrImageUrl: toTrimmedString(values.donateNowQrImageDesktop),
          donateNowCopy: {
            formTitle: toTrimmedString(values?.donateNowCopy?.formTitle),
            formSubtitle: toTrimmedString(values?.donateNowCopy?.formSubtitle),
            sectionDescription: "",
            sectionBadge: "",
            donateButtonText: toTrimmedString(values?.donateNowCopy?.donateButtonText),
            donateButtonProcessingText: toTrimmedString(
              values?.donateNowCopy?.donateButtonProcessingText,
            ),
            qrButtonText: toTrimmedString(values?.donateNowCopy?.qrButtonText),
            purposePanelTitle: "",
            successMessage: toTrimmedString(values?.donateNowCopy?.successMessage),
            errorMessage: toTrimmedString(values?.donateNowCopy?.errorMessage),
            donorFoundMessage: toTrimmedString(values?.donateNowCopy?.donorFoundMessage),
            donorNotFoundMessage: toTrimmedString(values?.donateNowCopy?.donorNotFoundMessage),
            termsText: "",
            termsRequired: false,
            termsLabel: "",
            footerBannerText: toTrimmedString(values?.donateNowCopy?.footerBannerText),
            footerBannerImage: toTrimmedString(values?.donateNowCopy?.footerBannerImage),
            footerBannerBgColor: toTrimmedString(values?.donateNowCopy?.footerBannerBgColor),
          },
          donateNowFieldConfig: fieldConfig,
          donateNowFields: orderedFields,
          donateNowLookupSettings: {
            enabled: values?.donateNowLookupSettings?.enabled !== false,
            minimumCharacters: Number(values?.donateNowLookupSettings?.minimumCharacters) || 5,
            lookupByEmail: values?.donateNowLookupSettings?.lookupByEmail !== false,
            lookupByMobile: values?.donateNowLookupSettings?.lookupByMobile !== false,
            autoFillEnabled: values?.donateNowLookupSettings?.autoFillEnabled !== false,
            reusableFields:
              Array.isArray(lookupSettings.reusableFields) &&
              lookupSettings.reusableFields.length > 0
                ? lookupSettings.reusableFields
                : defaultReusable,
            showMaskedPreview: values?.donateNowLookupSettings?.showMaskedPreview !== false,
          },
          donateNowPaymentSettings: {
            currency: toTrimmedString(values?.donateNowPaymentSettings?.currency || "INR"),
            enableQrButton: values?.donateNowPaymentSettings?.enableQrButton !== false,
            requirePaymentGateway:
              values?.donateNowPaymentSettings?.requirePaymentGateway !== false,
          },
          donateNowHistoryLink: {
            enabled: values?.donateNowHistoryLink?.enabled !== false,
            label: toTrimmedString(values?.donateNowHistoryLink?.label),
            href: toTrimmedString(values?.donateNowHistoryLink?.href),
          },
          donateNowDonationTypeSelector: normalizeDonationTypeSelector({
            enabled: values?.donateNowDonationTypeSelector?.enabled !== false,
            options: values?.donateNowDonationTypeSelector?.options,
            defaultValue: values?.donateNowDonationTypeSelector?.defaultValue,
          }),
          donateNowPurposes: purposes,
          donateNowDefaultPurposeId: toTrimmedString(values?.donateNowDefaultPurposeId),
          donateNowPurposeOptions: purposes.map((purpose) => purpose.name).join(", "),
          donateNowPackages: purposes.map((purpose) => ({
            amount:
              purpose.defaultAmount > 0
                ? String(purpose.defaultAmount)
                : toTrimmedString(purpose.cardAmountText),
            description: toTrimmedString(purpose.cardDescription),
          })),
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
            return res.json();
          })
          .then(() => {
            message.success("DonateNow saved");
            onSuccess?.();
          })
          .catch((err) => message.error(err?.error || "Failed to save"))
          .finally(() => setSaving(false));
      })
      .catch(() => {});
  };

  useImperativeHandle(ref, () => ({ update: handleUpdate }), [handleUpdate]);

  if (loading) {
    return (
      <div style={{ padding: 48, textAlign: "center" }}>
        <Spin />
      </div>
    );
  }

  const fieldOptions = DONATE_NOW_BASE_FIELDS.map((field) => ({
    label: field.label,
    value: field.key,
  }));

  return (
    <Form form={form} layout="vertical" preserve={true}>
      <Collapse
        defaultActiveKey={[]}
        destroyInactivePanel={false}
        items={[
          {
            key: "manage",
            label: "Manage Section",
            children: (
              <ManageSectionFields
                prefix={PREFIX}
                form={form}
                themeColorOptions={themeColorOptions}
              />
            ),
          },
          {
            key: "title",
            label: "Title & Colors",
            children: (
              <TitleAndColorsSection
                form={form}
                themeColorOptions={themeColorOptions}
                {...getTitleAndColorsConfig("DonateNow")}
              />
            ),
          },
          {
            key: "copy",
            label: "Content, Messages & Media",
            children: (
              <Row gutter={[16, 12]}>
                <Col xs={24} md={12}>
                  <Form.Item name={["donateNowCopy", "formTitle"]} label="Form Title">
                    <Input placeholder="Details" />
                  </Form.Item>
                </Col>
                <Col span={24}>
                  <Form.Item name={["donateNowCopy", "formSubtitle"]} label="Form Subtitle">
                    <Input.TextArea
                      rows={2}
                      placeholder="If you have already donated before..."
                    />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item name={["donateNowCopy", "donateButtonText"]} label="Donate Button Text">
                    <Input placeholder="Donate Now" />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item
                    name={["donateNowCopy", "donateButtonProcessingText"]}
                    label="Processing Button Text"
                  >
                    <Input placeholder="Processing..." />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item name={["donateNowCopy", "qrButtonText"]} label="QR Button Text">
                    <Input placeholder="Donate Now with QR" />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item name={["donateNowCopy", "successMessage"]} label="Success Message">
                    <Input placeholder="Redirecting to payment gateway..." />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item name={["donateNowCopy", "errorMessage"]} label="Error Message">
                    <Input placeholder="Failed to initiate payment" />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item name={["donateNowCopy", "donorFoundMessage"]} label="Returning Donor Message">
                    <Input placeholder="Previous details found and filled." />
                  </Form.Item>
                </Col>
                <Col span={24}>
                  <Form.Item name={["donateNowCopy", "footerBannerText"]} label="Footer Banner Text">
                    <Input.TextArea
                      rows={2}
                      placeholder="Your Donation to MESCO Exempt Under Section..."
                    />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item name={["donateNowCopy", "footerBannerImage"]} label="Footer Banner Image">
                    <MediaPickerInput placeholder="/uploads/donate-footer-banner.webp" uiVariant="stacked" />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item name={["donateNowCopy", "footerBannerBgColor"]} label="Footer Banner Fallback Background">
                    <Input placeholder="#111111" />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item name="donateNowQrImageDesktop" label="Desktop QR Image">
                    <MediaPickerInput placeholder="/uploads/upi-qr-code.webp" uiVariant="stacked" />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item name="donateNowQrImageMobile" label="Mobile QR Image">
                    <MediaPickerInput placeholder="/uploads/upi-qr-mobile.webp" uiVariant="stacked" />
                  </Form.Item>
                </Col>
              </Row>
            ),
          },
          {
            key: "fields",
            label: "Form Field Labels, Placeholders & Validation",
            children: (
              <Form.List name="donateNowFields">
                {(fields, { add, remove, move }) => (
                  <SortableFormList
                    fields={fields}
                    add={add}
                    remove={remove}
                    move={move}
                    itemLabel="Field"
                    hideRemove={true}
                    hideAdd={true}
                    defaultExpanded={false}
                    reorderMovedIndex={fieldReorderMovedIndex}
                    reorderDirection={fieldReorderDirection}
                    onMoveWithTransition={(from, to) => {
                      setFieldReorderDirection(to < from ? "up" : "down");
                      setFieldReorderMovedIndex(to);
                      setTimeout(() => setFieldReorderMovedIndex(-1), 400);
                    }}
                    resolveItemTitle={(name) => {
                      const item = form.getFieldValue(["donateNowFields", name]) || {};
                      const label = item.label || item.key || `Field ${name + 1}`;
                      const key = item.key ? ` (${item.key})` : "";
                      return `${label}${key}`;
                    }}
                    renderItemContent={(name, restField) => {
                      const item = form.getFieldValue(["donateNowFields", name]) || {};
                      const baseDef = DONATE_NOW_BASE_FIELDS.find((b) => b.key === item.key);
                      return (
                        <Row gutter={[12, 12]}>
                          <Form.Item {...restField} name={[name, "key"]} hidden>
                            <Input />
                          </Form.Item>
                          <Col xs={24} md={12}>
                            <Form.Item
                              {...restField}
                              name={[name, "label"]}
                              label="Label"
                            >
                              <Input placeholder={item.label || baseDef?.label || "Label"} />
                            </Form.Item>
                          </Col>
                          <Col xs={24} md={12}>
                            <Form.Item
                              {...restField}
                              name={[name, "placeholder"]}
                              label="Placeholder"
                            >
                              <Input placeholder={item.placeholder || baseDef?.placeholder || "Enter placeholder"} />
                            </Form.Item>
                          </Col>
                          <Col xs={24} md={8}>
                            <Form.Item
                              {...restField}
                              name={[name, "validation"]}
                              label="Validation"
                            >
                              <Select options={VALIDATION_OPTIONS} />
                            </Form.Item>
                          </Col>
                          <Col xs={24} md={8}>
                            <Form.Item
                              {...restField}
                              name={[name, "width"]}
                              label="Width"
                            >
                              <Select
                                options={[
                                  { label: "Half", value: "half" },
                                  { label: "Full", value: "full" },
                                ]}
                              />
                            </Form.Item>
                          </Col>
                          <Col xs={24} md={8}>
                            <Form.Item
                              {...restField}
                              name={[name, "defaultValue"]}
                              label="Default Value"
                            >
                              <Input placeholder="Optional default value" />
                            </Form.Item>
                          </Col>
                          <Col span={24}>
                            <SwitchSettingsCard
                              items={[
                                {
                                  name: [name, "active"],
                                  label: "Visible",
                                  tooltip:
                                    item.key === "pan"
                                      ? `Show this donor field. PAN is required, and always shown, for donations of ₹${PAN_REQUIRED_MIN_AMOUNT.toLocaleString("en-IN")} or more.`
                                      : "Show this donor field.",
                                },
                                // PAN is required by donation amount, not by this switch.
                                ...(item.key === "pan"
                                  ? []
                                  : [
                                      {
                                        name: [name, "required"],
                                        label: "Required",
                                        tooltip: "Require this donor field.",
                                      },
                                    ]),
                                {
                                  name: [name, "disabled"],
                                  label: "Disabled",
                                  tooltip: "Display this field as disabled.",
                                },
                                {
                                  name: [name, "reusable"],
                                  label: "Reusable",
                                  tooltip: "Use this field for returning donor autofill.",
                                },
                              ]}
                            />
                          </Col>
                        </Row>
                      );
                    }}
                  />
                )}
              </Form.List>
            ),
          },
          {
            key: "lookup",
            label: "Returning Donor Lookup",
            children: (
              <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
                <SwitchSettingsCard items={[
                  { name: ["donateNowLookupSettings", "enabled"], label: "Enable Lookup", tooltip: "Enable returning donor lookup." },
                  { name: ["donateNowLookupSettings", "lookupByEmail"], label: "Lookup by Email", tooltip: "Allow lookup using email." },
                  { name: ["donateNowLookupSettings", "lookupByMobile"], label: "Lookup by Mobile", tooltip: "Allow lookup using mobile." },
                  { name: ["donateNowLookupSettings", "autoFillEnabled"], label: "Enable Auto-fill", tooltip: "Fill reusable donor fields automatically." },
                  { name: ["donateNowLookupSettings", "showMaskedPreview"], label: "Show Masked Preview", tooltip: "Show a masked donor match preview." },
                ]} />
                <Row gutter={[16, 12]}>
                <Col xs={24} md={8}>
                  <Form.Item
                    name={["donateNowLookupSettings", "minimumCharacters"]}
                    label="Minimum Characters"
                  >
                    <InputNumber min={3} max={15} style={{ width: "100%" }} />
                  </Form.Item>
                </Col>
                <Col span={24}>
                  <Form.Item
                    name={["donateNowLookupSettings", "reusableFields"]}
                    label="Auto-fill Reusable Fields"
                  >
                    <Select
                      mode="multiple"
                      options={fieldOptions.filter((item) => item.value !== "lookup")}
                      placeholder="Select fields to auto-fill for returning donors"
                    />
                  </Form.Item>
                </Col>
                </Row>
                <SwitchSettingsCard items={[
                  {
                    name: ["donateNowHistoryLink", "enabled"],
                    label: "Show Donation History Link",
                    tooltip: "Show a link under Donor Type to the page where donors verify by email and see past donations.",
                  },
                ]} />
                <Row gutter={[16, 12]}>
                  <Col xs={24} md={14}>
                    <Form.Item
                      name={["donateNowHistoryLink", "label"]}
                      label="History Link Text"
                    >
                      <Input placeholder="Donated before? View your donation history" />
                    </Form.Item>
                  </Col>
                  <Col xs={24} md={10}>
                    <Form.Item
                      name={["donateNowHistoryLink", "href"]}
                      label="History Page Path"
                      tooltip="Must be a path on this site, starting with /."
                    >
                      <Input placeholder="/my-donations" />
                    </Form.Item>
                  </Col>
                </Row>
              </div>
            ),
          },
          {
            key: "payment",
            label: "Payment Settings",
            children: (
              <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
                <SwitchSettingsCard items={[
                  { name: ["donateNowPaymentSettings", "enableQrButton"], label: "Enable QR Button", tooltip: "Display the QR payment action." },
                  { name: ["donateNowPaymentSettings", "requirePaymentGateway"], label: "Require Gateway", tooltip: "Require payment gateway processing." },
                ]} />
                <Row gutter={[16, 12]}>
                <Col xs={24} md={8}>
                  <Form.Item name={["donateNowPaymentSettings", "currency"]} label="Currency">
                    <Input placeholder="INR" />
                  </Form.Item>
                </Col>
                </Row>
              </div>
            ),
          },
          {
            key: "donationType",
            label: "Donation Type Buttons",
            children: (
              <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                <Alert
                  type="info"
                  showIcon
                  message="Donors pick Zakat or Non-Zakat above the scheme cards"
                  description="Zakat (and Interest Money) shows only the schemes with Zakat Scheme on (under Donation Purposes). Non-Zakat and Other show every scheme. Donors can add schemes under more than one type and pay for them together; their donation lists each type separately. Other Amount (any amount) can be added under every type. The Donation Category field in the form is hidden while these buttons are on."
                />
                <SwitchSettingsCard items={[
                  { name: ["donateNowDonationTypeSelector", "enabled"], label: "Show donation type buttons", tooltip: "When off, donors choose one type in the Donation Category field instead, all schemes are shown, and choosing a scheme with Zakat Scheme off makes the whole donation Non-Zakat." },
                ]} />
                <Form.Item noStyle shouldUpdate>
                  {({ getFieldValue }) => {
                    const selector = getFieldValue("donateNowDonationTypeSelector") || {};
                    if (selector.enabled === false) {
                      return (
                        <Alert
                          type="warning"
                          showIcon
                          message="Donation type buttons are off"
                          description="Every scheme is shown together and the whole donation has one type. If a donor picks a scheme with Zakat Scheme off, the whole donation becomes Non-Zakat, including any other schemes in it."
                        />
                      );
                    }
                    const offered = Array.isArray(selector.options) ? selector.options : [];
                    const active = (getFieldValue("donateNowPurposes") || []).filter(
                      (purpose) => purpose && purpose.active !== false,
                    );
                    const hidden = active.filter(
                      (purpose) => !offered.some((type) => isSchemeShownForType(purpose, type)),
                    );
                    const zakatIsEmpty =
                      offered.includes("Zakat") &&
                      !active.some(
                        (purpose) =>
                          purpose.id !== DONATE_NOW_OTHER_PURPOSE_ID &&
                          isSchemeShownForType(purpose, "Zakat"),
                      );
                    if (zakatIsEmpty) {
                      return (
                        <Alert
                          type="warning"
                          showIcon
                          message="The Zakat button has no schemes"
                          description={'No active scheme has "Zakat Scheme" on, so donors who pick Zakat will only find Other Amount. Turn the switch on for the schemes that can take Zakat, or remove the Zakat button.'}
                        />
                      );
                    }
                    if (offered.length === 0 || hidden.length === 0) return null;
                    return (
                      <Alert
                        type="warning"
                        showIcon
                        message="Some schemes will never be shown"
                        description={`None of the buttons picked below shows ${hidden.map((purpose) => purpose.name || "a scheme").join(", ")}, because ${hidden.length === 1 ? "its" : "their"} Zakat Scheme switch is off. Add the Non-Zakat button, which shows every scheme.`}
                      />
                    );
                  }}
                </Form.Item>
                <Row gutter={[16, 12]}>
                  <Col xs={24} md={12}>
                    <Form.Item
                      name={["donateNowDonationTypeSelector", "options"]}
                      label="Buttons to show"
                      rules={[{ required: true, type: "array", min: 1, message: "Pick at least one type" }]}
                    >
                      <Select mode="multiple" options={DONATION_CATEGORY_OPTIONS} />
                    </Form.Item>
                  </Col>
                  <Col xs={24} md={12}>
                    <Form.Item noStyle shouldUpdate={(prev, next) =>
                      prev.donateNowDonationTypeSelector?.options !== next.donateNowDonationTypeSelector?.options
                    }>
                      {({ getFieldValue }) => {
                        const picked = getFieldValue(["donateNowDonationTypeSelector", "options"]) || [];
                        return (
                          <Form.Item
                            name={["donateNowDonationTypeSelector", "defaultValue"]}
                            label="Selected when the page opens"
                            extra="If this type isn't one of the buttons, the first button is selected."
                          >
                            <Select
                              options={DONATION_CATEGORY_OPTIONS.filter((option) => picked.includes(option.value))}
                            />
                          </Form.Item>
                        );
                      }}
                    </Form.Item>
                  </Col>
                </Row>
              </div>
            ),
          },
          {
            key: "purposes",
            label: "Donation Purposes",
            children: (
              <>
                <Alert
                  type="info"
                  showIcon
                  style={{ marginBottom: 16 }}
                  message="Scheme prices are fixed in the system"
                  description="The price shown for each scheme is the amount donors are charged, so it can't be changed here, and new schemes can't be added yet. You can still edit the name, icon, description, order and whether a scheme is shown. Editable prices come with the new Donate Now design."
                />
                <Form.Item
                  shouldUpdate={(prev, next) =>
                    prev.donateNowPurposes !== next.donateNowPurposes ||
                    prev.donateNowDefaultPurposeId !== next.donateNowDefaultPurposeId
                  }
                  noStyle
                >
                  {() => {
                    const values = form.getFieldValue("donateNowPurposes") || [];
                    return (
                      <Form.Item name="donateNowDefaultPurposeId" label="Default Selected Purpose">
                        <Select
                          allowClear
                          placeholder="Select default purpose"
                          options={getPurposeSelectOptions(values)}
                        />
                      </Form.Item>
                    );
                  }}
                </Form.Item>

                <Form.List name="donateNowPurposes">
                  {(fields, { add, remove, move }) => (
                    <SortableFormList
                      fields={fields}
                      add={add}
                      remove={remove}
                      move={move}
                      itemLabel="Purpose"
                      addButtonText="Add Purpose"
                      hideAdd
                      defaultAddPayload={{
                        name: "",
                        cardIcon: "",
                        amount: 0,
                        cardDescription: "",
                        showStudentsCount: false,
                        defaultStudentsCount: 1,
                        displayOrder: fields.length + 1,
                        active: true,
                      }}
                      reorderMovedIndex={reorderMovedIndex}
                      reorderDirection={reorderDirection}
                      onMoveWithTransition={(from, to) => {
                        setReorderDirection(to < from ? "up" : "down");
                        setReorderMovedIndex(to);
                        setTimeout(() => setReorderMovedIndex(-1), 400);
                      }}
                      renderItemContent={(name, restField) => (
                        <Row gutter={[12, 12]}>
                          <Col xs={24} md={12}>
                            <Form.Item
                              {...restField}
                              name={[name, "name"]}
                              label="Purpose Name"
                              rules={[{ required: true, message: "Name is required" }]}
                            >
                              <Input placeholder="Educational Aid (School/College)" />
                            </Form.Item>
                          </Col>
                          <Col xs={24} md={12}>
                            <Form.Item {...restField} name={[name, "cardIcon"]} label="Card Icon/Image">
                              <MediaPickerInput placeholder="/uploads/donate-purpose-icon.webp" />
                            </Form.Item>
                          </Col>
                          <Col xs={24} md={12}>
                            <Form.Item noStyle shouldUpdate>
                              {({ getFieldValue }) => {
                                const notChargeable = getFieldValue(["donateNowPurposes", name, "notChargeable"]) === true;
                                return (
                                  <Form.Item
                                    {...restField}
                                    name={[name, "amount"]}
                                    label="Amount (fixed)"
                                    extra={
                                      notChargeable
                                        ? "This scheme isn't set up for payment, so it's hidden on the website."
                                        : "Fixed in the system. This is the amount donors are charged."
                                    }
                                    validateStatus={notChargeable ? "warning" : undefined}
                                  >
                                    <InputNumber min={0} style={{ width: "100%" }} disabled />
                                  </Form.Item>
                                );
                              }}
                            </Form.Item>
                          </Col>
                          <Col span={24}>
                            <Form.Item {...restField} name={[name, "cardDescription"]} label="Card Description">
                              <Input.TextArea rows={2} placeholder="Sponsor description shown on card" />
                            </Form.Item>
                          </Col>
                          <Col span={24}>
                            <SwitchSettingsCard items={[
                              { name: [name, "showStudentsCount"], label: "Enable Select Student", tooltip: "Let donors change the quantity (number of students or units) for this scheme. When off, the quantity is always 1." },
                              { name: [name, "isZakatScheme"], label: "Zakat Scheme", tooltip: "On: the scheme is shown under Zakat and Non-Zakat. Off: it is shown under Non-Zakat (and Other) only, and paying for it as Zakat or Interest Money is refused." },
                              { name: [name, "active"], label: "Active", tooltip: "Make this donation purpose available." },
                            ]} />
                          </Col>
                          <Form.Item noStyle shouldUpdate>
                            {({ getFieldValue }) =>
                              getFieldValue(["donateNowPurposes", name, "showStudentsCount"]) ? (
                                <Col xs={12} md={8}>
                                  <Form.Item
                                    {...restField}
                                    name={[name, "defaultStudentsCount"]}
                                    label="Default Student Count"
                                    extra={`Starting quantity when a donor selects this scheme (1 to ${MAX_SCHEME_QUANTITY}).`}
                                  >
                                    <InputNumber min={1} max={MAX_SCHEME_QUANTITY} precision={0} style={{ width: "100%" }} />
                                  </Form.Item>
                                </Col>
                              ) : null
                            }
                          </Form.Item>
                          <Col xs={24} md={8}>
                            <Form.Item {...restField} name={[name, "displayOrder"]} label="Display Order">
                              <InputNumber min={1} style={{ width: "100%" }} />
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
        ].map((item) => ({ ...item, forceRender: true }))}
      />
      {saving ? (
        <div style={{ marginTop: 12, color: "#888", fontSize: 12 }}>Saving...</div>
      ) : null}
    </Form>
  );
}

export default forwardRef(DonateNowEditForm);


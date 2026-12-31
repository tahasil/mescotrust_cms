"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import {
  Row,
  Col,
  Form,
  Input,
  Upload,
  Checkbox,
  Button,
  notification,
  ConfigProvider,
} from "antd";
import { InboxOutlined, CheckCircleFilled } from "@ant-design/icons";
import styled, { createGlobalStyle } from "styled-components";
import {
  FullWidthBackground,
  getColor,
  getSmallButtonFill,
  MainTitle,
  PageContainer,
  SubTitle,
} from "@/styles/Theme";
import { renderHighlightedTitle } from "@/components/site/HighlightedTitle";
import { getTitleAlign, getTitleAlignStyles, getSubtitleAlignStyles, getHeaderAlignStyles } from "@/components/site/titleUtils";
import {
  isValidEmail,
  isValidLocation,
  isValidPersonName,
  isValidPhoneNumber,
  normalizeText,
  PHONE_ERROR,
  wordsRule,
} from "@/lib/formValidation";
import FormSelect from "@/components/common/FormSelect";
import { resolveFormRoles } from "@/lib/careers/openings";
import { antdCheckOnLeave } from "@/components/common/useCheckOnLeave";

const CareersSelectDropdownStyles = createGlobalStyle`
  .careers-upload-dropdown.ant-select-dropdown {
    padding: 6px !important;
    border-radius: 8px !important;
  }

  .careers-upload-dropdown.ant-select-dropdown .ant-select-item-option {
    border-radius: 6px !important;
    padding: 8px 12px !important;
    font-size: 14px !important;
    color: rgba(0, 0, 0, 0.85) !important;
  }

  .careers-upload-dropdown.ant-select-dropdown .ant-select-item-option-active:not(.ant-select-item-option-disabled) {
    background-color: #f5f5f5 !important;
    color: rgba(0, 0, 0, 0.88) !important;
  }

  .careers-upload-dropdown.ant-select-dropdown .ant-select-item-option-selected:not(.ant-select-item-option-disabled) {
    background-color: #f0f2f5 !important;
    color: rgba(0, 0, 0, 0.88) !important;
    font-weight: 600 !important;
  }
`;

const { TextArea } = Input;
const { Dragger } = Upload;

/* ── Styled Components ── */
const FormCard = styled.div`
  background: ${(p) => p.$bg || "#ffffff"};
  border: 1px solid rgba(0, 0, 0, 0.08);
  border-radius: 12px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.06);
  padding: 36px;

  .ant-form-item {
    margin-bottom: 20px;
  }

  .ant-form-item-label > label {
    font-weight: 600;
    font-size: 14px;
    color: ${(p) => p.$labelColor || "rgba(0, 0, 0, 0.85)"};
  }

  /* Single border input styling matching Event Registration Form */
  .ant-input:not(textarea),
  .ant-input-affix-wrapper,
  .ant-select-selector {
    height: 48px !important;
    min-height: 48px !important;
    padding: 10px 14px !important;
    border: 1px solid rgba(0, 0, 0, 0.12) !important;
    border-radius: 8px !important;
    font-size: 15px !important;
    box-shadow: none !important;
    outline: none !important;
    transition: border-color 0.15s ease, box-shadow 0.15s ease;
  }

  .ant-select-selection-item,
  .ant-select-selection-placeholder {
    line-height: 46px !important;
    font-size: 15px !important;
  }

  .ant-input-textarea textarea,
  textarea.ant-input {
    border: 1px solid rgba(0, 0, 0, 0.12) !important;
    border-radius: 8px !important;
    padding: 12px 14px !important;
    font-size: 15px !important;
    min-height: 120px !important;
    box-shadow: none !important;
    outline: none !important;
    transition: border-color 0.15s ease, box-shadow 0.15s ease;
  }

  .ant-input:hover,
  .ant-input-affix-wrapper:hover,
  .ant-select:not(.ant-select-disabled):hover .ant-select-selector,
  .ant-input-textarea textarea:hover,
  textarea.ant-input:hover {
    border-color: ${(p) => p.$buttonBg || getColor("primary") || "#e03c33"} !important;
  }

  .ant-input:focus,
  .ant-input-focused,
  .ant-input-affix-wrapper:focus,
  .ant-input-affix-wrapper-focused,
  .ant-select-focused .ant-select-selector,
  .ant-select-open .ant-select-selector,
  .ant-input-textarea textarea:focus,
  textarea.ant-input:focus {
    border-color: ${(p) => p.$buttonBg || getColor("primary") || "#e03c33"} !important;
    box-shadow: 0 0 0 3px rgba(224, 60, 51, 0.08) !important;
    outline: none !important;
  }

  .ant-btn-primary:not(.ant-upload-list-item-action):not(.ant-upload-list-item-card-actions-btn) {
    border-radius: 8px;
    font-weight: 600;
    height: 48px;
    padding: 0 36px;
    font-size: 15px;
    background: ${(p) => p.$buttonBg || "var(--secondary-color, #2A283E)"};
    border-color: ${(p) => p.$buttonBg || "var(--secondary-color, #2A283E)"};
    color: ${(p) => p.$buttonColor || "#ffffff"};

    &:hover,
    &:focus {
      background: ${(p) => p.$buttonBg || "var(--secondary-color, #2A283E)"} !important;
      border-color: ${(p) => p.$buttonBg || "var(--secondary-color, #2A283E)"} !important;
      opacity: 0.92;
    }
  }

  /* Reset Upload file list action buttons (delete / trash icon) */
  .ant-upload-list-item-action,
  .ant-upload-list-item-card-actions-btn,
  .ant-upload-list-item .ant-btn {
    height: auto !important;
    min-height: auto !important;
    width: auto !important;
    padding: 4px 6px !important;
    background: transparent !important;
    border: none !important;
    color: rgba(0, 0, 0, 0.45) !important;
    box-shadow: none !important;
    border-radius: 4px !important;

    &:hover,
    &:focus {
      background: rgba(224, 60, 51, 0.1) !important;
      color: #e03c33 !important;
      border-color: transparent !important;
    }

    .anticon {
      font-size: 14px;
      color: inherit;
    }
  }

  /* Checkbox styling matching CTA button */
  .ant-checkbox .ant-checkbox-inner {
    border-radius: 4px;
    transition: all 0.2s ease;
  }

  .ant-checkbox-checked .ant-checkbox-inner {
    background-color: ${(p) => p.$buttonBg || "var(--secondary-color, #2A283E)"} !important;
    border-color: ${(p) => p.$buttonBg || "var(--secondary-color, #2A283E)"} !important;
  }

  .ant-checkbox-wrapper:hover .ant-checkbox-inner,
  .ant-checkbox:hover .ant-checkbox-inner,
  .ant-checkbox-input:focus + .ant-checkbox-inner,
  .ant-checkbox-checked:not(.ant-checkbox-disabled):hover .ant-checkbox-inner {
    border-color: ${(p) => p.$buttonBg || "var(--secondary-color, #2A283E)"} !important;
  }

  .ant-checkbox-wrapper:hover .ant-checkbox-checked:not(.ant-checkbox-disabled) .ant-checkbox-inner {
    background-color: ${(p) => p.$buttonBg || "var(--secondary-color, #2A283E)"} !important;
    opacity: 0.92;
  }

  .ant-checkbox-indeterminate .ant-checkbox-inner:after {
    background-color: ${(p) => p.$buttonBg || "var(--secondary-color, #2A283E)"} !important;
  }

  @media (max-width: 991px) {
    padding: 28px;
  }
  @media (max-width: 640px) {
    padding: 22px 18px;
    border-radius: 10px;

    .ant-btn-primary:not(.ant-upload-list-item-action) {
      width: 100%;
      height: 48px;
      font-size: 16px;
    }

    .ant-input:not(textarea),
    .ant-select-selector,
    .ant-input-textarea textarea {
      font-size: 16px !important;
    }
  }
`;

const Intro = styled.p`
  margin: 0 0 24px;
  font-size: 15px;
  line-height: 1.65;
  color: ${(p) => p.$color || "rgba(0, 0, 0, 0.65)"};

  @media (max-width: 640px) {
    font-size: 14px;
    margin-bottom: 18px;
  }
`;

const SuccessView = styled.div`
  text-align: center;
  padding: 32px 16px;

  .succ-icon {
    font-size: 56px;
    color: #52c41a;
    margin-bottom: 16px;
  }

  .succ-title {
    font-size: 20px;
    font-weight: 700;
    color: rgba(0, 0, 0, 0.88);
    margin-bottom: 10px;
  }

  .succ-ref {
    display: inline-block;
    background: rgba(0, 0, 0, 0.04);
    padding: 4px 12px;
    border-radius: 6px;
    font-family: monospace;
    font-size: 13px;
    color: rgba(0, 0, 0, 0.75);
    margin-bottom: 18px;
  }

  .succ-desc {
    font-size: 14px;
    line-height: 1.6;
    color: rgba(0, 0, 0, 0.65);
    max-width: 460px;
    margin: 0 auto 24px;
  }
`;

const Honeypot = styled.input`
  position: absolute;
  left: -9999px;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
`;

const DUMMY_OR_GENERIC_ROLES = new Set([
  "general application",
  "general",
  "other",
  "others",
  "select",
  "select position",
  "select role",
  "none",
  "n/a",
  "--",
]);

const INACTIVE_ROLE_PATTERNS = [
  /\(closed\)/i,
  /\[closed\]/i,
  /\(inactive\)/i,
  /\[inactive\]/i,
  /\(expired\)/i,
  /\[expired\]/i,
];

const EXPERIENCE_OPTIONS = [
  { label: "Fresher / 0-1 Year", value: "Fresher / 0-1 Year" },
  { label: "1 - 3 Years", value: "1 - 3 Years" },
  { label: "3 - 5 Years", value: "3 - 5 Years" },
  { label: "5 - 8 Years", value: "5 - 8 Years" },
  { label: "8+ Years", value: "8+ Years" },
];

export default function CareersUpload(props = {}) {
  const PREFIX = "careersUpload";
  const [form] = Form.useForm();

  /* -- Section background & Spacing -- */
  const sectionBgType = (props?.[PREFIX + "SectionBgType"] ?? "default").toString();
  const sectionBgImage = (props?.[PREFIX + "SectionBgImage"] ?? "").toString().trim();
  const sectionBgColorKey = (props?.[PREFIX + "SectionBgColorKey"] ?? "").toString().trim();
  const sectionBgClassName = sectionBgType === "default" ? "defaultBackground" : undefined;
  const sectionBgStyleBase =
    sectionBgType === "image" && sectionBgImage
      ? {
          backgroundImage: `url(${sectionBgImage})`,
          backgroundSize: "cover",
          backgroundPosition: "center center",
          backgroundRepeat: "no-repeat",
        }
      : sectionBgType === "color" && sectionBgColorKey
        ? { backgroundColor: getColor(sectionBgColorKey), backgroundImage: "none" }
        : undefined;
  const sectionPaddingTop =
    props?.[PREFIX + "SectionPaddingTop"] != null ? Number(props[PREFIX + "SectionPaddingTop"]) : null;
  const sectionPaddingBottom =
    props?.[PREFIX + "SectionPaddingBottom"] != null ? Number(props[PREFIX + "SectionPaddingBottom"]) : null;
  const sectionMarginTop =
    props?.[PREFIX + "SectionMarginTop"] != null ? Number(props[PREFIX + "SectionMarginTop"]) : null;
  const sectionMarginBottom =
    props?.[PREFIX + "SectionMarginBottom"] != null ? Number(props[PREFIX + "SectionMarginBottom"]) : null;
  const sectionBgStyle =
    sectionBgStyleBase ||
    sectionPaddingTop != null ||
    sectionPaddingBottom != null ||
    sectionMarginTop != null ||
    sectionMarginBottom != null
      ? {
          ...(sectionBgStyleBase || {}),
          ...(sectionPaddingTop != null && sectionPaddingTop >= 0 ? { paddingTop: `${sectionPaddingTop}px` } : {}),
          ...(sectionPaddingBottom != null && sectionPaddingBottom >= 0 ? { paddingBottom: `${sectionPaddingBottom}px` } : {}),
          ...(sectionMarginTop != null && sectionMarginTop >= 0 ? { marginTop: `${sectionMarginTop}px` } : {}),
          ...(sectionMarginBottom != null && sectionMarginBottom >= 0 ? { marginBottom: `${sectionMarginBottom}px` } : {}),
        }
      : undefined;

  /* -- Page Container Styling -- */
  const pageContainerBgType = (props?.[PREFIX + "PageContainerBgType"] ?? "default").toString();
  const pageContainerBgImage = (props?.[PREFIX + "PageContainerBgImage"] ?? "").toString().trim();
  const pageContainerBgColorKey = (props?.[PREFIX + "PageContainerBgColorKey"] ?? "").toString().trim();
  const pageContainerBgStyleBase =
    pageContainerBgType === "image" && pageContainerBgImage
      ? {
          backgroundImage: `url(${pageContainerBgImage})`,
          backgroundSize: "cover",
          backgroundPosition: "center",
          backgroundRepeat: "no-repeat",
        }
      : pageContainerBgType === "color" && pageContainerBgColorKey
        ? { backgroundColor: getColor(pageContainerBgColorKey), backgroundImage: "none" }
        : undefined;
  const containerPaddingTop =
    props?.[PREFIX + "PageContainerPaddingTop"] != null ? Number(props[PREFIX + "PageContainerPaddingTop"]) : null;
  const containerPaddingRight =
    props?.[PREFIX + "PageContainerPaddingRight"] != null ? Number(props[PREFIX + "PageContainerPaddingRight"]) : null;
  const containerPaddingBottom =
    props?.[PREFIX + "PageContainerPaddingBottom"] != null ? Number(props[PREFIX + "PageContainerPaddingBottom"]) : null;
  const containerPaddingLeft =
    props?.[PREFIX + "PageContainerPaddingLeft"] != null ? Number(props[PREFIX + "PageContainerPaddingLeft"]) : null;
  const containerMarginTop =
    props?.[PREFIX + "PageContainerMarginTop"] != null ? Number(props[PREFIX + "PageContainerMarginTop"]) : null;
  const containerMarginBottom =
    props?.[PREFIX + "PageContainerMarginBottom"] != null ? Number(props[PREFIX + "PageContainerMarginBottom"]) : null;
  const pageContainerBgStyle =
    pageContainerBgStyleBase ||
    containerPaddingTop != null ||
    containerPaddingRight != null ||
    containerPaddingBottom != null ||
    containerPaddingLeft != null ||
    containerMarginTop != null ||
    containerMarginBottom != null
      ? {
          ...(pageContainerBgStyleBase || {}),
          ...(containerPaddingTop != null && containerPaddingTop >= 0 ? { paddingTop: `${containerPaddingTop}px` } : {}),
          ...(containerPaddingRight != null && containerPaddingRight >= 0 ? { paddingRight: `${containerPaddingRight}px` } : {}),
          ...(containerPaddingBottom != null && containerPaddingBottom >= 0 ? { paddingBottom: `${containerPaddingBottom}px` } : {}),
          ...(containerPaddingLeft != null && containerPaddingLeft >= 0 ? { paddingLeft: `${containerPaddingLeft}px` } : {}),
          ...(containerMarginTop != null && containerMarginTop >= 0 ? { marginTop: `${containerMarginTop}px` } : {}),
          ...(containerMarginBottom != null && containerMarginBottom >= 0 ? { marginBottom: `${containerMarginBottom}px` } : {}),
        }
      : undefined;

  /* -- Title, Subtitle, Alignment, Intro -- */
  const mainTitle = (props?.mainTitle ?? props?.careersUploadMainTitle ?? "Build a Meaningful Career With Us").toString().trim();
  const subTitle = (props?.subTitle ?? props?.careersUploadSubTitle ?? "").toString().trim();
  const titleEnabled = props?.careersUploadTitleEnabled !== false && props?.titleEnabled !== false;
  const subTitleEnabled = props?.careersUploadSubTitleEnabled !== false && props?.subTitleEnabled !== false;
  const titleAlign = (props?.careersUploadTitleAlign ?? props?.titleAlign ?? "left").toString().toLowerCase().trim();
  const textAlignValue = titleAlign === "center" ? "center" : titleAlign === "right" ? "right" : "left";
  const titleColorKey = (props?.titleColorKey ?? props?.careersUploadTitleColorKey ?? "").toString().trim();
  const titleColor = titleColorKey ? getColor(titleColorKey) : getColor("primary");
  const subTitleColorKey = (props?.careersUploadSubTitleColorKey ?? props?.subTitleColorKey ?? "").toString().trim();
  const subTitleColor = subTitleColorKey ? getColor(subTitleColorKey) : undefined;
  const intro = (
    props?.careersUploadIntroText ??
    "Please fill in your details below to submit your application. We will reach out with the next steps."
  ).toString();

  /* -- Colors -- */
  const cardBgColorKey = (props?.careersUploadCardBgColorKey ?? "").toString().trim();
  const cardBgColor = cardBgColorKey ? getColor(cardBgColorKey) : "#ffffff";
  const labelColorKey = (props?.careersUploadLabelColorKey ?? "").toString().trim();
  const labelColor = labelColorKey ? getColor(labelColorKey) : "rgba(0, 0, 0, 0.85)";
  const buttonBgColorKey = (props?.careersUploadButtonBgColorKey ?? "").toString().trim();
  const buttonBgColor = buttonBgColorKey ? getSmallButtonFill(buttonBgColorKey) : getColor("secondary");
  const buttonTextColorKey = (props?.careersUploadButtonTextColorKey ?? "").toString().trim();
  const buttonTextColor = buttonTextColorKey ? getColor(buttonTextColorKey) : "#ffffff";

  /* -- Dynamic Active Openings Calculation -- */
  // NEW-03: the role list is the current job openings shown by the Careers
  // section on this page (passed in as pageOpenings by ComponentRenderer), so
  // the cards and the dropdown can't drift apart. The positions saved on this
  // section are only a fallback for a page without a Careers section.
  // app/api/public/careers-upload checks submissions against the same list.
  const savedPositions = props?.careersUploadPositions ?? props?.positions ?? props?.openings;
  const pageOpenings = props?.pageOpenings;
  const rawPositions = useMemo(
    () =>
      pageOpenings?.hasCareersSection
        ? resolveFormRoles(pageOpenings, "job", savedPositions).roles
        : savedPositions,
    [pageOpenings, savedPositions]
  );

  const activeOpenings = useMemo(() => {
    let candidatePositions = [];
    if (Array.isArray(rawPositions)) {
      candidatePositions = rawPositions;
    } else if (typeof rawPositions === "string" && rawPositions.trim()) {
      candidatePositions = rawPositions.includes("\n")
        ? rawPositions.split("\n")
        : rawPositions.split(",");
    }

    const seenKeys = new Set();
    const openings = [];

    for (const candidate of candidatePositions) {
      if (!candidate) continue;
      let title = "";
      let value = "";

      if (typeof candidate === "object") {
        if (
          candidate.active === false ||
          candidate.isClosed ||
          candidate.isExpired ||
          candidate.status === "closed" ||
          candidate.status === "inactive" ||
          candidate.status === "expired" ||
          candidate.status === "draft"
        ) {
          continue;
        }
        title = String(candidate.title || candidate.name || "").trim();
        value = String(candidate.id || candidate._id || candidate.slug || candidate.value || title).trim();
      } else if (typeof candidate === "string") {
        title = candidate.trim();
        value = title;
      }

      if (!title) continue;
      if (INACTIVE_ROLE_PATTERNS.some((pat) => pat.test(title))) continue;
      if (DUMMY_OR_GENERIC_ROLES.has(title.toLowerCase())) continue;

      const dedupeKey = title.toLowerCase();
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);

      openings.push({
        label: title,
        value: value || title,
        title,
      });
    }
    return openings;
  }, [rawPositions]);

  // Display only eligible active openings + "Other"
  const positionOptions = useMemo(
    () => [
      ...activeOpenings.map((o) => ({ label: o.label, value: o.value })),
      { label: "Other", value: "Other" },
    ],
    [activeOpenings]
  );

  const showQualification = props?.careersUploadShowQualification !== false;
  const showExperience = props?.careersUploadShowExperience !== false;
  const showCity = props?.careersUploadShowCity !== false;
  const showCoverLetter = props?.careersUploadShowCoverLetter !== false;
  const maxFileSizeMB = Number(props?.careersUploadMaxFileSizeMB) || 5;
  const submitBtnText = (props?.careersUploadSubmitBtnText ?? "Submit Application").toString().trim();
  const submitBtnAlign = (props?.careersUploadSubmitBtnAlign ?? props?.submitBtnAlign ?? "left").toString().toLowerCase().trim();
  const btnJustify =
    submitBtnAlign === "center"
      ? "center"
      : submitBtnAlign === "right"
        ? "flex-end"
        : submitBtnAlign === "full"
          ? "stretch"
          : "flex-start";
  const isFullWidthBtn = submitBtnAlign === "full";
  const successTitle = (props?.careersUploadSuccessTitle ?? "Application Submitted Successfully!").toString().trim();
  const successMessage = (
    props?.careersUploadSuccessMessage ??
    "Thank you! Your application and resume have been received. We will reach out with the next steps."
  ).toString().trim();

  /* -- State -- */
  const [fileList, setFileList] = useState([]);
  const [resumeError, setResumeError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submittedRef, setSubmittedRef] = useState(null);
  const hasUserManuallySelectedRef = useRef(false);

  // Watch selected position for conditional "Other" input
  const watchedPosition = Form.useWatch("position", form);
  const isOtherSelected = watchedPosition === "Other";

  // Clear customPosition if user switches from Other to an active opening
  useEffect(() => {
    if (!isOtherSelected) {
      if (form.getFieldValue("customPosition")) {
        form.setFieldsValue({ customPosition: undefined });
      }
    }
  }, [isOtherSelected, form]);

  // Automatic position selection from URL query parameter or single active opening
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (hasUserManuallySelectedRef.current) return;

    const params = new URLSearchParams(window.location.search);
    const paramRole =
      params.get("role") ||
      params.get("position") ||
      params.get("job") ||
      params.get("opening");

    if (paramRole) {
      const cleanParam = paramRole.trim().toLowerCase();
      const matched = activeOpenings.find((o) => {
        const titleLower = o.title.toLowerCase();
        const valueLower = String(o.value).toLowerCase();
        const slugHyphen = titleLower.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
        const slugUnderscore = titleLower.replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
        return (
          titleLower === cleanParam ||
          valueLower === cleanParam ||
          slugHyphen === cleanParam ||
          slugUnderscore === cleanParam
        );
      });

      if (matched) {
        form.setFieldsValue({ position: matched.value });
        return;
      } else {
        // Invalid or expired reference -> leave empty
        form.setFieldsValue({ position: undefined });
        return;
      }
    }

    // Single active opening -> automatically select it
    if (activeOpenings.length === 1) {
      form.setFieldsValue({ position: activeOpenings[0].value });
      return;
    }

    // Multiple active openings -> let applicant choose (keep unselected)
  }, [activeOpenings, form]);

  // Listen for role selection events from job card clicks
  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleRoleSelectEvent = (e) => {
      const role = e.detail?.role || e.detail?.position || e.detail?.id;
      if (!role) return;
      hasUserManuallySelectedRef.current = true;
      const cleanParam = String(role).trim().toLowerCase();
      const matched = activeOpenings.find((o) => {
        const titleLower = o.title.toLowerCase().trim();
        const valueLower = String(o.value).toLowerCase().trim();
        const slugHyphen = titleLower.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
        const slugUnderscore = titleLower.replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
        const strippedTitle = titleLower.replace(/[^a-z0-9]/g, "");
        const strippedParam = cleanParam.replace(/[^a-z0-9]/g, "");
        return (
          titleLower === cleanParam ||
          valueLower === cleanParam ||
          slugHyphen === cleanParam ||
          slugUnderscore === cleanParam ||
          (strippedParam && strippedTitle === strippedParam)
        );
      });
      if (matched) {
        form.setFieldsValue({ position: matched.value });
        if (form.getFieldValue("customPosition")) {
          form.setFieldsValue({ customPosition: undefined });
        }
      } else if (cleanParam === "other") {
        form.setFieldsValue({ position: "Other" });
      }
    };

    window.addEventListener("careers-select-role", handleRoleSelectEvent);
    return () => window.removeEventListener("careers-select-role", handleRoleSelectEvent);
  }, [activeOpenings, form]);

  const handleBeforeUpload = (file) => {
    const allowedExts = [".pdf", ".doc", ".docx"];
    const ext = "." + file.name.split(".").pop().toLowerCase();
    if (!allowedExts.includes(ext)) {
      notification.error({
        message: "Invalid File",
        description: "Only PDF, DOC, and DOCX files are allowed.",
        placement: "bottomRight",
      });
      return Upload.LIST_IGNORE;
    }

    if (file.size > maxFileSizeMB * 1024 * 1024) {
      notification.error({
        message: "File Too Large",
        description: `Resume file exceeds the ${maxFileSizeMB}MB limit.`,
        placement: "bottomRight",
      });
      return Upload.LIST_IGNORE;
    }

    setFileList([file]);
    setResumeError("");
    return false;
  };

  const handleRemoveFile = () => {
    setFileList([]);
  };

  // The CV isn't an antd field, so it's checked here, along with the others.
  const checkResume = () => {
    const missing = fileList.length === 0;
    setResumeError(missing ? "Please attach your resume / CV" : "");
    return !missing;
  };

  const onFinish = async (values) => {
    if (!checkResume()) return;

    const isOther = values.position === "Other";
    const customPosition = normalizeText(values.customPosition);

    if (isOther && !customPosition) {
      notification.error({
        message: "Role Required",
        description: "Please specify the role or position name you are interested in.",
        placement: "bottomRight",
      });
      return;
    }

    setSubmitting(true);
    try {
      const payload = new FormData();
      payload.append("fullName", normalizeText(values.fullName));
      payload.append("email", normalizeText(values.email).toLowerCase());
      payload.append("phone", normalizeText(values.phone));

      if (isOther) {
        payload.append("position", customPosition);
        payload.append("customPosition", customPosition);
        payload.append("positionCategory", "Other");
      } else {
        payload.append("position", values.position);
        payload.append("positionCategory", "ActiveOpening");
      }

      payload.append("qualification", normalizeText(values.qualification));
      payload.append("experience", normalizeText(values.experience));
      payload.append("currentCity", normalizeText(values.currentCity));
      payload.append("coverLetter", normalizeText(values.coverLetter));
      payload.append("website", values.website || "");
      payload.append("source", "CareersUpload");
      if (typeof window !== "undefined") {
        payload.append("page", window.location.pathname);
      }
      if (fileList[0]) {
        payload.append("resume", fileList[0]);
      }

      const res = await fetch("/api/public/careers-upload", {
        method: "POST",
        body: payload,
      });

      const out = await res.json().catch(() => ({}));
      if (!res.ok) {
        notification.error({
          message: "Submission Failed",
          description: out?.error || "Failed to submit application. Please try again.",
          placement: "bottomRight",
        });
        return;
      }

      notification.success({
        message: "Success",
        description: successMessage,
        placement: "bottomRight",
        duration: 20, // the form is empty again, so this is the only sign that it went through
      });

      setSubmittedRef(out?.id || "CAREER-" + Date.now().toString().slice(-6));
    } catch {
      notification.error({
        message: "Submission Failed",
        description: "Network error. Please try again.",
        placement: "bottomRight",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = () => {
    setSubmittedRef(null);
    setFileList([]);
    hasUserManuallySelectedRef.current = false;
    form.resetFields();
    if (activeOpenings.length === 1) {
      form.setFieldsValue({ position: activeOpenings[0].value });
    }
  };

  return (
    <FullWidthBackground className={sectionBgClassName} $managedStyle={sectionBgStyle}>
      <PageContainer $managedStyle={pageContainerBgStyle}>
        <div className="fable-section">
          {(titleEnabled || subTitleEnabled) && (mainTitle || subTitle) && (
            <header
              className="fable-section-heading"
              style={{
                marginBottom: 32,
                textAlign: textAlignValue,
              }}
            >
              {subTitleEnabled && subTitle ? (
                <p
                  className="fable-eyebrow"
                  style={{
                    ...(subTitleColor ? { color: subTitleColor } : {}),
                    textAlign: titleAlign,
                    ...getSubtitleAlignStyles(titleAlign),
                  }}
                >
                  {subTitle}
                </p>
              ) : null}
              {titleEnabled && mainTitle ? (
                <h2
                  className="fable-heading"
                  style={{
                    ...(titleColor ? { color: titleColor } : {}),
                    maxWidth: "none",
                    ...getTitleAlignStyles(titleAlign),
                  }}
                >
                  {renderHighlightedTitle(mainTitle, props)}
                </h2>
              ) : null}
            </header>
          )}

          <Row gutter={[16, 16]} justify="center">
            <Col xs={24} md={20} lg={16}>
              <FormCard
                id="careers-application-form"
                $bg={cardBgColor}
                $labelColor={labelColor}
                $buttonBg={buttonBgColor}
                $buttonColor={buttonTextColor}
              >
                {submittedRef ? (
                  <SuccessView>
                    <div className="succ-icon">
                      <CheckCircleFilled />
                    </div>
                    <div className="succ-title">{successTitle}</div>
                    <div className="succ-ref">Ref ID: {submittedRef}</div>
                    <p className="succ-desc">{successMessage}</p>
                    <Button type="primary" size="large" onClick={handleReset}>
                      Submit Another Application
                    </Button>
                  </SuccessView>
                ) : (
                  <>
                    {intro && <Intro>{intro}</Intro>}

                    <CareersSelectDropdownStyles />
                    <ConfigProvider
                      theme={{
                        token: {
                          colorPrimary: "#e03c33",
                          borderRadius: 8,
                          controlHeightLG: 48,
                          fontSize: 15,
                          fontSizeLG: 15,
                          controlItemBgActive: "#f0f2f5",
                          controlItemBgHover: "#f5f5f7",
                        },
                        components: {
                          Select: {
                            controlItemBgActive: "#f0f2f5",
                            controlItemBgHover: "#f5f5f7",
                            optionSelectedColor: "rgba(0, 0, 0, 0.88)",
                            optionSelectedFontWeight: 600,
                          },
                        },
                      }}
                    >
                      <Form
                        form={form}
                        {...antdCheckOnLeave(form)}
                        layout="vertical"
                        onFinish={onFinish}
                        onFinishFailed={checkResume}
                        scrollToFirstError={{ behavior: "smooth", block: "center" }}
                        requiredMark={(label, { required }) => (
                          <span>
                            {label}
                            {required && <span style={{ color: "#e03c33", marginLeft: 4 }}>*</span>}
                          </span>
                        )}
                      >
                        {/* Honeypot for spam protection */}
                        <Form.Item name="website" noStyle>
                          <Honeypot tabIndex={-1} autoComplete="off" aria-hidden="true" />
                        </Form.Item>

                        {/* Form Fields: 2 Columns per Row (matching Event Registration Form) */}
                        <Row gutter={[16, 0]}>
                          <Col xs={24} sm={12}>
                            <Form.Item
                              name="fullName"
                              label="Full name"
                              rules={[
                                { required: true, message: "Full name is required" },
                                {
                                  validator: (_, val) => {
                                    if (val && !normalizeText(val)) {
                                      return Promise.reject(new Error("Full name cannot be empty"));
                                    }
                                    if (val && !isValidPersonName(val)) {
                                      return Promise.reject(
                                        new Error("Please enter your name without numbers or symbols"),
                                      );
                                    }
                                    return Promise.resolve();
                                  },
                                },
                              ]}
                            >
                              <Input size="large" placeholder="Enter full name..." />
                            </Form.Item>
                          </Col>

                          <Col xs={24} sm={12}>
                            <Form.Item
                              name="email"
                              label="Email"
                              rules={[
                                { required: true, message: "Email is required" },
                                {
                                  validator: (_, val) => {
                                    if (val && !isValidEmail(val)) {
                                      return Promise.reject(new Error("Please enter a valid email address"));
                                    }
                                    return Promise.resolve();
                                  },
                                },
                              ]}
                            >
                              <Input size="large" type="email" placeholder="Enter email..." />
                            </Form.Item>
                          </Col>
                        </Row>

                        <Row gutter={[16, 0]}>
                          <Col xs={24} sm={12}>
                            <Form.Item
                              name="phone"
                              label="Phone"
                              rules={[
                                { required: true, message: "Phone number is required" },
                                {
                                  validator: (_, val) => {
                                    if (val && !isValidPhoneNumber(val)) {
                                      return Promise.reject(new Error(PHONE_ERROR));
                                    }
                                    return Promise.resolve();
                                  },
                                },
                              ]}
                            >
                              <Input size="large" type="tel" placeholder="Enter phone number..." />
                            </Form.Item>
                          </Col>

                          <Col xs={24} sm={12}>
                            <Form.Item
                              name="position"
                              label="Position / Role of Interest"
                              rules={[{ required: true, message: "Please select position / role" }]}
                            >
                              <FormSelect
                                size="large"
                                placeholder="Select position / role..."
                                allowClear
                                popupClassName="careers-upload-dropdown"
                                options={positionOptions}
                                onChange={(val) => {
                                  hasUserManuallySelectedRef.current = true;
                                  form.setFieldsValue({ position: val });
                                  if (val !== "Other") {
                                    form.setFieldsValue({ customPosition: undefined });
                                  }
                                }}
                              />
                            </Form.Item>

                            {isOtherSelected && (
                              <Form.Item
                                name="customPosition"
                                label="Specify Role / Position Name"
                                rules={[
                                  { required: true, message: "Please specify the role or position name" },
                                  wordsRule,
                                  {
                                    validator: (_, val) => {
                                      if (val && !normalizeText(val)) {
                                        return Promise.reject(
                                          new Error("Role / position name cannot be empty"),
                                        );
                                      }
                                      return Promise.resolve();
                                    },
                                  },
                                ]}
                              >
                                <Input
                                  size="large"
                                  placeholder="Enter the role or position you are interested in"
                                  autoFocus
                                />
                              </Form.Item>
                            )}
                          </Col>
                        </Row>

                        {(showQualification || showExperience) && (
                          <Row gutter={[16, 0]}>
                            {showQualification && (
                              <Col xs={24} sm={showExperience ? 12 : 24}>
                                <Form.Item name="qualification" label="Highest Qualification" rules={[wordsRule]}>
                                  <Input size="large" placeholder="Enter highest qualification..." />
                                </Form.Item>
                              </Col>
                            )}

                            {showExperience && (
                              <Col xs={24} sm={showQualification ? 12 : 24}>
                                <Form.Item name="experience" label="Total Experience">
                                  <FormSelect
                                    size="large"
                                    placeholder="Select total experience..."
                                    allowClear
                                    popupClassName="careers-upload-dropdown"
                                    options={EXPERIENCE_OPTIONS}
                                  />
                                </Form.Item>
                              </Col>
                            )}
                          </Row>
                        )}

                        {showCity && (
                          <Row gutter={[16, 0]}>
                            <Col span={24}>
                              <Form.Item
                                name="currentCity"
                                label="Current City / Location"
                                rules={[
                                  {
                                    validator: (_, val) =>
                                      !normalizeText(val) || isValidLocation(val)
                                        ? Promise.resolve()
                                        : Promise.reject(new Error("Please enter the name of your city or area")),
                                  },
                                ]}
                              >
                                <Input size="large" placeholder="Enter current city / location..." />
                              </Form.Item>
                            </Col>
                          </Row>
                        )}

                        {/* Separate Single Row: Message */}
                        {showCoverLetter && (
                          <Row gutter={[16, 0]}>
                            <Col span={24}>
                              <Form.Item name="coverLetter" label="Message" rules={[wordsRule]}>
                                <TextArea
                                  size="large"
                                  rows={4}
                                  placeholder="Enter message..."
                                />
                              </Form.Item>
                            </Col>
                          </Row>
                        )}

                        {/* Separate Single Row: Upload Resume / CV */}
                        <Row gutter={[16, 0]}>
                          <Col span={24}>
                            <Form.Item
                              label="Upload Resume / CV"
                              required
                              validateStatus={resumeError ? "error" : undefined}
                              help={resumeError || undefined}
                            >
                              <Dragger
                                fileList={fileList}
                                beforeUpload={handleBeforeUpload}
                                onRemove={handleRemoveFile}
                                maxCount={1}
                                accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                                style={{ padding: "18px 12px", background: "rgba(0,0,0,0.01)" }}
                              >
                                <p className="ant-upload-drag-icon" style={{ marginBottom: 8 }}>
                                  <InboxOutlined style={{ color: "#e03c33", fontSize: 32 }} />
                                </p>
                                <p className="ant-upload-text" style={{ fontSize: 14, fontWeight: 600, margin: "0 0 4px" }}>
                                  Click or drag Resume / CV file to this area to upload
                                </p>
                                <p className="ant-upload-hint" style={{ fontSize: 12, margin: 0, color: "rgba(0,0,0,0.55)" }}>
                                  PDF, DOC, DOCX up to {maxFileSizeMB}MB
                                </p>
                              </Dragger>
                            </Form.Item>
                          </Col>
                        </Row>

                        {/* Declaration Checkbox */}
                        <Row gutter={[16, 0]}>
                          <Col span={24}>
                            <Form.Item
                              name="consent"
                              valuePropName="checked"
                              rules={[
                                {
                                  validator: (_, val) =>
                                    val
                                      ? Promise.resolve()
                                      : Promise.reject(new Error("Please accept the declaration")),
                                },
                              ]}
                            >
                              <Checkbox>
                                <span style={{ fontSize: 13, color: "rgba(0,0,0,0.65)", lineHeight: 1.4 }}>
                                  I declare that the information provided is accurate and agree to MESCO Trust processing my application for recruitment purposes.
                                </span>
                              </Checkbox>
                            </Form.Item>
                          </Col>
                        </Row>

                        {/* Submit Button */}
                        <Row gutter={[16, 0]}>
                          <Col span={24}>
                            <div
                              style={{
                                display: "flex",
                                justifyContent: btnJustify,
                                width: "100%",
                              }}
                            >
                              <Button
                                type="primary"
                                htmlType="submit"
                                size="large"
                                loading={submitting}
                                style={isFullWidthBtn ? { width: "100%" } : undefined}
                              >
                                {submitting ? "Submitting..." : submitBtnText}
                              </Button>
                            </div>
                          </Col>
                        </Row>
                      </Form>
                    </ConfigProvider>
                  </>
                )}
              </FormCard>
            </Col>
          </Row>
        </div>
      </PageContainer>
    </FullWidthBackground>
  );
}

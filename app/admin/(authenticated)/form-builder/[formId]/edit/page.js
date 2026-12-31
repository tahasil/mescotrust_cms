"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import {
  Button,
  Card,
  Drawer,
  Dropdown,
  Empty,
  Input,
  List,
  Modal,
  Select,
  Space,
  Switch,
  Tooltip,
  Typography,
  message,
} from "antd";
import {
  ArrowLeftOutlined,
  CheckOutlined,
  CopyOutlined,
  ExportOutlined,
  EyeOutlined,
  FileDoneOutlined,
  GlobalOutlined,
  InboxOutlined,
  LinkOutlined,
  MoreOutlined,
  PlusOutlined,
  RollbackOutlined,
  SaveOutlined,
  SettingOutlined,
  StopOutlined,
} from "@ant-design/icons";
import { ThemeAdminCard } from "@/styles/Theme";
import AdminPageSkeleton from "@/components/admin/loading/AdminLoading";
import { useUnsavedChangesGuard } from "@/components/admin/forms/useUnsavedChangesGuard";
import { SaveStateText, usePageSaveShortcut } from "@/components/admin/pages/pageEditorBar";
import {
  FormPreview,
  FormStatusPill,
  QuestionCard,
  SectionBlock,
} from "@/components/admin/form-builder/FormBuilderParts";
import fbStyles from "@/components/admin/form-builder/FormBuilder.module.css";
import { getPublicFormUrl, getShortcodeSnippet } from "@/lib/forms/formLinks";
import { normalizeFieldName } from "@/lib/forms/fieldName";
import { FORM_DEFAULTS } from "@/lib/forms/constants";
import { DndContext, PointerSensor, closestCenter, useSensor, useSensors } from "@dnd-kit/core";
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

const OPTION_TYPE_SET = new Set(["single_choice", "multiple_choice"]);
// Starting field names for a new question of each type (made unique on add).
const NEW_FIELD_NAMES = {
  email: "email",
  phone: "phone",
  date: "date",
  url: "website",
  file: "file",
};
const FORM_SUBMIT_LABEL_DEFAULT = FORM_DEFAULTS.submitLabel;
const FORM_SUCCESS_MESSAGE_DEFAULT = FORM_DEFAULTS.successMessage;
const DEFAULT_SUBMISSION_SETTINGS = {
  ...FORM_DEFAULTS.submissionSettings,
};
const DEFAULT_STYLE_SETTINGS = {
  ...FORM_DEFAULTS.styleSettings,
};
const FORM_COLOR_FIELDS = [
  { key: "inputBorderColor", label: "Input border color" },
  { key: "inputFocusColor", label: "Input focus color" },
  { key: "inputErrorColor", label: "Input validation/error color" },
  { key: "buttonBgColor", label: "Button background color" },
  { key: "buttonHoverColor", label: "Button hover color" },
  { key: "buttonFocusColor", label: "Button focus color" },
  { key: "buttonTextColor", label: "Button text color" },
  { key: "checkboxColor", label: "Checkbox color" },
  { key: "radioColor", label: "Radio button color" },
  { key: "switchColor", label: "Switch color" },
  { key: "requiredIndicatorColor", label: "Required field indicator color" },
  { key: "successMessageColor", label: "Success message color" },
  { key: "errorMessageColor", label: "Error message color" },
];
const SUBMISSION_SWITCH_FIELDS = [
  { key: "resetOnSuccess", label: "Empty the form after it is sent" },
  { key: "notifyOnSuccess", label: "Show the thank-you message" },
  { key: "notifyOnError", label: "Show a message when sending fails" },
];
const SUBMIT_BUTTON_ALIGNMENT_OPTIONS = [
  { value: "left", label: "Left" },
  { value: "center", label: "Center" },
  { value: "right", label: "Right" },
  { value: "full-width", label: "Full-Width" },
];
const CAPTCHA_TYPE_OPTIONS = [
  { value: "alphanumeric", label: "Alphanumeric Text" },
  { value: "math", label: "Basic Math" },
  { value: "checkbox_v2", label: "Google reCAPTCHA (V2)" },
];
function normalizeOptionValue(value) {
  return String(value ?? "").trim();
}

function buildThemeColorOptions(theme = {}) {
  const palette = theme?.themePalette || {};
  const custom = Array.isArray(theme?.colors) ? theme.colors : [];
  const names = [
    ...new Set([
      ...Object.keys(palette),
      ...custom.map((entry) => normalizeOptionValue(entry?.name)).filter(Boolean),
    ]),
  ].sort();
  return names.map((name) => ({ label: name, value: name }));
}

function createId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function sortByOrder(items) {
  return [...(Array.isArray(items) ? items : [])].sort(
    (a, b) => Number(a?.order || 0) - Number(b?.order || 0),
  );
}

function normalizeSpan(value, fallback = 4) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  if (n < 1) return 1;
  if (n > 4) return 4;
  return Math.round(n);
}

function normalizeSubmissionSettings(input) {
  const source = input && typeof input === "object" ? input : {};
  const submitButtonAlignment = String(source.submitButtonAlignment || "").trim().toLowerCase();
  const captchaType = String(source.captchaType || "").trim().toLowerCase();
  const normalizedRecaptchaSiteKey = String(
    source.recaptchaSiteKey || source.siteKey || source.googleRecaptchaSiteKey || "",
  ).trim();
  const normalizedRecaptchaSecretKey = String(
    source.recaptchaSecretKey || source.secretKey || source.googleRecaptchaSecretKey || "",
  ).trim();
  const normalizedSubmitButtonAlignment =
    submitButtonAlignment === "center" ||
    submitButtonAlignment === "right" ||
    submitButtonAlignment === "full-width"
      ? submitButtonAlignment
      : DEFAULT_SUBMISSION_SETTINGS.submitButtonAlignment;
  const normalizedCaptchaType =
    captchaType === "math" || captchaType === "checkbox_v2" || captchaType === "alphanumeric"
      ? captchaType
      : DEFAULT_SUBMISSION_SETTINGS.captchaType;
  return {
    resetOnSuccess:
      source.resetOnSuccess == null
        ? DEFAULT_SUBMISSION_SETTINGS.resetOnSuccess
        : Boolean(source.resetOnSuccess),
    notifyOnSuccess:
      source.notifyOnSuccess == null
        ? DEFAULT_SUBMISSION_SETTINGS.notifyOnSuccess
        : Boolean(source.notifyOnSuccess),
    notifyOnError:
      source.notifyOnError == null
        ? DEFAULT_SUBMISSION_SETTINGS.notifyOnError
        : Boolean(source.notifyOnError),
    submitButtonAlignment: normalizedSubmitButtonAlignment,
    captchaEnabled:
      source.captchaEnabled == null
        ? DEFAULT_SUBMISSION_SETTINGS.captchaEnabled
        : Boolean(source.captchaEnabled),
    captchaType: normalizedCaptchaType,
    recaptchaSiteKey: normalizedRecaptchaSiteKey,
    recaptchaSecretKey: normalizedRecaptchaSecretKey,
  };
}

function normalizeStyleSettings(input) {
  const source = input && typeof input === "object" ? input : {};
  return {
    inputBorderColor: String(source.inputBorderColor || DEFAULT_STYLE_SETTINGS.inputBorderColor),
    inputFocusColor: String(source.inputFocusColor || DEFAULT_STYLE_SETTINGS.inputFocusColor),
    inputErrorColor: String(source.inputErrorColor || DEFAULT_STYLE_SETTINGS.inputErrorColor),
    buttonBgColor: String(source.buttonBgColor || DEFAULT_STYLE_SETTINGS.buttonBgColor),
    buttonHoverColor: String(source.buttonHoverColor || DEFAULT_STYLE_SETTINGS.buttonHoverColor),
    buttonFocusColor: String(source.buttonFocusColor || DEFAULT_STYLE_SETTINGS.buttonFocusColor),
    buttonTextColor: String(source.buttonTextColor || DEFAULT_STYLE_SETTINGS.buttonTextColor),
    checkboxColor: String(source.checkboxColor || DEFAULT_STYLE_SETTINGS.checkboxColor),
    radioColor: String(source.radioColor || DEFAULT_STYLE_SETTINGS.radioColor),
    switchColor: String(source.switchColor || DEFAULT_STYLE_SETTINGS.switchColor),
    requiredIndicatorColor: String(
      source.requiredIndicatorColor || DEFAULT_STYLE_SETTINGS.requiredIndicatorColor,
    ),
    successMessageColor: String(
      source.successMessageColor || DEFAULT_STYLE_SETTINGS.successMessageColor,
    ),
    errorMessageColor: String(source.errorMessageColor || DEFAULT_STYLE_SETTINGS.errorMessageColor),
  };
}

function normalizeSchema(input) {
  const raw = input || {};
  const rawSections = sortByOrder(raw.sections || []);
  const sections =
    rawSections.length > 0
      ? rawSections.map((section, idx) => ({
          sectionId: String(section?.sectionId || createId()),
          title: String(section?.title ?? ""),
          showTitle: section?.showTitle == null ? true : Boolean(section.showTitle),
          description: String(section?.description || ""),
          order: idx,
        }))
      : [
          {
            sectionId: createId(),
            title: "",
            showTitle: true,
            description: "",
            order: 0,
          },
        ];

  const sectionIds = new Set(sections.map((section) => section.sectionId));
  const defaultSectionId = sections[0]?.sectionId;

  const questions = sortByOrder(raw.questions || []).map((question, idx) => {
    const type = String(question?.type || "short_text");
    const sectionId = sectionIds.has(question?.sectionId)
      ? question.sectionId
      : defaultSectionId;
    // ?? and not ||: an emptied box filled itself again while the new text was being typed.
    const label = String(question?.label ?? `Question ${idx + 1}`);
    const normalizedFieldName =
      type === "divider"
        ? ""
        : normalizeFieldName(question?.fieldName || label || `question_${idx + 1}`);
    const options = OPTION_TYPE_SET.has(type)
      ? (Array.isArray(question?.options) ? question.options : []).map((option, optIdx) => ({
          key: String(option?.key || normalizeFieldName(option?.label || `option_${optIdx + 1}`) || `option_${optIdx + 1}`),
          label: String(option?.label ?? `Option ${optIdx + 1}`),
          order: optIdx,
        }))
      : [];
    return {
      fieldKey: String(question?.fieldKey || createId()),
      sectionId,
      type,
      label,
      description: String(question?.description || ""),
      fieldName: normalizedFieldName,
      required: type === "divider" ? false : Boolean(question?.required),
      span: type === "divider" ? 4 : normalizeSpan(question?.span, 4),
      options,
      rules: question?.rules && typeof question.rules === "object" ? question.rules : {},
      order: idx,
    };
  });

  return { sections, questions };
}

function ensureUniqueFieldName(schema, baseFieldName, skipFieldKey = "") {
  const base = normalizeFieldName(baseFieldName) || "field";
  const used = new Set(
    (schema?.questions || [])
      .filter((q) => q?.type !== "divider" && q?.fieldKey !== skipFieldKey)
      .map((q) => String(q?.fieldName || "").trim())
      .filter(Boolean),
  );
  if (!used.has(base)) return base;
  let idx = 2;
  while (used.has(`${base}_${idx}`)) idx += 1;
  return `${base}_${idx}`;
}

function orderQuestionsBySections(sections, questions) {
  const orderedSections = sortByOrder(sections);
  const sectionOrder = orderedSections.map((section) => section.sectionId);
  const buckets = new Map(sectionOrder.map((sectionId) => [sectionId, []]));
  const unknown = [];
  sortByOrder(questions).forEach((question) => {
    if (buckets.has(question.sectionId)) buckets.get(question.sectionId).push(question);
    else unknown.push(question);
  });
  const ordered = [];
  sectionOrder.forEach((sectionId) => {
    ordered.push(...(buckets.get(sectionId) || []));
  });
  ordered.push(...unknown);
  return ordered.map((question, idx) => ({ ...question, order: idx }));
}

function SortableShell({ id, children }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
  });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.65 : 1,
  };
  return (
    <div ref={setNodeRef} style={style}>
      {children({ attributes, listeners, isDragging })}
    </div>
  );
}

export default function FormBuilderEditorPage() {
  const params = useParams();
  const searchParams = useSearchParams();
  const formId = String(params?.formId || "");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [actionLoading, setActionLoading] = useState("");
  const [previewOpen, setPreviewOpen] = useState(false);
  const [editDrawerOpen, setEditDrawerOpen] = useState(false);
  // Only one question shows its fields at a time; the rest are one-line summaries.
  const [openQuestionKey, setOpenQuestionKey] = useState("");
  const [formMeta, setFormMeta] = useState(null);
  const [formName, setFormName] = useState("");
  const [submitLabel, setSubmitLabel] = useState(FORM_SUBMIT_LABEL_DEFAULT);
  const [successMessage, setSuccessMessage] = useState(FORM_SUCCESS_MESSAGE_DEFAULT);
  const [submissionSettings, setSubmissionSettings] = useState(DEFAULT_SUBMISSION_SETTINGS);
  const [styleSettings, setStyleSettings] = useState(DEFAULT_STYLE_SETTINGS);
  const [themeColorOptions, setThemeColorOptions] = useState([]);
  const [schema, setSchema] = useState({ sections: [], questions: [] });
  const themeFetchedForColorsRef = useRef(false);
  const initialRef = useRef({
    name: "",
    submitLabel: FORM_SUBMIT_LABEL_DEFAULT,
    successMessage: FORM_SUCCESS_MESSAGE_DEFAULT,
    submissionSettingsJson: JSON.stringify(DEFAULT_SUBMISSION_SETTINGS),
    styleSettingsJson: JSON.stringify(DEFAULT_STYLE_SETTINGS),
    schemaJson: "",
  });
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 8 },
    }),
  );

  const loadForm = useCallback(async () => {
    if (!formId) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/forms/${encodeURIComponent(formId)}`, {
        cache: "no-store",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Failed to load form");
      const nextSchema = normalizeSchema(data?.schema || data?.formSchema);
      const nextName = String(data?.name || "").trim() || "Untitled Form";
      const nextSubmitLabel =
        String(data?.submitLabel || "").trim() || FORM_SUBMIT_LABEL_DEFAULT;
      const nextSuccessMessage =
        String(data?.successMessage || "").trim() || FORM_SUCCESS_MESSAGE_DEFAULT;
      const nextSubmissionSettings = normalizeSubmissionSettings(data?.submissionSettings);
      const nextStyleSettings = normalizeStyleSettings(data?.styleSettings);
      setFormMeta({
        formId: String(data?.formId || formId),
        status: String(data?.status || "draft"),
        shortcode: String(data?.shortcode || ""),
        schemaVersion: Number(data?.schemaVersion || 1),
        updatedAt: data?.updatedAt || "",
        answers: Number(data?.submissionsCount || 0),
      });
      setFormName(nextName);
      setSubmitLabel(nextSubmitLabel);
      setSuccessMessage(nextSuccessMessage);
      setSubmissionSettings(nextSubmissionSettings);
      setStyleSettings(nextStyleSettings);
      setSchema(nextSchema);
      initialRef.current = {
        name: nextName,
        submitLabel: nextSubmitLabel,
        successMessage: nextSuccessMessage,
        submissionSettingsJson: JSON.stringify(nextSubmissionSettings),
        styleSettingsJson: JSON.stringify(nextStyleSettings),
        schemaJson: JSON.stringify(nextSchema),
      };
    } catch (err) {
      message.error(err?.message || "Failed to load form");
    } finally {
      setLoading(false);
    }
  }, [formId]);

  useEffect(() => {
    loadForm();
  }, [loadForm]);

  useEffect(() => {
    if (themeFetchedForColorsRef.current) return;
    themeFetchedForColorsRef.current = true;
    fetch("/api/theme", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : {}))
      .then((theme) => {
        setThemeColorOptions(buildThemeColorOptions(theme));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (searchParams.get("preview") === "1") {
      setPreviewOpen(true);
    }
  }, [searchParams]);

  const schemaJson = useMemo(() => JSON.stringify(schema), [schema]);
  const submissionSettingsJson = useMemo(
    () => JSON.stringify(normalizeSubmissionSettings(submissionSettings)),
    [submissionSettings],
  );
  const styleSettingsJson = useMemo(
    () => JSON.stringify(normalizeStyleSettings(styleSettings)),
    [styleSettings],
  );
  const isDirty =
    String(formName || "").trim() !== initialRef.current.name ||
    String(submitLabel || "").trim() !== initialRef.current.submitLabel ||
    String(successMessage || "").trim() !== initialRef.current.successMessage ||
    submissionSettingsJson !== initialRef.current.submissionSettingsJson ||
    styleSettingsJson !== initialRef.current.styleSettingsJson ||
    schemaJson !== initialRef.current.schemaJson;

  const guard = useUnsavedChangesGuard(isDirty);


  const sortedSections = useMemo(() => sortByOrder(schema.sections), [schema.sections]);
  const sortedQuestions = useMemo(() => sortByOrder(schema.questions), [schema.questions]);
  const styleSettingsColorOptions = useMemo(() => {
    const existing = new Set(
      themeColorOptions.map((entry) => normalizeOptionValue(entry?.value).toLowerCase()),
    );
    const extra = FORM_COLOR_FIELDS.map((field) => normalizeOptionValue(styleSettings?.[field.key]))
      .filter(Boolean)
      .filter((value) => !existing.has(value.toLowerCase()))
      .sort((a, b) => a.localeCompare(b))
      .map((value) => ({ label: value, value }));
    return [...themeColorOptions, ...extra];
  }, [themeColorOptions, styleSettings]);

  const applySchema = useCallback((updater) => {
    setSchema((prev) => normalizeSchema(updater(prev)));
  }, []);

  const saveChanges = async () => {
    if (!formMeta?.formId) return;
    const nextName = String(formName || "").trim();
    if (!nextName) {
      message.error("Enter a form title before saving");
      setEditDrawerOpen(true);
      return;
    }
    const nextSubmitLabel =
      String(submitLabel || "").trim() || FORM_SUBMIT_LABEL_DEFAULT;
    const nextSuccessMessage =
      String(successMessage || "").trim() || FORM_SUCCESS_MESSAGE_DEFAULT;
    const nextSubmissionSettings = normalizeSubmissionSettings(submissionSettings);
    const nextStyleSettings = normalizeStyleSettings(styleSettings);
    const requiresGoogleRecaptchaKeys =
      nextSubmissionSettings.captchaEnabled &&
      nextSubmissionSettings.captchaType === "checkbox_v2";
    if (requiresGoogleRecaptchaKeys && !nextSubmissionSettings.recaptchaSiteKey) {
      message.error("Google reCAPTCHA Site Key is required");
      return;
    }
    if (requiresGoogleRecaptchaKeys && !nextSubmissionSettings.recaptchaSecretKey) {
      message.error("Google reCAPTCHA Secret Key is required");
      return;
    }
    const nameChanged = nextName !== initialRef.current.name;
    const submitLabelChanged = nextSubmitLabel !== initialRef.current.submitLabel;
    const successMessageChanged = nextSuccessMessage !== initialRef.current.successMessage;
    const submissionSettingsChanged =
      JSON.stringify(nextSubmissionSettings) !== initialRef.current.submissionSettingsJson;
    const styleSettingsChanged =
      JSON.stringify(nextStyleSettings) !== initialRef.current.styleSettingsJson;
    const currentSchemaJson = JSON.stringify(schema);
    const schemaChanged = currentSchemaJson !== initialRef.current.schemaJson;
    const metaChanged =
      nameChanged ||
      submitLabelChanged ||
      successMessageChanged ||
      submissionSettingsChanged ||
      styleSettingsChanged;

    if (!metaChanged && !schemaChanged) {
      // An emptied button label or thank-you text is back to its standard wording, so show that.
      setSubmitLabel(nextSubmitLabel);
      setSuccessMessage(nextSuccessMessage);
      message.info("No changes to save");
      return;
    }

    setSaving(true);
    try {
      if (metaChanged) {
        const res = await fetch(`/api/admin/forms/${encodeURIComponent(formMeta.formId)}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: nextName,
            submitLabel: nextSubmitLabel,
            successMessage: nextSuccessMessage,
            submissionSettings: nextSubmissionSettings,
            styleSettings: nextStyleSettings,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data?.error || "Failed to update form settings");
      }

      if (schemaChanged) {
        const res = await fetch(
          `/api/admin/forms/${encodeURIComponent(formMeta.formId)}/schema`,
          {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ schema }),
          },
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data?.error || "Failed to update form schema");
      }

      await loadForm();
      message.success("Form saved");
    } catch (err) {
      message.error(err?.message || "Failed to save form");
    } finally {
      setSaving(false);
    }
  };

  // Ctrl+S / Cmd+S, same as the page editor. The Settings drawer edits this
  // page's own state, so saving with it open is fine.
  usePageSaveShortcut(saveChanges, { disabled: !isDirty || saving, drawerBlocks: false });

  const runLifecycleAction = async (action) => {
    if (!formMeta?.formId) return;
    setActionLoading(action);
    try {
      const res = await fetch(
        `/api/admin/forms/${encodeURIComponent(formMeta.formId)}/${action}`,
        { method: "POST" },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || `Failed to ${action}`);
      // Only the status changed. Reloading the whole form here would throw
      // away questions edited but not saved yet.
      const previousStatus = formMeta.status;
      setFormMeta((prev) => ({
        ...prev,
        status: String(data?.status || prev.status),
        updatedAt: data?.updatedAt || prev.updatedAt,
      }));
      message.success(
        action === "publish"
          ? "Form published"
          : action === "archive"
            ? "Form archived"
            : previousStatus === "archived"
              ? "Form restored to draft"
              : "Form unpublished. It's a draft again.",
      );
    } catch (err) {
      message.error(err?.message || `Failed to ${action}`);
    } finally {
      setActionLoading("");
    }
  };

  const copyShortcode = async () => {
    const snippet = getShortcodeSnippet(formMeta?.shortcode);
    if (!snippet) return;
    try {
      await navigator.clipboard.writeText(snippet);
      message.success("Shortcode copied");
    } catch {
      message.error("Copy failed");
    }
  };

  const handleLifecycleDropdownAction = (action) => {
    if (action === "archive") {
      Modal.confirm({
        title: "Archive this form?",
        content: "It comes off the website and is marked as no longer in use. You can restore it to draft later.",
        okText: "Archive",
        okType: "danger",
        onOk: () => runLifecycleAction("archive"),
      });
      return;
    }
    if (action === "unpublish") {
      Modal.confirm({
        title: "Take this form off the website?",
        content: "Its link and any page showing it will say the form isn't available until you publish it again.",
        okText: "Unpublish",
        onOk: () => runLifecycleAction("unpublish"),
      });
      return;
    }
    runLifecycleAction(action);
  };

  const setStyleColor = (key, value) => {
    setStyleSettings((prev) => ({
      ...normalizeStyleSettings(prev),
      [key]: normalizeOptionValue(value),
    }));
  };

  const addSection = () => {
    applySchema((prev) => {
      const sections = sortByOrder(prev.sections);
      return {
        ...prev,
        sections: [
          ...sections,
          {
            sectionId: createId(),
            title: "",
            showTitle: true,
            description: "",
            order: sections.length,
          },
        ],
      };
    });
  };

  const updateSection = (sectionId, patch) => {
    applySchema((prev) => ({
      ...prev,
      sections: (prev.sections || []).map((section) =>
        section.sectionId === sectionId ? { ...section, ...patch } : section,
      ),
    }));
  };

  const moveSection = (sectionId, direction) => {
    applySchema((prev) => {
      const sections = sortByOrder(prev.sections);
      const index = sections.findIndex((section) => section.sectionId === sectionId);
      if (index < 0) return prev;
      const targetIndex = direction === "up" ? index - 1 : index + 1;
      if (targetIndex < 0 || targetIndex >= sections.length) return prev;
      // Renumber after the swap: normalizeSchema sorts by `order`, so a swap
      // that kept the old numbers was silently undone.
      const next = arrayMove(sections, index, targetIndex).map((section, idx) => ({
        ...section,
        order: idx,
      }));
      return {
        ...prev,
        sections: next,
        questions: orderQuestionsBySections(next, prev.questions || []),
      };
    });
  };

  const deleteSection = (sectionId) => {
    applySchema((prev) => {
      const sections = (prev.sections || []).filter((section) => section.sectionId !== sectionId);
      const questions = (prev.questions || []).filter((question) => question.sectionId !== sectionId);
      return {
        ...prev,
        sections,
        questions: orderQuestionsBySections(sections, questions),
      };
    });
  };

  const addQuestion = (sectionId, type = "short_text") => {
    const fieldKey = createId();
    const isDivider = type === "divider";
    applySchema((prev) => {
      const questions = sortByOrder(prev.questions);
      // New questions go to the end of their own section, not the end of the form.
      const lastInSection = questions.filter((question) => question.sectionId === sectionId).pop();
      const question = {
        fieldKey,
        sectionId,
        type,
        label: isDivider ? "New heading" : "Untitled question",
        description: "",
        fieldName: isDivider ? "" : ensureUniqueFieldName(prev, NEW_FIELD_NAMES[type] || "question"),
        required: false,
        span: 4,
        options: OPTION_TYPE_SET.has(type)
          ? [
              { key: "option_1", label: "Option 1", order: 0 },
              { key: "option_2", label: "Option 2", order: 1 },
            ]
          : [],
        rules: {},
        order: lastInSection ? Number(lastInSection.order) + 0.5 : questions.length,
      };
      return { ...prev, questions: orderQuestionsBySections(prev.sections || [], [...questions, question]) };
    });
    setOpenQuestionKey(fieldKey);
  };

  const updateQuestion = (fieldKey, patch) => {
    applySchema((prev) => {
      const questions = (prev.questions || []).map((question) => {
        if (question.fieldKey !== fieldKey) return question;
        const type = String(patch?.type || question.type || "short_text");
        const next = { ...question, ...patch, type };
        if (type === "divider") {
          next.fieldName = "";
          next.required = false;
          next.span = 4;
          next.options = [];
        } else {
          next.span = normalizeSpan(next.span, 4);
          if (!String(next.fieldName || "").trim()) {
            next.fieldName = ensureUniqueFieldName(prev, next.label || "question", fieldKey);
          } else {
            next.fieldName = ensureUniqueFieldName(prev, next.fieldName, fieldKey);
          }
          if (!OPTION_TYPE_SET.has(type)) {
            next.options = [];
          } else if (!Array.isArray(next.options) || next.options.length === 0) {
            next.options = [
              { key: "option_1", label: "Option 1", order: 0 },
              { key: "option_2", label: "Option 2", order: 1 },
            ];
          }
        }
        return next;
      });
      const hasSectionChange = Object.prototype.hasOwnProperty.call(patch || {}, "sectionId");
      return {
        ...prev,
        questions: hasSectionChange
          ? orderQuestionsBySections(prev.sections || [], questions)
          : questions,
      };
    });
  };

  const moveQuestion = (fieldKey, direction) => {
    applySchema((prev) => {
      const questions = sortByOrder(prev.questions);
      const index = questions.findIndex((question) => question.fieldKey === fieldKey);
      if (index < 0) return prev;
      const targetIndex = direction === "up" ? index - 1 : index + 1;
      if (targetIndex < 0 || targetIndex >= questions.length) return prev;
      // Only swap within the same section; renumber so the swap sticks.
      if (questions[targetIndex].sectionId !== questions[index].sectionId) return prev;
      const next = arrayMove(questions, index, targetIndex).map((question, idx) => ({
        ...question,
        order: idx,
      }));
      return { ...prev, questions: next };
    });
  };

  const duplicateQuestion = (fieldKey) => {
    applySchema((prev) => {
      const questions = sortByOrder(prev.questions);
      const current = questions.find((question) => question.fieldKey === fieldKey);
      if (!current) return prev;
      const duplicate = {
        ...current,
        fieldKey: createId(),
        fieldName:
          current.type === "divider"
            ? ""
            : ensureUniqueFieldName(prev, current.fieldName || current.label || "question"),
        options: Array.isArray(current.options)
          ? current.options.map((option, idx) => ({
              key: String(option?.key || `option_${idx + 1}`),
              label: String(option?.label || `Option ${idx + 1}`),
              order: idx,
            }))
          : [],
        order: Number(current.order || 0) + 0.5,
      };
      return { ...prev, questions: [...questions, duplicate] };
    });
  };

  const deleteQuestion = (fieldKey) => {
    applySchema((prev) => ({
      ...prev,
      questions: (prev.questions || []).filter((question) => question.fieldKey !== fieldKey),
    }));
  };

  const addOption = (fieldKey) => {
    applySchema((prev) => ({
      ...prev,
      questions: (prev.questions || []).map((question) => {
        if (question.fieldKey !== fieldKey) return question;
        const options = Array.isArray(question.options) ? [...question.options] : [];
        const nextIndex = options.length + 1;
        options.push({
          key: `option_${nextIndex}`,
          label: `Option ${nextIndex}`,
          order: options.length,
        });
        return { ...question, options };
      }),
    }));
  };

  const updateOption = (fieldKey, optionIndex, patch) => {
    applySchema((prev) => ({
      ...prev,
      questions: (prev.questions || []).map((question) => {
        if (question.fieldKey !== fieldKey) return question;
        const options = (question.options || []).map((option, idx) =>
          idx === optionIndex ? { ...option, ...patch } : option,
        );
        return { ...question, options };
      }),
    }));
  };

  const removeOption = (fieldKey, optionIndex) => {
    applySchema((prev) => ({
      ...prev,
      questions: (prev.questions || []).map((question) => {
        if (question.fieldKey !== fieldKey) return question;
        const options = (question.options || [])
          .filter((_, idx) => idx !== optionIndex)
          .map((option, idx) => ({ ...option, order: idx }));
        return { ...question, options };
      }),
    }));
  };

  const onSectionDragEnd = ({ active, over }) => {
    if (!over || active.id === over.id) return;
    applySchema((prev) => {
      const sections = sortByOrder(prev.sections);
      const oldIndex = sections.findIndex((section) => section.sectionId === active.id);
      const newIndex = sections.findIndex((section) => section.sectionId === over.id);
      if (oldIndex < 0 || newIndex < 0) return prev;
      const moved = arrayMove(sections, oldIndex, newIndex).map((section, idx) => ({
        ...section,
        order: idx,
      }));
      return {
        ...prev,
        sections: moved,
        questions: orderQuestionsBySections(moved, prev.questions || []),
      };
    });
  };

  const onQuestionDragEnd = (sectionId, { active, over }) => {
    if (!over || active.id === over.id) return;
    applySchema((prev) => {
      const sections = sortByOrder(prev.sections);
      const sectionQuestions = sortByOrder(prev.questions).filter(
        (question) => question.sectionId === sectionId,
      );
      const oldIndex = sectionQuestions.findIndex((question) => question.fieldKey === active.id);
      const newIndex = sectionQuestions.findIndex((question) => question.fieldKey === over.id);
      if (oldIndex < 0 || newIndex < 0) return prev;
      const reorderedSectionQuestions = arrayMove(sectionQuestions, oldIndex, newIndex);
      const questionBuckets = new Map();
      sortByOrder(prev.questions).forEach((question) => {
        if (!questionBuckets.has(question.sectionId)) questionBuckets.set(question.sectionId, []);
        questionBuckets.get(question.sectionId).push(question);
      });
      questionBuckets.set(sectionId, reorderedSectionQuestions);
      const flattened = [];
      sections.forEach((section) => {
        flattened.push(...(questionBuckets.get(section.sectionId) || []));
      });
      return {
        ...prev,
        questions: flattened.map((question, idx) => ({ ...question, order: idx })),
      };
    });
  };

  if (loading) {
    return <AdminPageSkeleton toolbar={false} rows={6} columns={3} />;
  }

  if (!formMeta) {
    return (
      <ThemeAdminCard title="Form Builder Editor">
        <Empty description="Form not found" />
      </ThemeAdminCard>
    );
  }

  // Headings aren't questions, so they don't take a number.
  const questionNumbers = new Map();
  sortedQuestions
    .filter((question) => question.type !== "divider")
    .forEach((question, idx) => questionNumbers.set(question.fieldKey, idx + 1));

  const statusValue = formMeta?.status || "draft";
  const publicUrl = getPublicFormUrl(formMeta?.formId);
  const moreMenuItems = [
    { key: "copy-link", icon: <LinkOutlined />, label: "Copy link", disabled: statusValue !== "published" },
    { key: "open", icon: <ExportOutlined />, label: "Open on website", disabled: statusValue !== "published" },
    { key: "copy-shortcode", icon: <CopyOutlined />, label: "Copy shortcode", disabled: !formMeta?.shortcode },
    { key: "submissions", icon: <FileDoneOutlined />, label: "Submissions" },
    ...(statusValue === "published"
      ? [{ type: "divider" }, { key: "unpublish", icon: <StopOutlined />, label: "Unpublish (back to draft)" }]
      : []),
    ...(statusValue !== "archived"
      ? [{ type: "divider" }, { key: "archive", icon: <InboxOutlined />, label: "Archive", danger: true }]
      : []),
  ];

  const onMoreMenu = async ({ key }) => {
    if (key === "copy-link") {
      try {
        await navigator.clipboard.writeText(publicUrl);
        message.success("Link copied");
      } catch {
        message.error("Copy failed");
      }
    } else if (key === "open") {
      window.open(publicUrl, "_blank", "noopener");
    } else if (key === "copy-shortcode") {
      copyShortcode();
    } else if (key === "submissions") {
      // Ask first when there are unsaved changes, like any other way out.
      if (await guard.confirmLeave()) {
        guard.leave(`/admin/form-builder/${encodeURIComponent(formMeta.formId)}/submissions`);
      }
    } else {
      handleLifecycleDropdownAction(key);
    }
  };

  return (
    <ThemeAdminCard
      title={(
        <Space size={10} wrap>
          <Link href="/admin/form-builder">
            <Tooltip title="All forms"><Button icon={<ArrowLeftOutlined />} aria-label="Back to all forms" /></Tooltip>
          </Link>
          <Typography.Text strong style={{ fontSize: 16 }}>
            {normalizeOptionValue(formName) || "Form"}
          </Typography.Text>
          <FormStatusPill status={statusValue} />
          <SaveStateText unsaved={isDirty} />
        </Space>
      )}
      extra={(
        <Space wrap>
          <Button icon={<EyeOutlined />} onClick={() => setPreviewOpen(true)}>
            Preview
          </Button>
          <Button icon={<SettingOutlined />} onClick={() => setEditDrawerOpen(true)}>
            Settings
          </Button>
          {statusValue === "draft" ? (
            <Tooltip title={isDirty ? "Save your changes first" : "Make the form live on the website"}>
              <Button
                icon={<GlobalOutlined />}
                loading={actionLoading === "publish"}
                disabled={isDirty || Boolean(actionLoading)}
                onClick={() => runLifecycleAction("publish")}
              >
                Publish
              </Button>
            </Tooltip>
          ) : null}
          {statusValue === "archived" ? (
            <Button
              icon={<RollbackOutlined />}
              loading={actionLoading === "unpublish"}
              disabled={Boolean(actionLoading)}
              onClick={() => runLifecycleAction("unpublish")}
            >
              Restore to draft
            </Button>
          ) : null}
          <Dropdown trigger={["click"]} menu={{ items: moreMenuItems, onClick: onMoreMenu }}>
            <Button icon={<MoreOutlined />} aria-label="More actions">More</Button>
          </Dropdown>
          <Button
            type="primary"
            icon={<SaveOutlined />}
            loading={saving}
            disabled={!isDirty}
            onClick={saveChanges}
          >
            Save
          </Button>
        </Space>
      )}
    >
      <div className={fbStyles.canvas}>
        {formMeta?.answers > 0 ? (
          <Typography.Paragraph type="secondary">
            {`This form has ${formMeta.answers} answer${formMeta.answers === 1 ? "" : "s"}. If you change a question's text, the answers already sent are shown and exported under the new text. For a different question, add a new one.`}
          </Typography.Paragraph>
        ) : null}
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={onSectionDragEnd}
        >
          <SortableContext
            items={sortedSections.map((section) => section.sectionId)}
            strategy={verticalListSortingStrategy}
          >
            {sortedSections.map((section, sectionIndex) => {
              const sectionQuestions = sortedQuestions.filter(
                (question) => question.sectionId === section.sectionId,
              );
              return (
                <SortableShell key={section.sectionId} id={section.sectionId}>
                  {({ attributes, listeners }) => (
                    <SectionBlock
                      section={section}
                      index={sectionIndex}
                      total={sortedSections.length}
                      dragHandle={{ ...attributes, ...listeners }}
                      questionCount={sectionQuestions.length}
                      onChange={(patch) => updateSection(section.sectionId, patch)}
                      onMove={(direction) => moveSection(section.sectionId, direction)}
                      onDelete={() => deleteSection(section.sectionId)}
                      onAddQuestion={(type) => addQuestion(section.sectionId, type)}
                    >
                      <DndContext
                        sensors={sensors}
                        collisionDetection={closestCenter}
                        onDragEnd={(event) => onQuestionDragEnd(section.sectionId, event)}
                      >
                        <SortableContext
                          items={sectionQuestions.map((question) => question.fieldKey)}
                          strategy={verticalListSortingStrategy}
                        >
                          {sectionQuestions.map((question, questionIndex) => (
                            <SortableShell key={question.fieldKey} id={question.fieldKey}>
                              {({ attributes: qAttributes, listeners: qListeners }) => (
                                <QuestionCard
                                  question={question}
                                  number={questionNumbers.get(question.fieldKey)}
                                  open={openQuestionKey === question.fieldKey}
                                  isFirst={questionIndex === 0}
                                  isLast={questionIndex === sectionQuestions.length - 1}
                                  sections={sortedSections}
                                  dragHandle={{ ...qAttributes, ...qListeners }}
                                  onToggle={() =>
                                    setOpenQuestionKey((current) =>
                                      current === question.fieldKey ? "" : question.fieldKey,
                                    )
                                  }
                                  onChange={(patch) => {
                                    const next = { ...patch };
                                    if (Object.prototype.hasOwnProperty.call(next, "fieldName")) {
                                      next.fieldName = normalizeFieldName(next.fieldName);
                                    }
                                    updateQuestion(question.fieldKey, next);
                                  }}
                                  onMove={(direction) => moveQuestion(question.fieldKey, direction)}
                                  onDuplicate={() => duplicateQuestion(question.fieldKey)}
                                  onDelete={() => deleteQuestion(question.fieldKey)}
                                  onAddOption={() => addOption(question.fieldKey)}
                                  onChangeOption={(optionIndex, patch, isKey) => {
                                    if (isKey) {
                                      const current = question.options?.[optionIndex]?.key;
                                      updateOption(question.fieldKey, optionIndex, {
                                        key: normalizeFieldName(patch.key) || current,
                                      });
                                    } else {
                                      updateOption(question.fieldKey, optionIndex, patch);
                                    }
                                  }}
                                  onRemoveOption={(optionIndex) => removeOption(question.fieldKey, optionIndex)}
                                />
                              )}
                            </SortableShell>
                          ))}
                        </SortableContext>
                      </DndContext>
                    </SectionBlock>
                  )}
                </SortableShell>
              );
            })}
          </SortableContext>
        </DndContext>

        <div className={fbStyles.canvasFoot}>
          <Button type="dashed" icon={<PlusOutlined />} onClick={addSection}>
            Add section
          </Button>
        </div>
      </div>

      <Drawer
        title="Form settings"
        placement="right"
        width={Math.min(
          520,
          typeof window !== "undefined" ? window.innerWidth * 0.9 : 520,
        )}
        open={editDrawerOpen}
        onClose={() => setEditDrawerOpen(false)}
        extra={(
          <Button type="primary" icon={<CheckOutlined />} onClick={() => setEditDrawerOpen(false)}>
            Done
          </Button>
        )}
      >
        <Space direction="vertical" size={16} style={{ width: "100%" }}>
          <Card size="small" title="Form Title">
            <Input
              value={formName}
              maxLength={120}
              placeholder="Form title"
              aria-label="Form title"
              aria-invalid={!formName.trim() || undefined}
              aria-describedby={formName.trim() ? undefined : "form-title-error"}
              status={formName.trim() ? undefined : "error"}
              onChange={(e) => setFormName(e.target.value)}
            />
            {formName.trim() ? null : (
              <Typography.Text id="form-title-error" type="danger" role="alert">
                Enter a form title
              </Typography.Text>
            )}
          </Card>

          <Card size="small" title="Submission Settings">
            <Space direction="vertical" size={12} style={{ width: "100%" }}>
              <List
                size="small"
                bordered
                split
                dataSource={[
                  { key: "submitLabel", label: "Submit Button Text" },
                  { key: "submitButtonAlignment", label: "Button Align" },
                ]}
                renderItem={(item) => (
                  <List.Item
                    actions={[
                      item.key === "submitLabel" ? (
                        <Input
                          key={item.key}
                          size="small"
                          value={submitLabel}
                          maxLength={60}
                          style={{ width: 220 }}
                          placeholder="Button Text"
                          onChange={(e) => setSubmitLabel(e.target.value)}
                        />
                      ) : (
                        <Select
                          key={item.key}
                          size="small"
                          style={{ width: 220 }}
                          value={submissionSettings?.submitButtonAlignment || "left"}
                          options={SUBMIT_BUTTON_ALIGNMENT_OPTIONS}
                          onChange={(value) =>
                            setSubmissionSettings((prev) => ({
                              ...normalizeSubmissionSettings(prev),
                              submitButtonAlignment: value,
                            }))
                          }
                        />
                      ),
                    ]}
                  >
                    <Typography.Text type="secondary">{item.label}</Typography.Text>
                  </List.Item>
                )}
              />
              <div>
                <Typography.Text type="secondary">Success message</Typography.Text>
                <Input.TextArea
                  rows={2}
                  value={successMessage}
                  maxLength={300}
                  placeholder={FORM_SUCCESS_MESSAGE_DEFAULT}
                  onChange={(e) => setSuccessMessage(e.target.value)}
                />
              </div>
              <List
                size="small"
                bordered
                split
                dataSource={SUBMISSION_SWITCH_FIELDS}
                renderItem={(item) => (
                  <List.Item
                    actions={[
                      <Switch
                        key={item.key}
                        checked={Boolean(submissionSettings?.[item.key])}
                        onChange={(checked) =>
                          setSubmissionSettings((prev) => ({
                            ...normalizeSubmissionSettings(prev),
                            [item.key]: checked,
                          }))
                        }
                      />,
                    ]}
                  >
                    <Typography.Text type="secondary">{item.label}</Typography.Text>
                  </List.Item>
                )}
              />
            </Space>
          </Card>

          <Card size="small" title="Captcha">
            <Space direction="vertical" size={12} style={{ width: "100%" }}>
              <List
                size="small"
                bordered
                split
                dataSource={[{ key: "captchaEnabled", label: "Ask visitors to prove they are not a robot (captcha)" }]}
                renderItem={(item) => (
                  <List.Item
                    actions={[
                      <Switch
                        key={item.key}
                        checked={Boolean(submissionSettings?.captchaEnabled)}
                        onChange={(checked) =>
                          setSubmissionSettings((prev) => ({
                            ...normalizeSubmissionSettings(prev),
                            captchaEnabled: checked,
                          }))
                        }
                      />,
                    ]}
                  >
                    <Typography.Text type="secondary">{item.label}</Typography.Text>
                  </List.Item>
                )}
              />

              {submissionSettings?.captchaEnabled ? (
                <Space direction="vertical" size={12} style={{ width: "100%" }}>
                  <List
                    size="small"
                    bordered
                    split
                    dataSource={[{ key: "captchaType", label: "Captcha Type" }]}
                    renderItem={(item) => (
                      <List.Item
                        actions={[
                          <Select
                            key={item.key}
                            size="small"
                            style={{ width: 220 }}
                            value={submissionSettings?.captchaType || "alphanumeric"}
                            options={CAPTCHA_TYPE_OPTIONS}
                            onChange={(value) =>
                              setSubmissionSettings((prev) => ({
                                ...normalizeSubmissionSettings(prev),
                                captchaType: value,
                              }))
                            }
                          />,
                        ]}
                      >
                        <Typography.Text type="secondary">{item.label}</Typography.Text>
                      </List.Item>
                    )}
                  />

                  {submissionSettings?.captchaType === "checkbox_v2" ? (
                    <Card size="small">
                      <Space direction="vertical" size={10} style={{ width: "100%" }}>
                        <Space direction="vertical" size={4} style={{ width: "100%" }}>
                          <Typography.Text type="secondary">Site Key</Typography.Text>
                          <Input
                            size="small"
                            value={submissionSettings?.recaptchaSiteKey || ""}
                            placeholder="Required"
                            onChange={(event) =>
                              setSubmissionSettings((prev) => ({
                                ...normalizeSubmissionSettings(prev),
                                recaptchaSiteKey: event?.target?.value ?? "",
                              }))
                            }
                          />
                        </Space>

                        <Space direction="vertical" size={4} style={{ width: "100%" }}>
                          <Typography.Text type="secondary">Secret Key</Typography.Text>
                          <Input.Password
                            size="small"
                            value={submissionSettings?.recaptchaSecretKey || ""}
                            placeholder="Required"
                            autoComplete="new-password"
                            onChange={(event) =>
                              setSubmissionSettings((prev) => ({
                                ...normalizeSubmissionSettings(prev),
                                recaptchaSecretKey: event?.target?.value ?? "",
                              }))
                            }
                          />
                        </Space>
                      </Space>
                    </Card>
                  ) : null}
                </Space>
              ) : null}
            </Space>
          </Card>

          <Card size="small" title="Colors">
            <List
              size="small"
              bordered
              split
              dataSource={FORM_COLOR_FIELDS}
              renderItem={(field) => (
                <List.Item
                  actions={[
                    <Select
                      key={field.key}
                      size="small"
                      value={normalizeOptionValue(styleSettings?.[field.key]) || undefined}
                      options={styleSettingsColorOptions}
                      placeholder="From theme (default)"
                      style={{ width: 180 }}
                      allowClear
                      onChange={(value) => setStyleColor(field.key, value)}
                    />,
                  ]}
                >
                  <Typography.Text type="secondary">{field.label}</Typography.Text>
                </List.Item>
              )}
            />
          </Card>
        </Space>
      </Drawer>

      <Modal
        title="Preview"
        open={previewOpen}
        width={820}
        onCancel={() => setPreviewOpen(false)}
        footer={(
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            Roughly how visitors see it. Nothing typed here is sent.
          </Typography.Text>
        )}
      >
        <FormPreview
          name={formName}
          sections={sortedSections}
          questions={sortedQuestions}
          submitLabel={submitLabel}
          submissionSettings={submissionSettings}
        />
      </Modal>
    </ThemeAdminCard>
  );
}

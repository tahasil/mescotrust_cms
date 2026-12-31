"use client";

/**
 * Building blocks of the Form Builder editor
 * (app/admin/(authenticated)/form-builder/[formId]/edit/page.js).
 *
 * A question shows as a one-line summary until it's clicked; only the open
 * question shows its fields. The everyday fields (question, type, help text,
 * answers, required, width) are always there; field name, section and answer
 * keys sit under "Advanced" because most people never need them.
 *
 * Everything here is presentational: the page owns the schema and passes the
 * handlers in.
 */

import { useState } from "react";
import {
  Button,
  Checkbox,
  Col,
  DatePicker,
  Dropdown,
  Input,
  Modal,
  Radio,
  Row,
  Segmented,
  Select,
  Switch,
  Tag,
  Tooltip,
  Upload,
} from "antd";
import {
  AlignLeftOutlined,
  ArrowDownOutlined,
  ArrowUpOutlined,
  CalendarOutlined,
  CheckCircleOutlined,
  CheckSquareOutlined,
  CopyOutlined,
  DeleteOutlined,
  DownOutlined,
  EyeInvisibleOutlined,
  FontSizeOutlined,
  HolderOutlined,
  LinkOutlined,
  MailOutlined,
  MinusOutlined,
  MoreOutlined,
  NumberOutlined,
  PaperClipOutlined,
  PhoneOutlined,
  PlusOutlined,
  UploadOutlined,
} from "@ant-design/icons";
import styles from "./FormBuilder.module.css";

export const QUESTION_TYPES = [
  { value: "short_text", label: "Short text", icon: <FontSizeOutlined /> },
  { value: "paragraph", label: "Paragraph", icon: <AlignLeftOutlined /> },
  { value: "email", label: "Email", icon: <MailOutlined /> },
  { value: "phone", label: "Mobile / Phone", icon: <PhoneOutlined /> },
  { value: "number", label: "Number", icon: <NumberOutlined /> },
  { value: "url", label: "Website link", icon: <LinkOutlined /> },
  { value: "date", label: "Date", icon: <CalendarOutlined /> },
  { value: "single_choice", label: "Single choice", icon: <CheckCircleOutlined /> },
  { value: "multiple_choice", label: "Multiple choice", icon: <CheckSquareOutlined /> },
  { value: "file", label: "File upload", icon: <PaperClipOutlined /> },
  { value: "hidden", label: "Hidden field", icon: <EyeInvisibleOutlined /> },
  { value: "divider", label: "Heading / divider", icon: <MinusOutlined /> },
];

const TYPE_BY_VALUE = new Map(QUESTION_TYPES.map((type) => [type.value, type]));
export const typeMeta = (value) => TYPE_BY_VALUE.get(value) || QUESTION_TYPES[0];

const CHOICE_TYPES = new Set(["single_choice", "multiple_choice"]);

// span is out of 4 columns on the website: 4 = the full row, 2 = half.
const WIDTH_OPTIONS = [
  { label: "Full", value: 4 },
  { label: "3/4", value: 3 },
  { label: "Half", value: 2 },
  { label: "1/4", value: 1 },
];
const WIDTH_WORDS = { 4: "Full width", 3: "3/4 width", 2: "Half width", 1: "1/4 width" };

const TYPE_SELECT_OPTIONS = QUESTION_TYPES.map((type) => ({
  value: type.value,
  label: (
    <span className={styles.typeOption}>
      <span className={styles.typeOptionIcon} aria-hidden="true">{type.icon}</span>
      {type.label}
    </span>
  ),
}));

/** Menu items for "Add question": pick the type first. */
export const ADD_QUESTION_MENU_ITEMS = QUESTION_TYPES.map((type) => ({
  key: type.value,
  icon: type.icon,
  label: type.label,
}));

export function FormStatusPill({ status }) {
  const tone = status === "published" ? "green" : status === "archived" ? "orange" : "default";
  const text = status === "published" ? "Published" : status === "archived" ? "Archived" : "Draft";
  return (
    <Tag color={tone} style={{ marginInlineEnd: 0, fontWeight: 500 }}>
      {text}
    </Tag>
  );
}

function confirmDelete(title, content, onOk) {
  Modal.confirm({ title, content, okText: "Delete", okType: "danger", autoFocusButton: "cancel", onOk });
}

/* ------------------------------------------------------------------------ */

export function SectionBlock({
  section,
  index,
  total,
  dragHandle,
  onChange,
  onMove,
  onDelete,
  onAddQuestion,
  questionCount,
  children,
}) {
  const menuItems = [
    { key: "up", icon: <ArrowUpOutlined />, label: "Move section up", disabled: index === 0 },
    { key: "down", icon: <ArrowDownOutlined />, label: "Move section down", disabled: index === total - 1 },
    { type: "divider" },
    { key: "delete", icon: <DeleteOutlined />, label: "Delete section", danger: true, disabled: total <= 1 },
  ];
  return (
    <section className={styles.section} aria-label={section.title || `Section ${index + 1}`}>
      <div className={styles.sectionHead}>
        {total > 1 ? (
          <Tooltip title="Drag to reorder sections">
            <button type="button" className={styles.handle} aria-label="Drag to reorder section" {...dragHandle}>
              <HolderOutlined />
            </button>
          </Tooltip>
        ) : null}
        <div className={styles.sectionTitleWrap}>
          <span className={styles.eyebrow}>Section {index + 1}</span>
          <Input
            variant="borderless"
            className={styles.sectionTitle}
            value={section.title}
            placeholder="Section title (optional)"
            aria-label={`Section ${index + 1} title`}
            onChange={(event) => onChange({ title: event.target.value })}
          />
        </div>
        <label className={styles.inlineSwitch}>
          <Switch
            size="small"
            checked={section.showTitle !== false}
            onChange={(checked) => onChange({ showTitle: checked })}
          />
          <span>Show title on form</span>
        </label>
        <Dropdown
          trigger={["click"]}
          menu={{
            items: menuItems,
            onClick: ({ key }) => {
              if (key === "up" || key === "down") onMove(key);
              if (key === "delete") {
                confirmDelete(
                  "Delete this section?",
                  questionCount
                    ? `Its ${questionCount} question${questionCount === 1 ? "" : "s"} will be deleted too.`
                    : undefined,
                  onDelete,
                );
              }
            },
          }}
        >
          <Button type="text" icon={<MoreOutlined />} aria-label="Section options" />
        </Dropdown>
      </div>
      <Input.TextArea
        variant="borderless"
        className={styles.sectionDescription}
        autoSize={{ minRows: 1, maxRows: 6 }}
        value={section.description}
        placeholder="Add a short introduction for this section (optional)"
        aria-label={`Section ${index + 1} description`}
        onChange={(event) => onChange({ description: event.target.value })}
      />

      <div className={styles.questionList}>
        {questionCount === 0 ? (
          <p className={styles.emptySection}>No questions in this section yet.</p>
        ) : (
          children
        )}
      </div>

      <Dropdown
        trigger={["click"]}
        menu={{ items: ADD_QUESTION_MENU_ITEMS, onClick: ({ key }) => onAddQuestion(key) }}
      >
        <Button icon={<PlusOutlined />} className={styles.addQuestion}>
          Add question <DownOutlined style={{ fontSize: 10 }} />
        </Button>
      </Dropdown>
    </section>
  );
}

/* ------------------------------------------------------------------------ */

export function QuestionCard({
  question,
  number,
  open,
  isFirst,
  isLast,
  sections,
  dragHandle,
  onToggle,
  onChange,
  onMove,
  onDuplicate,
  onDelete,
  onAddOption,
  onChangeOption,
  onRemoveOption,
}) {
  const [advancedOpen, setAdvancedOpen] = useState(false);
  // Index of an answer just added with Enter, so the cursor moves into it.
  const [focusAnswer, setFocusAnswer] = useState(-1);
  const meta = typeMeta(question.type);
  const isDivider = question.type === "divider";
  const isChoice = CHOICE_TYPES.has(question.type);
  const span = Number(question.span) || 4;
  const bodyId = `q-body-${question.fieldKey}`;

  const summaryBits = [meta.label];
  if (!isDivider) {
    if (question.required) summaryBits.push("Required");
    if (span !== 4) summaryBits.push(WIDTH_WORDS[span]);
    if (isChoice) summaryBits.push(`${(question.options || []).length} answers`);
  }

  const menuItems = [
    { key: "duplicate", icon: <CopyOutlined />, label: "Duplicate" },
    { key: "up", icon: <ArrowUpOutlined />, label: "Move up", disabled: isFirst },
    { key: "down", icon: <ArrowDownOutlined />, label: "Move down", disabled: isLast },
    { type: "divider" },
    { key: "delete", icon: <DeleteOutlined />, label: "Delete question", danger: true },
  ];

  return (
    <div className={styles.question} data-open={open ? "true" : "false"}>
      <div className={styles.questionHead}>
        <Tooltip title="Drag to reorder">
          <button type="button" className={styles.handle} aria-label="Drag to reorder question" {...dragHandle}>
            <HolderOutlined />
          </button>
        </Tooltip>
        <button
          type="button"
          className={styles.summary}
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={onToggle}
        >
          <span className={styles.typeIcon} aria-hidden="true">{meta.icon}</span>
          <span className={styles.summaryText}>
            <span className={styles.questionLabel}>
              {number ? <><span className={styles.questionNumber}>{number}.</span>{" "}</> : null}
              {question.label || "Untitled question"}
              {question.required && !isDivider ? <span className={styles.requiredMark} aria-hidden="true"> *</span> : null}
            </span>
            <span className={styles.questionMeta}>{summaryBits.join(" · ")}</span>
          </span>
        </button>
        <Dropdown
          trigger={["click"]}
          menu={{
            items: menuItems,
            onClick: ({ key }) => {
              if (key === "duplicate") onDuplicate();
              if (key === "up" || key === "down") onMove(key);
              if (key === "delete") confirmDelete("Delete this question?", undefined, onDelete);
            },
          }}
        >
          <Button type="text" icon={<MoreOutlined />} aria-label="Question options" />
        </Dropdown>
      </div>

      {open ? (
        <div className={styles.questionBody} id={bodyId}>
          <div className={styles.mainRow}>
            <label className={styles.field}>
              <span className={styles.fieldLabel}>{isDivider ? "Heading" : "Question"}</span>
              <Input
                size="large"
                value={question.label}
                placeholder={isDivider ? "Heading text" : "What do you want to ask?"}
                onChange={(event) => onChange({ label: event.target.value })}
              />
            </label>
            <label className={styles.field}>
              <span className={styles.fieldLabel}>Type</span>
              <Select
                size="large"
                value={question.type}
                options={TYPE_SELECT_OPTIONS}
                onChange={(value) => onChange({ type: value })}
                popupMatchSelectWidth={false}
              />
            </label>
          </div>

          <label className={styles.field}>
            <span className={styles.fieldLabel}>Help text</span>
            <Input.TextArea
              autoSize={{ minRows: 1, maxRows: 6 }}
              value={question.description}
              placeholder="Shown under the question (optional)"
              onChange={(event) => onChange({ description: event.target.value })}
            />
          </label>

          {isChoice ? (
            <div className={styles.field}>
              <span className={styles.fieldLabel}>Answers</span>
              <ul className={styles.options}>
                {(question.options || []).map((option, optionIndex) => (
                  <li key={optionIndex} className={styles.optionRow}>
                    <span
                      className={question.type === "single_choice" ? styles.glyphRadio : styles.glyphCheck}
                      aria-hidden="true"
                    />
                    <Input
                      value={option.label}
                      placeholder={`Answer ${optionIndex + 1}`}
                      aria-label={`Answer ${optionIndex + 1}`}
                      autoFocus={optionIndex === focusAnswer}
                      onChange={(event) => onChangeOption(optionIndex, { label: event.target.value })}
                      onPressEnter={() => {
                        setFocusAnswer((question.options || []).length);
                        onAddOption();
                      }}
                    />
                    <Tooltip title="Remove answer">
                      <Button
                        type="text"
                        icon={<DeleteOutlined />}
                        aria-label={`Remove answer ${optionIndex + 1}`}
                        disabled={(question.options || []).length <= 1}
                        onClick={() => onRemoveOption(optionIndex)}
                      />
                    </Tooltip>
                  </li>
                ))}
              </ul>
              <div>
                <Button
                  type="link"
                  icon={<PlusOutlined />}
                  className={styles.addOption}
                  onClick={() => {
                    setFocusAnswer((question.options || []).length);
                    onAddOption();
                  }}
                >
                  Add answer
                </Button>
              </div>
            </div>
          ) : null}

          <div className={styles.questionFoot}>
            {!isDivider ? (
              <>
                <label className={styles.inlineSwitch}>
                  <Switch
                    size="small"
                    checked={Boolean(question.required)}
                    onChange={(checked) => onChange({ required: checked })}
                  />
                  <span>Required</span>
                </label>
                <div className={styles.widthControl}>
                  <span className={styles.footLabel} id={`${bodyId}-width`}>Width</span>
                  <Segmented
                    size="small"
                    options={WIDTH_OPTIONS}
                    value={span}
                    aria-labelledby={`${bodyId}-width`}
                    onChange={(value) => onChange({ span: value })}
                  />
                </div>
              </>
            ) : (
              <span className={styles.footHint}>A heading and line between questions. Visitors don&apos;t answer it.</span>
            )}
            <Button
              type="text"
              size="small"
              className={styles.advancedToggle}
              aria-expanded={advancedOpen}
              onClick={() => setAdvancedOpen((value) => !value)}
            >
              Advanced <DownOutlined rotate={advancedOpen ? 180 : 0} style={{ fontSize: 10 }} />
            </Button>
          </div>

          {advancedOpen ? (
            <div className={styles.advanced}>
              {!isDivider ? (
                <label className={styles.field}>
                  <span className={styles.fieldLabel}>Field name</span>
                  <Input
                    value={question.fieldName}
                    onChange={(event) => onChange({ fieldName: event.target.value })}
                  />
                  <span className={styles.fieldHint}>
                    The name the answers are stored under. Lowercase letters, numbers and underscores. Usually left as it is.
                  </span>
                </label>
              ) : null}
              {sections.length > 1 ? (
                <label className={styles.field}>
                  <span className={styles.fieldLabel}>Section</span>
                  <Select
                    value={question.sectionId}
                    options={sections.map((item, idx) => ({
                      value: item.sectionId,
                      label: item.title || `Section ${idx + 1}`,
                    }))}
                    onChange={(value) => onChange({ sectionId: value })}
                  />
                </label>
              ) : null}
              {isChoice ? (
                <div className={styles.field}>
                  <span className={styles.fieldLabel}>Answer keys</span>
                  <span className={styles.fieldHint}>Saved with each submission instead of the answer text. Usually left as they are.</span>
                  <ul className={styles.options}>
                    {(question.options || []).map((option, optionIndex) => (
                      <li key={optionIndex} className={styles.keyRow}>
                        <span className={styles.keyFor}>{option.label || `Answer ${optionIndex + 1}`}</span>
                        <Input
                          value={option.key}
                          placeholder="answer_key"
                          aria-label={`Key for ${option.label || `answer ${optionIndex + 1}`}`}
                          onChange={(event) => onChangeOption(optionIndex, { key: event.target.value }, true)}
                        />
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {isDivider && sections.length <= 1 ? (
                <span className={styles.fieldHint}>Nothing else to set for a heading.</span>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------------ */

function PreviewControl({ question }) {
  const options = (question.options || []).map((option) => ({ label: option.label, value: option.key }));
  switch (question.type) {
    case "paragraph":
      return <Input.TextArea rows={3} placeholder={question.label} />;
    case "date":
      return <DatePicker style={{ width: "100%" }} />;
    case "single_choice":
      return <Radio.Group options={options} />;
    case "multiple_choice":
      return <Checkbox.Group options={options} />;
    case "file":
      return (
        <Upload beforeUpload={() => false} showUploadList={false}>
          <Button icon={<UploadOutlined />}>Upload file</Button>
        </Upload>
      );
    default:
      return <Input placeholder={question.label} type={question.type === "email" ? "email" : "text"} />;
  }
}

/**
 * Roughly what visitors see: the same widths, required marks, help text and
 * button. Typing here goes nowhere; it isn't connected to anything.
 */
export function FormPreview({ name, sections, questions, submitLabel, submissionSettings }) {
  const alignment = String(submissionSettings?.submitButtonAlignment || "left").toLowerCase();
  const justify = alignment === "center" ? "center" : alignment === "right" ? "flex-end" : "flex-start";
  return (
    <div className={styles.preview}>
      <h2 className={styles.previewTitle}>{name || "Untitled form"}</h2>
      {sections.map((section) => {
        const sectionQuestions = questions.filter(
          (question) => question.sectionId === section.sectionId && question.type !== "hidden",
        );
        return (
          <div key={section.sectionId} className={styles.previewSection}>
            {section.showTitle !== false && section.title ? <h3>{section.title}</h3> : null}
            {section.description ? <p className={styles.previewIntro}>{section.description}</p> : null}
            <Row gutter={[20, 16]}>
              {sectionQuestions.map((question) => (
                <Col key={question.fieldKey} xs={24} md={question.type === "divider" ? 24 : (Number(question.span) || 4) * 6}>
                  {question.type === "divider" ? (
                    <div className={styles.previewDivider}>{question.label}</div>
                  ) : (
                    <div className={styles.previewField}>
                      <span className={styles.previewLabel}>
                        {question.required ? <span className={styles.requiredMark}>* </span> : null}
                        {question.label || "Untitled question"}
                      </span>
                      <PreviewControl question={question} />
                      {question.description ? <span className={styles.fieldHint}>{question.description}</span> : null}
                    </div>
                  )}
                </Col>
              ))}
            </Row>
          </div>
        );
      })}
      {submissionSettings?.captchaEnabled ? (
        <div className={styles.previewCaptcha}>A captcha appears here on the website.</div>
      ) : null}
      <div style={{ display: "flex", justifyContent: justify }}>
        <Button
          type="primary"
          shape="round"
          size="large"
          block={alignment === "full-width"}
          style={{ fontWeight: 700 }}
        >
          {submitLabel || "Submit"}
        </Button>
      </div>
    </div>
  );
}

"use client";

/**
 * One way to show a failed save in admin editors.
 *
 * Every failure gets a short antd `message.error` toast AND a dismissible
 * Alert that stays at the top of the editor until the next successful save.
 * Validation failures also scroll to (and reveal) the first field to fix.
 *
 *   const feedback = useSaveFeedback({ form, revealField });
 *   ...
 *   <Form form={form} scrollToFirstError onFinishFailed={feedback.onFinishFailed}>
 *   {feedback.alert}                       // render near the top of the editor
 *   ...
 *   try {
 *     const res = await fetch(...);
 *     if (!res.ok) return feedback.failFromResponse(res, "Could not save the event");
 *     feedback.clear();
 *   } catch (err) {
 *     if (err?.errorFields) return feedback.onFinishFailed(err);   // from validateFields()
 *     feedback.failFromException(err, "Could not save the event");
 *   }
 *
 * `revealField(namePath)` is optional: use it to open the collapsed section,
 * tab or modal that holds a field before it is scrolled into view. Or pass
 * `containerRef` (a ref to the element around the form) and any collapsed
 * antd Collapse panel holding the first error is opened automatically.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, message } from "antd";

const STATUS_HINTS = {
  400: "The server could not accept these changes",
  401: "Your session has expired. Please sign in again",
  403: "You do not have permission to make this change",
  404: "This item no longer exists",
  408: "The server took too long to respond",
  409: "Someone else changed this item. Reload and try again",
  413: "The data is too large for the server upload limit",
  429: "Too many requests. Wait a moment and try again",
  500: "The server hit an error while saving",
  502: "The server could not be reached",
  503: "The server is temporarily unavailable",
  504: "The server took too long to respond",
};

/** Human text for an HTTP status, e.g. "Your session has expired (HTTP 401)". */
export function describeHttpStatus(status, fallback = "Request failed") {
  const code = Number(status) || 0;
  const hint = STATUS_HINTS[code] || (code >= 500 ? STATUS_HINTS[500] : fallback);
  return code ? `${hint} (HTTP ${code}).` : `${hint}.`;
}

/**
 * Read the error text from a failed fetch Response. Uses the API's
 * `{ error }` / `{ message }` when it sent JSON, otherwise describes the
 * HTTP status (so an HTML error page from a proxy is still explained).
 */
export async function readApiError(res, fallback = "Save failed") {
  let data = null;
  try {
    const text = await res.text();
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  const apiText =
    data && typeof data === "object"
      ? String(data.error || data.message || "").trim()
      : "";
  if (apiText) return apiText;
  return describeHttpStatus(res?.status, fallback);
}

/** Text for a thrown fetch / network / timeout error. */
export function describeRequestError(err, fallback = "Save failed") {
  if (!err) return fallback;
  if (err.name === "AbortError" || err.name === "TimeoutError") {
    return "The request timed out before the server answered. Check your connection and try again.";
  }
  // fetch() rejects with a TypeError when the network or server is unreachable.
  if (err instanceof TypeError && /fetch|network|load failed/i.test(err.message || "")) {
    return "Could not reach the server. Check your internet connection and try again.";
  }
  return String(err.message || "").trim() || fallback;
}

function fieldLabel(field) {
  const name = Array.isArray(field?.name) ? field.name.join(".") : String(field?.name ?? "");
  return name;
}

/**
 * Open every collapsed antd Collapse panel that contains `element`.
 * Returns true when at least one panel had to be opened.
 */
export function openCollapsedPanels(element) {
  let opened = false;
  let panel = element?.closest?.(".ant-collapse-item");
  while (panel) {
    if (!panel.classList.contains("ant-collapse-item-active")) {
      const header = Array.from(panel.children).find((el) =>
        el.classList?.contains("ant-collapse-header"),
      );
      header?.click();
      opened = true;
    }
    panel = panel.parentElement?.closest?.(".ant-collapse-item");
  }
  return opened;
}

/**
 * Scroll to the first invalid field. The section that holds it is opened
 * first, either by `revealField(namePath)` (return true if you opened
 * something) or, when `container` is given, by finding the first field
 * marked as an error inside it and expanding any collapsed panel around it.
 */
export function scrollToFirstError(form, errorFields, revealField, container) {
  const first = Array.isArray(errorFields) ? errorFields[0] : null;
  if (!first || !form) return;
  const doScroll = () => {
    try {
      form.scrollToField(first.name, { behavior: "smooth", block: "center", focus: true });
    } catch {
      /* field not mounted */
    }
  };
  const revealed = revealField ? revealField(first.name) : false;
  if (revealed) {
    // Give a section/modal that was just opened time to render and animate.
    setTimeout(doScroll, 320);
    return;
  }
  const root = container && "current" in container ? container.current : container;
  if (!root) {
    doScroll();
    return;
  }
  // Error classes are applied on the next render, so look after a tick.
  setTimeout(() => {
    const errorItem = root.querySelector?.(".ant-form-item-has-error");
    if (errorItem && openCollapsedPanels(errorItem)) setTimeout(doScroll, 320);
    else doScroll();
  }, 0);
}

/**
 * Says what's wrong with the first refused field in `container`, opens the closed groups around it and goes there.
 * For windows and panels: "Please fill in all required fields" was all they said, with the field in a closed group.
 */
export function showFirstError(container) {
  // The errors are on the page one render after validateFields() has refused.
  setTimeout(() => {
    const item = container?.querySelector?.(".ant-form-item-has-error");
    if (!item) return;
    const label = item.querySelector(".ant-form-item-label label")?.textContent.trim();
    const text = item.querySelector(".ant-form-item-explain-error")?.textContent.trim() || "Check this field";
    message.error(label && !text.toLowerCase().includes(label.toLowerCase()) ? `${label}: ${text}` : text, 6);
    const opened = openCollapsedPanels(item);
    setTimeout(() => item.scrollIntoView({ behavior: "smooth", block: "center" }), opened ? 320 : 0);
  }, 100);
}

export function SaveErrorAlert({ error, onClose, style }) {
  if (!error) return null;
  return (
    <Alert
      type="error"
      showIcon
      closable
      onClose={onClose}
      message={error.title || "Save failed"}
      description={
        Array.isArray(error.items) && error.items.length > 0 ? (
          <>
            {error.detail ? <div>{error.detail}</div> : null}
            <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
              {error.items.map((item, i) => (
                <li key={`${item}-${i}`}>{item}</li>
              ))}
            </ul>
          </>
        ) : (
          error.detail
        )
      }
      style={{ marginBottom: 16, ...style }}
    />
  );
}

function notSavedYet(fields) {
  return {
    title: "Not saved yet",
    detail:
      fields.length === 1
        ? "1 field needs fixing before this can be saved."
        : `${fields.length} fields need fixing before this can be saved.`,
    items: fields.map((field) => field.text),
    fields,
  };
}

/** A field that isn't on the page (its group was closed) or is still being checked counts as wrong. */
function stillWrong(form, fields) {
  const onPage = new Map(form.getFieldsError().map((entry) => [entry.name.join("."), entry.errors]));
  return fields.filter(({ name }) => {
    const errors = onPage.get([].concat(name).join("."));
    return !errors || errors.length > 0 || form.isFieldValidating(name);
  });
}

/** The field a server refusal is about, when it's one that is on the page. */
function refusedField(form, text) {
  const field = /slug already exists/i.test(text) ? "slug" : null;
  return field && form.getFieldsError().some((entry) => entry.name.join(".") === field) ? field : null;
}

export function useSaveFeedback({ form, revealField, labels, containerRef } = {}) {
  const [error, setError] = useState(null);
  const alertRef = useRef(null);
  const revealRef = useRef(revealField);
  revealRef.current = revealField;
  const labelsRef = useRef(labels);
  labelsRef.current = labels;

  const clear = useCallback(() => setError(null), []);

  // Each field put right leaves the list, and the box goes with the last one. It used to stay until the next save.
  const listed = error?.fields;
  useEffect(() => {
    if (!form || !listed?.length) return undefined;
    const timer = setInterval(() => {
      const left = stillWrong(form, listed);
      if (left.length < listed.length) setError(left.length ? notSavedYet(left) : null);
    }, 400);
    return () => clearInterval(timer);
  }, [form, listed]);

  const showAlert = useCallback((next, { scroll = true } = {}) => {
    setError(next);
    if (scroll) {
      setTimeout(() => {
        alertRef.current?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
      }, 0);
    }
  }, []);

  const fail = useCallback(
    (detail, title = "Save failed") => {
      const text = String(detail || "").trim() || "Something went wrong.";
      message.error(text, 6);
      showAlert({ title, detail: text });
    },
    [showAlert],
  );

  const failFromResponse = useCallback(
    async (res, fallback = "Save failed", title) => {
      const text = await readApiError(res, fallback);
      const field = form ? refusedField(form, text) : null;
      if (field) {
        // "Already exists" from the server belongs at the field, not only at the top of the editor.
        form.setFields([{ name: field, errors: [text] }]);
        message.error(text, 6);
        showAlert({ title: title || fallback, detail: text, fields: [{ name: field, text }] }, { scroll: false });
        scrollToFirstError(form, [{ name: field, errors: [text] }], revealRef.current, containerRef);
        return text;
      }
      fail(text, title || fallback);
      return text;
    },
    [fail, form, showAlert, containerRef],
  );

  const failFromException = useCallback(
    (err, fallback = "Save failed", title) => {
      const text = describeRequestError(err, fallback);
      fail(text, title || fallback);
      return text;
    },
    [fail],
  );

  const onFinishFailed = useCallback(
    (info) => {
      const errorFields = Array.isArray(info?.errorFields) ? info.errorFields : [];
      if (errorFields.length === 0) return;
      const names = labelsRef.current || {};
      const next = notSavedYet(
        errorFields.map((f) => {
          const label = names[fieldLabel(f)] || "";
          const msg = Array.isArray(f.errors) && f.errors[0] ? f.errors[0] : "Check this field";
          return { name: f.name, text: label ? `${label}: ${msg}` : msg };
        }),
      );
      message.error(next.detail, 5);
      showAlert(next, { scroll: false });
      scrollToFirstError(form, errorFields, revealRef.current, containerRef);
    },
    [form, showAlert, containerRef],
  );

  const alert = useMemo(
    () =>
      error ? (
        <div ref={alertRef}>
          <SaveErrorAlert error={error} onClose={clear} />
        </div>
      ) : null,
    [error, clear],
  );

  return {
    error,
    alert,
    clear,
    fail,
    failFromResponse,
    failFromException,
    onFinishFailed,
  };
}

export default useSaveFeedback;

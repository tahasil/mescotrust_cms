"use client";

/**
 * Warn before leaving an admin editor with unsaved changes.
 *
 * The App Router has no route-change events, so this covers the ways out of
 * a page by hand:
 *   1. Reload / close tab / typed URL -> native `beforeunload` prompt.
 *   2. Clicking any in-app <a> or next/link -> a capture-phase click guard
 *      that runs before Next's own Link handler and asks with an antd confirm.
 *   3. Browser Back -> while the editor is dirty one extra history entry (same
 *      URL) sits on top; popping it asks before really going back.
 *
 * Usage:
 *   const [dirty, setDirty] = useState(false);
 *   const guard = useUnsavedChangesGuard(dirty);
 *   <Form onValuesChange={() => setDirty(true)} ...>
 *   // after a successful save:    setDirty(false);
 *   // after a successful create:  guard.leave(`/admin/x/${id}`)  (no prompt)
 *
 * Returns { leave(href, { replace }), confirmLeave(): Promise<boolean> }.
 * Add `data-skip-unsaved-guard` to an <a> that should never prompt.
 * See `dirtyOnInteraction` below for forms without `onValuesChange`.
 */

import { useCallback, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "antd";

const GUARD_STATE_KEY = "__unsavedChangesGuard";
const DEFAULT_TITLE = "Leave without saving?";
const DEFAULT_CONTENT =
  "You have changes that have not been saved. If you leave this page now, they will be lost.";

function isGuardEntry(state) {
  return Boolean(state && state[GUARD_STATE_KEY]);
}

function currentAddress() {
  return `${window.location.pathname}${window.location.search}`;
}

function pushGuardEntry() {
  // No URL argument: same address. Next's patched pushState copies its own
  // router state onto the entry, so Back/Forward stays a soft navigation.
  window.history.pushState({ [GUARD_STATE_KEY]: true }, "");
}

function shouldIgnoreClick(event, anchor) {
  if (event.defaultPrevented) return true;
  if (event.button !== 0) return true;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return true;
  const target = (anchor.getAttribute("target") || "").toLowerCase();
  if (target && target !== "_self") return true;
  if (anchor.hasAttribute("download")) return true;
  if (anchor.hasAttribute("data-skip-unsaved-guard")) return true;
  const rawHref = anchor.getAttribute("href");
  if (!rawHref || rawHref.startsWith("#")) return true;
  if (/^(mailto|tel|javascript|sms):/i.test(rawHref)) return true;

  let url;
  try {
    url = new URL(anchor.href, window.location.href);
  } catch {
    return true;
  }
  // Leaving the site is covered by the native beforeunload prompt.
  if (url.origin !== window.location.origin) return true;
  // Same page, only the hash changes.
  if (
    url.pathname === window.location.pathname &&
    url.search === window.location.search
  ) {
    return true;
  }
  return false;
}

const DIRTY_CLICK_SELECTOR = [
  ".ant-select-item-option",
  ".ant-switch",
  ".ant-checkbox-wrapper",
  ".ant-radio-wrapper",
  ".ant-segmented-item",
  ".ant-picker-cell",
  ".ant-picker-ok",
  ".ant-color-picker-presets-color",
  ".ant-btn-dashed",
  ".ant-btn-dangerous",
  "[data-marks-dirty]",
].join(",");

/**
 * Props for a wrapper <div> around a form you can't hook `onValuesChange`
 * into (e.g. a site component EditForm with its own internal Form). Typing,
 * picking an option, toggling a switch, adding/removing a row all count as
 * an edit. React events bubble through portals, so dropdowns are covered.
 *
 *   <div {...dirtyOnInteraction(() => setDirty(true))}> <EditForm /> </div>
 *
 * `markDirty` runs just after the event, never during it. Called at once, its setState redrew the panel
 * between the key press and the field's own onChange, React put the old text back, and the first key (or
 * the whole first paste) was lost.
 */
export function dirtyOnInteraction(markDirty) {
  const markAfterEvent = () => setTimeout(markDirty, 0);
  return {
    onInputCapture: markAfterEvent,
    onChangeCapture: markAfterEvent,
    onClickCapture: (event) => {
      if (event.target?.closest?.(DIRTY_CLICK_SELECTOR)) markAfterEvent();
    },
  };
}

export function useUnsavedChangesGuard(isDirty, options = {}) {
  const router = useRouter();
  const bypassRef = useRef(false);
  const dirtyRef = useRef(false);
  const ignoreNextPopRef = useRef(false);
  const confirmOpenRef = useRef(false);
  // Address of this editor, so a Back that already left the page is ignored.
  const pageAddressRef = useRef(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;
  dirtyRef.current = Boolean(isDirty) && !bypassRef.current;

  const confirmLeave = useCallback(() => {
    if (!dirtyRef.current) return Promise.resolve(true);
    if (confirmOpenRef.current) return Promise.resolve(false);
    confirmOpenRef.current = true;
    return new Promise((resolve) => {
      Modal.confirm({
        title: optionsRef.current.title || DEFAULT_TITLE,
        content: optionsRef.current.content || DEFAULT_CONTENT,
        okText: "Leave without saving",
        okButtonProps: { danger: true },
        cancelText: "Stay on this page",
        autoFocusButton: "cancel",
        onOk: () => {
          confirmOpenRef.current = false;
          resolve(true);
        },
        onCancel: () => {
          confirmOpenRef.current = false;
          resolve(false);
        },
      });
    });
  }, []);

  /** Navigate without asking (e.g. right after a successful create). */
  const leave = useCallback(
    (href, { replace = false } = {}) => {
      bypassRef.current = true;
      dirtyRef.current = false;
      // Replace our extra Back entry instead of stacking a page on top of it.
      if (replace || isGuardEntry(window.history.state)) {
        router.replace(href);
      } else {
        router.push(href);
      }
    },
    [router],
  );

  // 1. Reload / close / external navigation.
  useEffect(() => {
    if (!isDirty) return undefined;
    const onBeforeUnload = (event) => {
      if (!dirtyRef.current) return undefined;
      event.preventDefault();
      // Chrome and older browsers need returnValue set to show the prompt.
      event.returnValue = "";
      return "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDirty]);

  // 2. In-app links (sidebar, back arrows, next/link anywhere on the page).
  useEffect(() => {
    if (!isDirty) return undefined;
    const onClickCapture = (event) => {
      if (!dirtyRef.current) return;
      const anchor = event.target?.closest?.("a[href]");
      if (!anchor || shouldIgnoreClick(event, anchor)) return;
      // Stop Next's Link handler and the browser default before they run.
      event.preventDefault();
      event.stopPropagation();
      const url = new URL(anchor.href, window.location.href);
      const href = `${url.pathname}${url.search}${url.hash}`;
      confirmLeave().then((ok) => {
        if (ok) leave(href);
      });
    };
    document.addEventListener("click", onClickCapture, true);
    return () => document.removeEventListener("click", onClickCapture, true);
  }, [isDirty, confirmLeave, leave]);

  // 3a. Browser Back: one permanent listener, so the "ignore" flag below is
  // always consumed even while the editor is clean.
  useEffect(() => {
    const onPopState = () => {
      if (ignoreNextPopRef.current) {
        ignoreNextPopRef.current = false;
        // Edited again while our own Back was in flight: re-arm the guard.
        if (dirtyRef.current && !isGuardEntry(window.history.state)) pushGuardEntry();
        return;
      }
      if (!dirtyRef.current) return;
      // Only ask when Back landed on this editor's own (real) entry. If it
      // already went to another page there is nothing left to stop.
      if (pageAddressRef.current && currentAddress() !== pageAddressRef.current) return;
      // We are back on the real entry for this page. Ask before going further.
      confirmLeave().then((ok) => {
        if (ok) {
          bypassRef.current = true;
          dirtyRef.current = false;
          window.history.back();
        } else {
          pushGuardEntry();
        }
      });
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [confirmLeave]);

  // 3b. Add the extra entry when the editor turns dirty, and take it off
  // again when it turns clean (saved) so one Back press leaves as normal.
  useEffect(() => {
    if (bypassRef.current) return;
    const onGuardEntry = isGuardEntry(window.history.state);
    if (isDirty) pageAddressRef.current = currentAddress();
    if (isDirty && !onGuardEntry) {
      pushGuardEntry();
    } else if (!isDirty && onGuardEntry && !ignoreNextPopRef.current) {
      ignoreNextPopRef.current = true;
      window.history.back();
    }
  }, [isDirty]);

  return { leave, confirmLeave };
}

export default useUnsavedChangesGuard;

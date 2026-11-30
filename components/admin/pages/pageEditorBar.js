"use client";

/**
 * Small pieces shared by the New page and Edit page screens: the status pill,
 * the "Unsaved changes / All changes saved" line and the Ctrl+S / Cmd+S
 * shortcut.
 */

import { useEffect, useRef } from "react";
import { Tag, message } from "antd";

/** Class put on the Page Settings modal, the one dialog Ctrl+S works in. */
export const PAGE_SETTINGS_MODAL_CLASS = "page-settings-modal";

export function PageStatusPill({ status }) {
  const published = status === "published";
  return (
    <Tag color={published ? "green" : "default"} style={{ marginInlineEnd: 0, fontWeight: 500 }}>
      {published ? "Published" : "Draft"}
    </Tag>
  );
}

/** `neverSaved`: a new page that doesn't exist yet. */
export function SaveStateText({ unsaved, neverSaved = false }) {
  let text = "All changes saved";
  let color = "#389e0d";
  if (unsaved) {
    text = "Unsaved changes";
    color = "#d46b08";
  } else if (neverSaved) {
    text = "Not saved yet";
    color = "#8c8c8c";
  }
  return (
    <span role="status" aria-live="polite" style={{ fontSize: 12, fontWeight: 500, color }}>
      {text}
    </span>
  );
}

function isShown(el) {
  return Boolean(el) && window.getComputedStyle(el).display !== "none";
}

/** True when a dialog other than Page Settings (or the block editor) is open. */
function otherDialogOpen() {
  const wraps = document.querySelectorAll(".ant-modal-wrap");
  for (const wrap of wraps) {
    if (wrap.classList.contains(PAGE_SETTINGS_MODAL_CLASS)) continue;
    if (isShown(wrap)) return true;
  }
  return false;
}

function blockEditorOpen() {
  return Boolean(document.querySelector(".ant-drawer.ant-drawer-open"));
}

/**
 * Ctrl+S / Cmd+S runs `onSave`. Ignored while another dialog is open (the
 * Publish confirm, the media library, Add Component). While the block editor
 * panel is open it asks the person to apply those changes first, because
 * saving then would leave them out. Pass `drawerBlocks: false` where a drawer
 * edits the page's own state directly (the Form Builder's Settings panel).
 */
export function usePageSaveShortcut(onSave, { disabled = false, drawerBlocks = true } = {}) {
  const saveRef = useRef(onSave);
  saveRef.current = onSave;
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;
  const drawerBlocksRef = useRef(drawerBlocks);
  drawerBlocksRef.current = drawerBlocks;

  useEffect(() => {
    const onKeyDown = (event) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
      if (String(event.key || "").toLowerCase() !== "s") return;
      // Never open the browser's own "Save page" dialog in the editor.
      event.preventDefault();
      if (event.repeat || disabledRef.current) return;
      if (otherDialogOpen()) return;
      if (drawerBlocksRef.current && blockEditorOpen()) {
        message.info("Apply or close the block editor first, then save the page.");
        return;
      }
      saveRef.current?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}

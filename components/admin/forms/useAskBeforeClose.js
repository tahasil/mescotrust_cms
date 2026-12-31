"use client";

import { useEffect, useRef } from "react";
import { Modal } from "antd";
import { dirtyOnInteraction } from "./useUnsavedChangesGuard";

/**
 * Asks before a pop-up or side panel is closed with something typed in it.
 * Esc, the X, Cancel and a click outside all used to throw the text away.
 * (Leaving a whole page is `useUnsavedChangesGuard`.)
 *
 *   const ask = useAskBeforeClose(open);
 *   <Modal open={open} onCancel={ask.before(onClose)}>
 *     <div {...ask.watch}> <Form ... /> </div>
 *   </Modal>
 *
 * After a successful save call `onClose` itself, not `ask.before(onClose)`. A window that stays open
 * after saving calls `ask.saved()`.
 */
export function useAskBeforeClose(open) {
  const editedRef = useRef(false);
  const watchRef = useRef(null);
  if (!watchRef.current) {
    watchRef.current = dirtyOnInteraction(() => {
      editedRef.current = true;
    });
  }

  useEffect(() => {
    if (open) editedRef.current = false;
  }, [open]);

  const before = (close) => () => {
    if (!editedRef.current) {
      close();
      return;
    }
    Modal.confirm({
      title: "Close without saving?",
      content: "You have changes that have not been saved. If you close this now, they will be lost.",
      okText: "Close without saving",
      okButtonProps: { danger: true },
      cancelText: "Keep editing",
      autoFocusButton: "cancel",
      onOk: () => {
        editedRef.current = false;
        close();
      },
    });
  };

  const saved = () => {
    editedRef.current = false;
  };

  return { watch: watchRef.current, before, saved };
}

export default useAskBeforeClose;

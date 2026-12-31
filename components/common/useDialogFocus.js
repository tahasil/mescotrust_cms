import { useEffect } from "react";

const STOPS = "a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex='0']";

/**
 * Where the keyboard goes when something opens over the page and closes again. It moves into the panel
 * (give the panel tabIndex={-1}), stays there when the panel is modal, and returns to whatever opened it.
 * Without this it was left at the top of the page.
 */
export function useDialogFocus(open, panelRef, { moveIn = true, modal = true } = {}) {
  useEffect(() => {
    if (!open) return undefined;
    const openedFrom = document.activeElement;
    if (moveIn) panelRef.current?.focus({ preventScroll: true });

    const onKeyDown = (event) => {
      const panel = panelRef.current;
      if (!modal || event.key !== "Tab" || !panel) return;
      const stops = [...panel.querySelectorAll(STOPS)].filter((e) => e.tabIndex >= 0 && e.getClientRects().length);
      const now = document.activeElement;
      const [first, last] = [stops[0], stops[stops.length - 1]];
      if (panel.contains(now) && now !== (event.shiftKey ? first : last) && !(event.shiftKey && now === panel)) return;
      event.preventDefault();
      (event.shiftKey ? last : first)?.focus();
    };
    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      window.setTimeout(() => {
        const now = document.activeElement;
        if (!now || now === document.body || panelRef.current?.contains(now)) openedFrom?.focus?.({ preventScroll: true });
      }, 60);
    };
  }, [open, panelRef, moveIn, modal]);
}

import { FORM_STATUSES } from "@/lib/forms/constants";

const TRANSITIONS = {
  publish: {
    allowedFrom: [FORM_STATUSES.DRAFT],
    to: FORM_STATUSES.PUBLISHED,
  },
  unpublish: {
    allowedFrom: [FORM_STATUSES.PUBLISHED, FORM_STATUSES.ARCHIVED],
    to: FORM_STATUSES.DRAFT,
  },
  archive: {
    allowedFrom: [FORM_STATUSES.DRAFT, FORM_STATUSES.PUBLISHED],
    to: FORM_STATUSES.ARCHIVED,
  },
};

export function validateLifecycleAction(currentStatus, action) {
  const rule = TRANSITIONS[action];
  if (!rule) {
    return { ok: false, error: `Unknown lifecycle action "${action}"` };
  }
  if (!rule.allowedFrom.includes(currentStatus)) {
    return {
      ok: false,
      error: `Cannot ${action} form from status "${currentStatus}"`,
    };
  }
  return { ok: true, nextStatus: rule.to };
}

const isUnnamed = (text, starting) => {
  const value = String(text || "").trim().toLowerCase();
  return !value || value === starting;
};

/** Why a form isn't ready for visitors yet (it still has the names it started with), or "". */
export function getFormPublishProblem(form) {
  if (isUnnamed(form?.name, "untitled form")) return "Give the form a name before publishing it (under Settings).";
  const unnamed = (form?.formSchema?.questions || []).filter(
    (question) => question?.type !== "divider" && isUnnamed(question?.label, "untitled question"),
  ).length;
  if (!unnamed) return "";
  return unnamed === 1
    ? "One question has no text yet. Write it before publishing."
    : `${unnamed} questions have no text yet. Write them before publishing.`;
}

export const CONTENT_STATUSES = Object.freeze({
  DRAFT: "draft",
  PENDING_REVIEW: "pending_review",
  CHANGES_REQUESTED: "changes_requested",
  APPROVED: "approved",
  PUBLISHED: "published",
  REJECTED: "rejected",
});

export const CONTENT_STATUS_LIST = Object.freeze([
  CONTENT_STATUSES.DRAFT,
  CONTENT_STATUSES.PENDING_REVIEW,
  CONTENT_STATUSES.CHANGES_REQUESTED,
  CONTENT_STATUSES.APPROVED,
  CONTENT_STATUSES.PUBLISHED,
  CONTENT_STATUSES.REJECTED,
]);

export const CONTENT_STATUS_META = Object.freeze({
  [CONTENT_STATUSES.DRAFT]: {
    key: CONTENT_STATUSES.DRAFT,
    label: "Draft",
    tagColor: "default",
    description: "Content is being created or edited.",
  },
  [CONTENT_STATUSES.PENDING_REVIEW]: {
    key: CONTENT_STATUSES.PENDING_REVIEW,
    label: "Pending Review",
    tagColor: "orange",
    description: "Submitted for Admin approval.",
  },
  [CONTENT_STATUSES.CHANGES_REQUESTED]: {
    key: CONTENT_STATUSES.CHANGES_REQUESTED,
    label: "Changes Requested",
    tagColor: "warning",
    description: "Admin requested modifications before approval.",
  },
  [CONTENT_STATUSES.APPROVED]: {
    key: CONTENT_STATUSES.APPROVED,
    label: "Approved",
    tagColor: "cyan",
    description: "Approved by Admin, ready to be published.",
  },
  [CONTENT_STATUSES.PUBLISHED]: {
    key: CONTENT_STATUSES.PUBLISHED,
    label: "Published",
    tagColor: "green",
    description: "Content is live on public website.",
  },
  [CONTENT_STATUSES.REJECTED]: {
    key: CONTENT_STATUSES.REJECTED,
    label: "Rejected",
    tagColor: "error",
    description: "Submission has been rejected by Admin.",
  },
});

export function isValidContentStatus(status) {
  return CONTENT_STATUS_LIST.includes(String(status || "").toLowerCase());
}

export function getContentStatusMeta(status) {
  const key = String(status || "").toLowerCase();
  return CONTENT_STATUS_META[key] || {
    key,
    label: key || "Unknown",
    tagColor: "default",
    description: "",
  };
}

/** What the editor says after a status change. */
const WORKFLOW_DONE_TEXT = Object.freeze({
  submit_for_review: "Sent to an Admin for review.",
  approve: "Approved.",
  request_changes: "Sent back with your comments.",
  reject: "Rejected.",
  publish: "Published. It's live on the website now.",
  unpublish: "Taken off the website. It's a draft again.",
  discard_revision: "Changes waiting for review were discarded.",
});

export function workflowDoneText(action) {
  return WORKFLOW_DONE_TEXT[action] || "Done.";
}

/** The status list in the editors only switches between these two; the review steps have their own buttons. */
export function statusSwitchOptions(current) {
  return [CONTENT_STATUSES.DRAFT, CONTENT_STATUSES.PUBLISHED, current]
    .filter((status, index, all) => all.indexOf(status) === index)
    .map((status) => ({ value: status, label: getContentStatusMeta(status).label }));
}

/**
 * Which Contact messages count as volunteer submissions. One rule for the
 * admin list, its export and the dashboard counts.
 *
 * Older volunteer forms are only recognisable by "volunteer" in their source,
 * page address or subject. General messages (footer feedback, the "Leave us a
 * message" pop-up) can be sent from any page, including the volunteer page,
 * so their source always keeps them with the contact messages.
 */
const VOLUNTEER_MATCH = /volunteer/i;

export const GENERAL_MESSAGE_SOURCES = Object.freeze(["footer-feedback", "leave-us-a-message"]);

const VOLUNTEER_SIGNS = [
  { source: VOLUNTEER_MATCH },
  { page: VOLUNTEER_MATCH },
  { "payload.subject": VOLUNTEER_MATCH },
];

/** The same rule for one submission that's already loaded. */
export function isVolunteerSubmission({ source = "", page = "", payload } = {}) {
  if (GENERAL_MESSAGE_SOURCES.includes(source)) return false;
  return [source, page, payload?.subject].some((value) => VOLUNTEER_MATCH.test(String(value || "")));
}

/** Mongo filter for volunteer submissions. */
export function volunteerSubmissionFilter() {
  return {
    $and: [{ $or: VOLUNTEER_SIGNS }, { source: { $nin: [...GENERAL_MESSAGE_SOURCES] } }],
  };
}

/** Mongo filter for everything else (the contact messages). */
export function contactSubmissionFilter() {
  return {
    $or: [{ $nor: VOLUNTEER_SIGNS }, { source: { $in: [...GENERAL_MESSAGE_SOURCES] } }],
  };
}

/** Filter for `submissionType` "volunteer", "contact", or anything else (all). */
export function submissionTypeFilter(submissionType) {
  if (submissionType === "volunteer") return volunteerSubmissionFilter();
  if (submissionType === "contact") return contactSubmissionFilter();
  return {};
}

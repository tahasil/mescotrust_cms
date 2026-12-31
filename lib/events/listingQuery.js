/**
 * What an Events Listing section asks for when it opens: every event, page 1,
 * no search. Shared by the section and lib/serverBlockData.js. Pure.
 */
export function eventsListingPageSize(props) {
  return Math.max(1, Math.min(24, Number(props?.eventsListingActivePageSize) || 9));
}

export function eventsListingQuery(props) {
  return { visibility: "all", page: "1", limit: String(eventsListingPageSize(props)), sort: "grouped" };
}

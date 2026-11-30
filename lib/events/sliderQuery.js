/**
 * The /api/events query an Events Slider ("Save the date") block asks for.
 * Shared by the slider (browser refresh) and lib/serverBlockData.js (first
 * render), so both always load the same events. Pure.
 */
export function eventsSliderQuery(props) {
  return {
    limit: String(Math.min(20, Math.max(1, Number(props?.eventsSliderLimit) || 8))),
    sort: props?.eventsSliderSort === "recent" ? "recent" : "upcoming",
    featured: "true",
  };
}

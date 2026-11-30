import { formatApplicationDeadline, getApplicationState } from "@/lib/events/applications";

/** "Apply by 12 Dec" on event cards while a student event takes applications. */
export default function ApplyByBadge({ event, className = "" }) {
  const state = getApplicationState(event);
  if (!state.open) return null;
  return (
    <p className={`event-apply-badge ${className}`.trim()}>
      Apply by {formatApplicationDeadline(state.deadline, { short: true })}
    </p>
  );
}

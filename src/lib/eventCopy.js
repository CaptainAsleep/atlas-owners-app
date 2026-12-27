// Per-event state a duplicated event must never inherit (2026-12-27).
// Copying bookedCount made an empty copy look booked (or full) and blocked
// Unpublish; copying canceled/deleted left the copy canceled or deleted.
// staffWindow/staffSummary are server-kept and rebuilt for the new event.
export function withoutEventState(event) {
  const {
    bookedCount, interestCount, canceled, canceledAt, deleted, deletedAt,
    staffWindow, staffSummary, ...rest
  } = event;
  return rest;
}

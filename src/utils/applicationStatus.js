export const STATUS_LABELS = { pending: 'Pending', shortlisted: 'Shortlisted', accepted: 'Accepted', rejected: 'Rejected' };
export const STATUS_ORDER = ['pending', 'shortlisted', 'accepted', 'rejected'];
export const statusLabel = (s) => STATUS_LABELS[s] || s;

/** "Submitted → Pending → Shortlisted": exactly the statuses that were recorded, in order. */
export function progressPath(history) {
  return ['Submitted', ...history.map((h) => statusLabel(h.newStatus))];
}

/** Describes one recorded history entry in plain words. */
export function describeEntry(h) {
  const byStudent = h.changedBy?.role === 'student';
  if (byStudent) return { title: h.previousStatus === null ? 'Application submitted' : 'Application resubmitted', detail: h.previousStatus === null ? 'Status: Pending' : `Status reset from ${statusLabel(h.previousStatus)} to Pending` };
  return { title: `Marked ${statusLabel(h.newStatus)}`, detail: `Changed from ${statusLabel(h.previousStatus)}` };
}

const LABELS = { active: 'Active', deactivated: 'Deactivated', suspended: 'Suspended', pending_verification: 'Pending verification' };

export default function StatusBadge({ status }) {
  return <span className={`badge badge-status-${status}`}>{LABELS[status] || status}</span>;
}

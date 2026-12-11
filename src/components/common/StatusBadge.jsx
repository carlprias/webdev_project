const LABELS = { active: 'Active', deactivated: 'Deactivated', suspended: 'Suspended' };

export default function StatusBadge({ status }) {
  return <span className={`badge badge-status-${status}`}>{LABELS[status] || status}</span>;
}

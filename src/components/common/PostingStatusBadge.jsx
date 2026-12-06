const LABELS = { draft: 'Draft', scheduled: 'Scheduled', open: 'Open', closed: 'Closed', removed: 'Removed' };

export default function PostingStatusBadge({ status }) {
  return <span className={`badge badge-posting-${status}`}>{LABELS[status] || status}</span>;
}
export const POSTING_STATUS_LABELS = LABELS;

import { statusLabel } from '../../utils/applicationStatus';

export default function ApplicationStatusBadge({ status }) {
  return <span className={`badge badge-app-${status}`}>{statusLabel(status)}</span>;
}

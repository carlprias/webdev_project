import { Link } from 'react-router-dom';
import Icon from '../common/Icon';

export default function StatCard({ label, value, tone = 'neutral', to }) {
  const body = (
    <>
      <span className="stat-label">{label}</span>
      <span className="stat-value">{value}</span>
      {to && <span className="stat-go"><Icon name="arrow" size={16} /></span>}
    </>
  );
  return to
    ? <Link to={to} className={`stat-card stat-${tone}`}>{body}</Link>
    : <div className={`stat-card stat-${tone}`}>{body}</div>;
}

import { STATUS_LABELS } from '../../utils/applicationStatus';

export default function StatusTabs({ value, counts, onChange }) {
  const tabs = [{ value: '', label: 'All', n: counts?.all }, ...Object.entries(STATUS_LABELS).map(([v, l]) => ({ value: v, label: l, n: counts?.[v] }))];
  return (
    <div className="category-tabs" role="group" aria-label="Filter by status">
      {tabs.map((t) => (
        <button key={t.value} type="button" className={`tab${value === t.value ? ' active' : ''}`} aria-pressed={value === t.value} onClick={() => onChange(t.value)}>
          {t.label}{t.n !== undefined && <span className="tab-count"> {t.n}</span>}
        </button>
      ))}
    </div>
  );
}

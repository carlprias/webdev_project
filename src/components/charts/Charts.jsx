/* Small dependency-free charts. Every chart has a text alternative (a table or a list) for screen readers. */

/** Line/area trend for one daily series: [{ date, count }]. */
export function TrendChart({ data, label, color = 'var(--royal)' }) {
  const W = 640; const H = 180; const P = { l: 34, r: 10, t: 12, b: 24 };
  const max = Math.max(1, ...data.map((d) => d.count));
  const x = (i) => P.l + (data.length <= 1 ? 0 : (i * (W - P.l - P.r)) / (data.length - 1));
  const y = (v) => P.t + (H - P.t - P.b) * (1 - v / max);
  const line = data.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(d.count).toFixed(1)}`).join(' ');
  const total = data.reduce((a, d) => a + d.count, 0);
  const ticks = [0, Math.ceil(max / 2), max];
  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${label}: ${total} in total over ${data.length} days`} preserveAspectRatio="none">
        {ticks.map((t) => <g key={t}><line x1={P.l} x2={W - P.r} y1={y(t)} y2={y(t)} stroke="var(--line)" /><text x={P.l - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill="var(--muted)">{t}</text></g>)}
        {data.length > 0 && <path d={`${line} L${x(data.length - 1)},${y(0)} L${x(0)},${y(0)} Z`} fill={color} opacity="0.12" />}
        <path d={line} fill="none" stroke={color} strokeWidth="2.5" strokeLinejoin="round" />
        {data.length > 0 && <><text x={P.l} y={H - 6} fontSize="11" fill="var(--muted)">{data[0].date}</text><text x={W - P.r} y={H - 6} textAnchor="end" fontSize="11" fill="var(--muted)">{data[data.length - 1].date}</text></>}
      </svg>
      <figcaption className="sr-only">{label}</figcaption>
    </figure>
  );
}

/** Horizontal bars: items = [{ label, value, hint? }]. */
export function BarList({ items, label, unit = '', empty = 'Nothing to show yet.' }) {
  if (!items.length) return <p className="muted">{empty}</p>;
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <ul className="bars" aria-label={label}>
      {items.map((i) => (
        <li key={i.label} className="bar-row bar-row-wide">
          <span className="bar-label" title={i.label}>{i.label}</span>
          <span className="bar-track" aria-hidden="true"><span className="bar-fill bar-accepted" style={{ width: `${(i.value / max) * 100}%`, background: 'var(--royal)' }} /></span>
          <span className="bar-value">{i.value}{unit}{i.hint ? <span className="muted"> {i.hint}</span> : null}</span>
        </li>
      ))}
    </ul>
  );
}

/** Stacked status breakdown used for the application funnel. */
export function StatusBars({ counts, label = 'Applications by status' }) {
  const rows = [['pending', 'Pending'], ['shortlisted', 'Shortlisted'], ['accepted', 'Accepted'], ['rejected', 'Rejected']];
  return (
    <ul className="bars" aria-label={label}>
      {rows.map(([k, l]) => {
        const pct = counts.total ? Math.round((counts[k] / counts.total) * 100) : 0;
        return (
          <li key={k} className="bar-row">
            <span className="bar-label">{l}</span>
            <span className="bar-track" aria-hidden="true"><span className={`bar-fill bar-${k}`} style={{ width: `${pct}%` }} /></span>
            <span className="bar-value">{counts[k]} <span className="muted">({pct}%)</span></span>
          </li>
        );
      })}
    </ul>
  );
}

export const PERIOD_OPTIONS = [[7, 'Last 7 days'], [30, 'Last 30 days'], [90, 'Last 90 days'], [365, 'Last 12 months']];

export function PeriodSelect({ value, onChange }) {
  return (
    <div className="field" style={{ minWidth: 170 }}>
      <label htmlFor="period" className="sr-only">Period</label>
      <select id="period" className="select" value={value} onChange={(e) => onChange(Number(e.target.value))}>
        {PERIOD_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </div>
  );
}

export const hoursText = (h) => (h === null || h === undefined ? 'No decisions yet' : h < 48 ? `${h} hours` : `${Math.round((h / 24) * 10) / 10} days`);

import { describeEntry, progressPath } from '../../utils/applicationStatus';

/** Built only from recorded history entries, so a status that never happened never appears. */
export default function StatusTimeline({ history }) {
  if (!history?.length) return <p className="muted">No status history has been recorded.</p>;
  const path = progressPath(history);
  return (
    <>
      <p className="progress-path" aria-label={`Progress: ${path.join(', then ')}`}>
        {path.map((step, i) => (
          <span key={`${step}-${i}`} className={`path-step${i === path.length - 1 ? ' current' : ''}`}>
            {step}{i < path.length - 1 && <span className="path-arrow" aria-hidden="true"> →</span>}
          </span>
        ))}
      </p>
      <ol className="timeline">
        {history.map((h, i) => {
          const d = describeEntry(h);
          const last = i === history.length - 1;
          return (
            <li key={h.id} className={last ? 'current' : ''} aria-current={last ? 'step' : undefined}>
              <span className="timeline-dot" aria-hidden="true" />
              <div className="timeline-body">
                <strong>{d.title}</strong>
                <span className="muted">{d.detail}</span>
                <time className="muted" dateTime={h.changedAt}>{new Date(h.changedAt).toLocaleString()}{h.changedBy?.name ? ` · ${h.changedBy.name}` : ''}</time>
                {h.interviewScheduledAt && <p className="field-hint">Interview scheduled for <time dateTime={h.interviewScheduledAt}>{new Date(h.interviewScheduledAt).toLocaleString()}</time></p>}
                {h.remarks && h.changedBy?.role !== 'student' && <blockquote className="timeline-remarks">{h.remarks}</blockquote>}
              </div>
            </li>
          );
        })}
      </ol>
    </>
  );
}

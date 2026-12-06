import { useState } from 'react';
import Icon from '../common/Icon';

const STAGES = [
  { name: 'Submitted', badge: 'pending', status: 'Pending', title: 'Application submitted', text: 'A reference number is issued and the employer is notified.' },
  { name: 'In review', badge: 'pending', status: 'Pending', title: 'Pending review', text: 'The employer opens your resume and any documents you attached.' },
  { name: 'Shortlisted', badge: 'shortlisted', status: 'Shortlisted', title: 'You were shortlisted', text: 'You get an email and a notification the moment the status changes.' },
  { name: 'Accepted', badge: 'accepted', status: 'Accepted', title: 'You were accepted', text: 'The decision and any remarks from the employer stay on your application.' },
];

/** An example application you can step through, showing what a student sees at each stage. */
export default function ApplicationDemo() {
  const [index, setIndex] = useState(2);
  const stage = STAGES[index];
  const last = STAGES.length - 1;

  return (
    <figure className="demo" aria-label="Example of an application status timeline" style={{ margin: 0 }}>
      <div className="demo-head">
        <div className="demo-title">
          <strong>Marketing Intern</strong>
          <span>Example application</span>
        </div>
        <span className={`status-chip badge-app-${stage.badge}`}>{stage.status}</span>
      </div>

      <ol className="demo-track" style={{ '--p': index / last }}>
        {STAGES.map((s, i) => (
          <li key={s.name} className={`demo-step${i < index ? ' done' : ''}${i === index ? ' now' : ''}`}>
            <button type="button" onClick={() => setIndex(i)} aria-current={i === index ? 'step' : undefined} aria-label={`Show stage: ${s.name}`}>
              <Icon name="tick" size={14} strokeWidth={3} />
            </button>
            <span className="demo-label">{s.name}</span>
          </li>
        ))}
      </ol>

      <p className="demo-note" aria-live="polite"><strong>{stage.title}</strong>{stage.text}</p>

      <div className="demo-actions">
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setIndex((i) => Math.max(0, i - 1))} disabled={index === 0}>Back</button>
        <span className="demo-hint">Select a stage to see what happens</span>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setIndex((i) => (i === last ? 0 : i + 1))}>{index === last ? 'Start over' : 'Next stage'}</button>
      </div>
    </figure>
  );
}

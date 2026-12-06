import { useId } from 'react';

export default function TextAreaField({ label, error, hint, optional = false, rows = 5, className = '', ...input }) {
  const id = useId();
  return (
    <div className={`field${error ? ' has-error' : ''} ${className}`}>
      <label htmlFor={id}>{label}{optional && <span className="optional"> (optional)</span>}</label>
      <textarea id={id} className="input textarea" rows={rows} aria-invalid={!!error} aria-describedby={error ? `${id}-err` : hint ? `${id}-hint` : undefined} {...input} />
      {error ? <p className="field-error" id={`${id}-err`}>{error}</p> : hint ? <p className="field-hint" id={`${id}-hint`}>{hint}</p> : null}
    </div>
  );
}

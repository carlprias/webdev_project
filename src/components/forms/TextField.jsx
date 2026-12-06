import { useId } from 'react';

export default function TextField({ label, error, hint, optional = false, className = '', ...input }) {
  const id = useId();
  const describedBy = error ? `${id}-err` : hint ? `${id}-hint` : undefined;
  return (
    <div className={`field${error ? ' has-error' : ''} ${className}`}>
      <label htmlFor={id}>{label}{optional && <span className="optional"> (optional)</span>}</label>
      <div className="input-wrap">
        <input id={id} className="input" aria-invalid={!!error} aria-describedby={describedBy} {...input} />
      </div>
      {error ? <p className="field-error" id={`${id}-err`}>{error}</p> : hint ? <p className="field-hint" id={`${id}-hint`}>{hint}</p> : null}
    </div>
  );
}

import { useId, useState } from 'react';
import { passwordScore } from '../../utils/validation';

export default function PasswordField({ label, error, hint, showStrength = false, value, className = '', ...input }) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const describedBy = error ? `${id}-err` : hint ? `${id}-hint` : undefined;
  return (
    <div className={`field${error ? ' has-error' : ''} ${className}`}>
      <label htmlFor={id}>{label}</label>
      <div className="input-wrap">
        <input
          id={id}
          className="input with-toggle"
          type={visible ? 'text' : 'password'}
          value={value}
          aria-invalid={!!error}
          aria-describedby={describedBy}
          {...input}
        />
        <button type="button" className="toggle-visibility" onClick={() => setVisible((v) => !v)} aria-pressed={visible} aria-label={visible ? 'Hide password' : 'Show password'}>
          {visible ? 'Hide' : 'Show'}
        </button>
      </div>
      {showStrength && value ? <div className="strength" data-level={Math.max(1, Math.min(4, passwordScore(value) - 1))} aria-hidden="true"><span /><span /><span /><span /></div> : null}
      {error ? <p className="field-error" id={`${id}-err`}>{error}</p> : hint ? <p className="field-hint" id={`${id}-hint`}>{hint}</p> : null}
    </div>
  );
}

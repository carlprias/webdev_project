import { useId } from 'react';

export default function SelectField({ label, error, options, placeholder = 'Select…', className = '', ...select }) {
  const id = useId();
  return (
    <div className={`field${error ? ' has-error' : ''} ${className}`}>
      <label htmlFor={id}>{label}</label>
      <select id={id} className="select" aria-invalid={!!error} aria-describedby={error ? `${id}-err` : undefined} {...select}>
        <option value="">{placeholder}</option>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      {error && <p className="field-error" id={`${id}-err`}>{error}</p>}
    </div>
  );
}

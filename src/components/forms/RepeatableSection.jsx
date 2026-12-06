import { useId } from 'react';
import Button from '../common/Button';

/** A list of small sub-forms (education, experience, certifications). `errors` is keyed "<prefix>.<index>". */
export default function RepeatableSection({ title, prefix, items, onChange, fields, emptyItem, addLabel, max, errors = {}, listError, emptyText, itemTitle, renderItemExtra }) {
  const uid = useId();
  const setField = (i, name, value) => onChange(items.map((it, idx) => (idx === i ? { ...it, [name]: value } : it)));

  return (
    <section className="repeatable" aria-labelledby={`${uid}-h`}>
      <div className="repeatable-head">
        <h3 id={`${uid}-h`}>{title}</h3>
        <Button variant="secondary" small disabled={items.length >= max} onClick={() => onChange([...items, { ...emptyItem }])}>{addLabel}</Button>
      </div>
      {listError && <p className="field-error">{listError}</p>}
      {!items.length && <p className="muted">{emptyText}</p>}
      {items.map((item, i) => (
        <div className={`repeatable-item${errors[`${prefix}.${i}`] ? ' has-error' : ''}`} key={i}>
          <div className="repeatable-item-head">
            <strong>{itemTitle(item, i)}</strong>
            <Button variant="ghost" small onClick={() => onChange(items.filter((_, idx) => idx !== i))}>Remove</Button>
          </div>
          <div className="form-grid">
            {fields.map((f) => {
              const fid = `${uid}-${i}-${f.name}`;
              const disabled = f.disabledWhen ? f.disabledWhen(item) : false;
              if (f.type === 'checkbox') {
                return (
                  <label key={f.name} className="checkbox span-2" htmlFor={fid}>
                    <input id={fid} type="checkbox" checked={!!item[f.name]} onChange={(e) => setField(i, f.name, e.target.checked)} /> {f.label}
                  </label>
                );
              }
              return (
                <div className={`field${f.span2 ? ' span-2' : ''}`} key={f.name}>
                  <label htmlFor={fid}>{f.label}{!f.required && <span className="optional"> (optional)</span>}</label>
                  {f.type === 'textarea' ? (
                    <textarea id={fid} className="input textarea" rows={3} maxLength={f.maxLength} value={item[f.name] ?? ''} onChange={(e) => setField(i, f.name, e.target.value)} />
                  ) : (
                    <input id={fid} className="input" type={f.type || 'text'} min={f.min} max={f.max} disabled={disabled} value={item[f.name] ?? ''} onChange={(e) => setField(i, f.name, e.target.value)} />
                  )}
                </div>
              );
            })}
          </div>
          {renderItemExtra?.(item, i, (name, value) => setField(i, name, value))}
          {errors[`${prefix}.${i}`] && <p className="field-error">{errors[`${prefix}.${i}`]}</p>}
        </div>
      ))}
    </section>
  );
}

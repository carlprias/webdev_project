import { useState } from 'react';
import Alert from '../common/Alert';
import Button from '../common/Button';
import ConfirmDialog from '../common/ConfirmDialog';
import TextField from './TextField';
import SelectField from './SelectField';
import { SEX_OPTIONS, GENDER_OPTIONS } from '../../utils/options';
import { validatePersonal } from '../../utils/validation';
import { parseApiError } from '../../utils/errors';

const BASE = ['firstName', 'middleName', 'lastName', 'age', 'sex', 'gender', 'address', 'city', 'contactNumber'];

/**
 * Personal information form shared by profile, account settings and the admin screens.
 * `extras` adds fields beyond the personal ones (for example email and role when an admin creates an account).
 */
export default function PersonalInfoForm({ initial, extras = [], submit, onSaved, submitLabel = 'Save changes', resetOnSuccess = false }) {
  const toForm = () => {
    const f = {};
    BASE.forEach((k) => { f[k] = initial?.[k] === null || initial?.[k] === undefined ? '' : String(initial[k]); });
    extras.forEach((x) => { f[x.name] = initial?.[x.name] ?? x.defaultValue ?? ''; });
    return f;
  };
  const [form, setForm] = useState(toForm);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);
  const [pendingSave, setPendingSave] = useState(false);

  const update = (name) => (e) => {
    setForm((f) => ({ ...f, [name]: e.target.value }));
    setSuccess('');
    if (errors[name]) setErrors((er) => ({ ...er, [name]: undefined }));
  };

  const onSubmit = async (e) => {
    e.preventDefault();
    setFormError('');
    setSuccess('');
    const found = validatePersonal(form);
    extras.forEach((x) => {
      if (x.showWhen && !x.showWhen(form)) return;
      if (x.required && !String(form[x.name] || '').trim()) found[x.name] = `${x.label} is required.`;
    });
    setErrors(found);
    if (Object.keys(found).length) { setFormError('Please correct the highlighted fields.'); return; }

    setPendingSave({ age: Number(form.age), ...form });
  };

  const confirmSave = async () => {
    if (!pendingSave) return;
    setBusy(true);
    try {
      const res = await submit(pendingSave);
      setSuccess(res.message || 'Saved.');
      onSaved?.(res);
      if (resetOnSuccess) setForm(toForm());
    } catch (err) {
      const parsed = parseApiError(err);
      setFormError(parsed.message);
      setErrors(parsed.fieldErrors);
    } finally {
      setBusy(false);
      setPendingSave(false);
    }
  };

  return (
    <>
    <form onSubmit={onSubmit} noValidate>
      <Alert type="error">{formError}</Alert>
      <Alert type="success">{success}</Alert>
      <div className="form-grid">
        <TextField label="First name" value={form.firstName} onChange={update('firstName')} error={errors.firstName} />
        <TextField label="Last name" value={form.lastName} onChange={update('lastName')} error={errors.lastName} />
        <TextField label="Middle name" optional value={form.middleName} onChange={update('middleName')} error={errors.middleName} />
        <TextField label="Age" type="number" inputMode="numeric" min="15" max="100" value={form.age} onChange={update('age')} error={errors.age} />
        <SelectField label="Sex" options={SEX_OPTIONS} value={form.sex} onChange={update('sex')} error={errors.sex} />
        <SelectField label="Gender" options={GENDER_OPTIONS} value={form.gender} onChange={update('gender')} error={errors.gender} />
        <TextField className="span-2" label="Complete address" value={form.address} onChange={update('address')} error={errors.address} />
        <TextField label="City" value={form.city} onChange={update('city')} error={errors.city} />
        <TextField label="Contact number" type="tel" value={form.contactNumber} onChange={update('contactNumber')} error={errors.contactNumber} />
        {extras.filter((x) => !x.showWhen || x.showWhen(form)).map((x) => (
          x.options
            ? <SelectField key={x.name} label={x.label} options={x.options} value={form[x.name]} onChange={update(x.name)} error={errors[x.name]} />
            : <TextField key={x.name} label={x.label} type={x.type || 'text'} hint={x.hint} value={form[x.name]} onChange={update(x.name)} error={errors[x.name]} />
        ))}
      </div>
      <div className="form-actions" style={{ maxWidth: 240 }}>
        <Button type="submit" loading={busy}>{submitLabel}</Button>
      </div>
    </form>
    {pendingSave && (
      <ConfirmDialog title="Save changes" confirmLabel="Save changes" busy={busy} onCancel={() => setPendingSave(false)} onConfirm={confirmSave}>
        <p>Save these changes to your personal information?</p>
      </ConfirmDialog>
    )}
    </>
  );
}

import { useEffect, useState } from 'react';
import Alert from '../common/Alert';
import Button from '../common/Button';
import ConfirmDialog from '../common/ConfirmDialog';
import TextField from './TextField';
import SelectField from './SelectField';
import { listBarangays, listCities, listProvinces } from '../../services/philippineLocationService';
import { SEX_OPTIONS } from '../../utils/options';
import { validatePersonal } from '../../utils/validation';
import { parseApiError } from '../../utils/errors';

const BASE = ['firstName', 'middleName', 'lastName', 'age', 'sex', 'province', 'city', 'barangay', 'contactNumber'];
const addressParts = (address = '') => String(address).split(',').map((part) => part.trim()).filter(Boolean);

/**
 * Personal information form shared by profile, account settings and the admin screens.
 * `extras` adds fields beyond the personal ones (for example email and role when an admin creates an account).
 */
export default function PersonalInfoForm({ initial, extras = [], submit, onSaved, submitLabel = 'Save changes', resetOnSuccess = false }) {
  const toForm = () => {
    const f = {};
    BASE.forEach((k) => { f[k] = initial?.[k] === null || initial?.[k] === undefined ? '' : String(initial[k]); });
    const parts = addressParts(initial?.address);
    f.province = '';
    f.barangay = parts.length > 1 ? parts[0] : '';
    extras.forEach((x) => { f[x.name] = initial?.[x.name] ?? x.defaultValue ?? ''; });
    return f;
  };
  const [form, setForm] = useState(toForm);
  const [provinces, setProvinces] = useState([]);
  const [cities, setCities] = useState([]);
  const [barangays, setBarangays] = useState([]);
  const [provinceCode, setProvinceCode] = useState('');
  const [cityCode, setCityCode] = useState('');
  const [provinceLoading, setProvinceLoading] = useState(true);
  const [cityLoading, setCityLoading] = useState(false);
  const [barangayLoading, setBarangayLoading] = useState(false);
  const [locationError, setLocationError] = useState('');
  const [locationRetry, setLocationRetry] = useState(0);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);
  const [pendingSave, setPendingSave] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setProvinceLoading(true);
    setLocationError('');
    listProvinces(controller.signal)
      .then((items) => {
        setProvinces(items);
        const parts = addressParts(initial?.address);
        const provinceName = parts.length > 1 ? parts.slice(1).join(', ') : '';
        const match = items.find((item) => item.name.toLowerCase() === provinceName.toLowerCase());
        if (match) {
          setProvinceCode(match.code);
          setForm((current) => ({ ...current, province: match.name }));
        }
      })
      .catch((error) => { if (error.name !== 'AbortError') setLocationError('Location options could not be loaded. Check your connection and retry.'); })
      .finally(() => { if (!controller.signal.aborted) setProvinceLoading(false); });
    return () => controller.abort();
  }, [initial?.address, locationRetry]);

  const selectedProvince = provinces.find((item) => item.code === provinceCode);
  useEffect(() => {
    if (!selectedProvince) {
      setCities([]);
      setCityCode('');
      return undefined;
    }
    const controller = new AbortController();
    setCityLoading(true);
    setLocationError('');
    listCities(selectedProvince, controller.signal)
      .then((items) => {
        setCities(items);
        const match = items.find((item) => item.name.toLowerCase() === form.city.toLowerCase());
        if (match) setCityCode(match.code);
      })
      .catch((error) => { if (error.name !== 'AbortError') setLocationError('Location options could not be loaded. Check your connection and retry.'); })
      .finally(() => { if (!controller.signal.aborted) setCityLoading(false); });
    return () => controller.abort();
  }, [selectedProvince?.code, selectedProvince?.parentType, locationRetry]);

  useEffect(() => {
    if (!cityCode) {
      setBarangays([]);
      return undefined;
    }
    const controller = new AbortController();
    setBarangayLoading(true);
    setLocationError('');
    listBarangays(cityCode, controller.signal)
      .then((items) => {
        setBarangays(items);
        const match = items.find((item) => item.name.toLowerCase() === form.barangay.toLowerCase());
        if (match) setForm((current) => ({ ...current, barangay: match.name }));
      })
      .catch((error) => { if (error.name !== 'AbortError') setLocationError('Location options could not be loaded. Check your connection and retry.'); })
      .finally(() => { if (!controller.signal.aborted) setBarangayLoading(false); });
    return () => controller.abort();
  }, [cityCode, locationRetry]);

  const update = (name) => (e) => {
    setForm((f) => ({ ...f, [name]: e.target.value }));
    setSuccess('');
    if (errors[name]) setErrors((er) => ({ ...er, [name]: undefined }));
  };

  const selectProvince = (event) => {
    const selected = provinces.find((item) => item.code === event.target.value);
    setProvinceCode(selected?.code || '');
    setCityCode('');
    setForm((current) => ({ ...current, province: selected?.name || '', city: '', barangay: '' }));
    setErrors((current) => ({ ...current, province: undefined, city: undefined, barangay: undefined }));
  };

  const selectCity = (event) => {
    const selected = cities.find((item) => item.code === event.target.value);
    setCityCode(selected?.code || '');
    setForm((current) => ({ ...current, city: selected?.name || '', barangay: '' }));
    setErrors((current) => ({ ...current, city: undefined, barangay: undefined }));
  };

  const selectBarangay = (event) => {
    const selected = barangays.find((item) => item.code === event.target.value);
    setForm((current) => ({ ...current, barangay: selected?.name || '' }));
    if (errors.barangay) setErrors((current) => ({ ...current, barangay: undefined }));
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
      {locationError && (
        <>
          <Alert type="error">{locationError}</Alert>
          <Button type="button" variant="secondary" small onClick={() => setLocationRetry((retry) => retry + 1)}>Retry location options</Button>
        </>
      )}
      <div className="form-grid">
        <TextField label="First name" value={form.firstName} onChange={update('firstName')} error={errors.firstName} />
        <TextField label="Last name" value={form.lastName} onChange={update('lastName')} error={errors.lastName} />
        <TextField label="Middle name" optional value={form.middleName} onChange={update('middleName')} error={errors.middleName} />
        <TextField label="Age" type="number" inputMode="numeric" min="15" max="100" value={form.age} onChange={update('age')} error={errors.age} />
        <SelectField label="Sex" options={SEX_OPTIONS} value={form.sex} onChange={update('sex')} error={errors.sex} />
        <SelectField label="Province" options={provinces.map(({ code, name }) => ({ value: code, label: name }))} value={provinceCode} onChange={selectProvince} error={errors.province} disabled={provinceLoading} />
        <SelectField label="City/Municipality" options={cities.map(({ code, name }) => ({ value: code, label: name }))} value={cityCode} onChange={selectCity} error={errors.city} disabled={!provinceCode || cityLoading} placeholder={provinceCode ? 'Select…' : 'Select province first'} />
        <SelectField label="Barangay" options={barangays.map(({ code, name }) => ({ value: code, label: name }))} value={barangays.find((item) => item.name === form.barangay)?.code || ''} onChange={selectBarangay} error={errors.barangay} disabled={!cityCode || barangayLoading} placeholder={cityCode ? 'Select…' : 'Select city/municipality first'} />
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

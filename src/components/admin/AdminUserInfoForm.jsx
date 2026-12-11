import { useEffect, useState } from 'react';
import Alert from '../common/Alert';
import Button from '../common/Button';
import ConfirmDialog from '../common/ConfirmDialog';
import SelectField from '../forms/SelectField';
import TextField from '../forms/TextField';
import { listBarangays, listCities, listProvinces } from '../../services/philippineLocationService';
import { localToday } from '../../utils/validation';
import { parseApiError } from '../../utils/errors';

const addressParts = (address = '') => String(address).split(',').map((part) => part.trim()).filter(Boolean);

export default function AdminUserInfoForm({ initial, submit, onSaved }) {
  const [form, setForm] = useState(() => {
    const parts = addressParts(initial.address);
    return {
      firstName: initial.firstName || '',
      middleName: initial.middleName || '',
      lastName: initial.lastName || '',
      dateOfBirth: initial.dateOfBirth ? String(initial.dateOfBirth).slice(0, 10) : '',
      sex: initial.sex || '',
      province: '',
      city: initial.city || '',
      barangay: parts.length > 1 ? parts[0] : '',
      contactNumber: initial.contactNumber || '',
    };
  });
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
  const [confirmSave, setConfirmSave] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setProvinceLoading(true);
    setLocationError('');
    listProvinces(controller.signal)
      .then((items) => {
        setProvinces(items);
        const parts = addressParts(initial.address);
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
  }, [initial.address, locationRetry]);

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

  const update = (name) => (event) => {
    setForm((current) => ({ ...current, [name]: event.target.value }));
    setSuccess('');
    if (errors[name]) setErrors((current) => ({ ...current, [name]: undefined }));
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

  const save = async (event) => {
    event.preventDefault();
    setConfirmSave(true);
  };

  const confirmChanges = async () => {
    setFormError('');
    setSuccess('');
    setErrors({});
    setBusy(true);
    try {
      const result = await submit({ ...form, gender: initial.gender || '' });
      setSuccess(result.message || 'Information saved.');
      onSaved?.(result);
    } catch (error) {
      const parsed = parseApiError(error);
      setFormError(parsed.message);
      setErrors(parsed.fieldErrors || {});
    } finally {
      setBusy(false);
      setConfirmSave(false);
    }
  };

  return (
    <>
    <form onSubmit={save} noValidate>
      <Alert type="error">{formError}</Alert>
      <Alert type="success">{success}</Alert>
      {locationError && (
        <>
          <Alert type="error">{locationError}</Alert>
          <Button type="button" variant="secondary" small onClick={() => setLocationRetry((retry) => retry + 1)}>Retry location options</Button>
        </>
      )}
      <h4 className="form-section-title">Personal information</h4>
      <div className="form-grid">
        <TextField label="First name" autoComplete="given-name" value={form.firstName} onChange={update('firstName')} error={errors.firstName} />
        <TextField label="Middle initial" optional autoComplete="additional-name" value={form.middleName} onChange={update('middleName')} error={errors.middleName} />
        <TextField label="Last name" autoComplete="family-name" value={form.lastName} onChange={update('lastName')} error={errors.lastName} />
        <TextField label="Date of birth" type="date" max={localToday()} autoComplete="bday" value={form.dateOfBirth} onChange={update('dateOfBirth')} error={errors.dateOfBirth} />
        <SelectField className="span-2" label="Sex" options={[{ value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }]} value={form.sex} onChange={update('sex')} error={errors.sex} />
        <SelectField label="Province" options={provinces.map(({ code, name }) => ({ value: code, label: name }))} value={provinceCode} onChange={selectProvince} error={errors.province} disabled={provinceLoading} />
        <SelectField label="City/Municipality" options={cities.map(({ code, name }) => ({ value: code, label: name }))} value={cityCode} onChange={selectCity} error={errors.city} disabled={!provinceCode || cityLoading} placeholder={provinceCode ? 'Select…' : 'Select province first'} />
        <SelectField label="Barangay" options={barangays.map(({ code, name }) => ({ value: code, label: name }))} value={barangays.find((item) => item.name === form.barangay)?.code || ''} onChange={selectBarangay} error={errors.barangay} disabled={!cityCode || barangayLoading} placeholder={cityCode ? 'Select…' : 'Select city/municipality first'} />
        <TextField label="Contact number" type="tel" autoComplete="tel" placeholder="+63" value={form.contactNumber} onChange={update('contactNumber')} error={errors.contactNumber} />
      </div>
      <div className="form-actions" style={{ maxWidth: 240 }}>
        <Button type="submit" loading={busy}>Save changes</Button>
      </div>
    </form>
    {confirmSave && (
      <ConfirmDialog title="Save changes" confirmLabel="Save changes" busy={busy} onCancel={() => setConfirmSave(false)} onConfirm={confirmChanges}>
        <p>Save the changes to this user’s information?</p>
      </ConfirmDialog>
    )}
    </>
  );
}

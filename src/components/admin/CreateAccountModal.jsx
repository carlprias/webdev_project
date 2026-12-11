import { useEffect, useState } from 'react';
import Alert from '../common/Alert';
import Button from '../common/Button';
import Modal from '../common/Modal';
import SelectField from '../forms/SelectField';
import TextField from '../forms/TextField';
import { adminService } from '../../services/adminService';
import { listBarangays, listCities, listProvinces } from '../../services/philippineLocationService';
import { SEX_OPTIONS } from '../../utils/options';
import { calculateAge, localToday, validateRegistration } from '../../utils/validation';
import { parseApiError } from '../../utils/errors';

const ROLE_CHOICES = [
  { value: 'student', label: 'Student' },
  { value: 'employer', label: 'Staff / Employer' },
  { value: 'admin', label: 'Administrator' },
];

export default function CreateAccountModal({ defaultRole = 'employer', lockRole = false, onClose, onCreated }) {
  const title = defaultRole === 'student'
    ? 'Create student account'
    : defaultRole === 'admin'
      ? 'Create administrator account'
      : 'Create staff/employer account';
  return (
    <Modal title={lockRole ? title : 'Create account'} onClose={onClose} wide>
      <Alert type="info">You do not set a password. The new user can set one from the Forgot password page.</Alert>
      <AdminAccountForm defaultRole={defaultRole} lockRole={lockRole} onCreated={onCreated} />
    </Modal>
  );
}

function AdminAccountForm({ defaultRole, lockRole, onCreated }) {
  const [form, setForm] = useState({
    firstName: '', middleName: '', lastName: '', province: '', city: '', barangay: '',
    contactNumber: '', sex: '', email: '', dateOfBirth: '', role: defaultRole, organizationName: '',
  });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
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

  useEffect(() => {
    const controller = new AbortController();
    setProvinceLoading(true);
    setLocationError('');
    listProvinces(controller.signal)
      .then(setProvinces)
      .catch((error) => { if (error.name !== 'AbortError') setLocationError('Location options could not be loaded. Check your connection and retry.'); })
      .finally(() => { if (!controller.signal.aborted) setProvinceLoading(false); });
    return () => controller.abort();
  }, [locationRetry]);

  const selectedProvince = provinces.find((item) => item.code === provinceCode);
  useEffect(() => {
    if (!selectedProvince) {
      setCities([]);
      setCityLoading(false);
      return undefined;
    }
    const controller = new AbortController();
    setCityLoading(true);
    setLocationError('');
    listCities(selectedProvince, controller.signal)
      .then(setCities)
      .catch((error) => { if (error.name !== 'AbortError') setLocationError('Location options could not be loaded. Check your connection and retry.'); })
      .finally(() => { if (!controller.signal.aborted) setCityLoading(false); });
    return () => controller.abort();
  }, [selectedProvince?.code, selectedProvince?.parentType, locationRetry]);

  useEffect(() => {
    if (!cityCode) {
      setBarangays([]);
      setBarangayLoading(false);
      return undefined;
    }
    const controller = new AbortController();
    setBarangayLoading(true);
    setLocationError('');
    listBarangays(cityCode, controller.signal)
      .then(setBarangays)
      .catch((error) => { if (error.name !== 'AbortError') setLocationError('Location options could not be loaded. Check your connection and retry.'); })
      .finally(() => { if (!controller.signal.aborted) setBarangayLoading(false); });
    return () => controller.abort();
  }, [cityCode, locationRetry]);

  const update = (name) => (event) => {
    setForm((current) => ({ ...current, [name]: event.target.value }));
    setFormError('');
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

  const submit = async (event) => {
    event.preventDefault();
    setFormError('');
    const found = validateRegistration({
      ...form,
      password: 'Placeholder1!',
      confirmPassword: 'Placeholder1!',
    }, { requireGender: false });
    delete found.password;
    delete found.confirmPassword;
    const role = lockRole ? defaultRole : form.role;
    if (role === 'employer' && !form.organizationName.trim()) found.organizationName = 'Organization or office name is required.';
    setErrors(found);
    if (Object.keys(found).length) {
      setFormError('Please correct the highlighted fields.');
      return;
    }

    setBusy(true);
    try {
      await adminService.createUser({
        ...form,
        role,
        age: calculateAge(form.dateOfBirth),
      });
      onCreated?.();
    } catch (error) {
      const parsed = parseApiError(error);
      setFormError(parsed.message);
      setErrors(parsed.fieldErrors || {});
    } finally {
      setBusy(false);
    }
  };

  const age = form.dateOfBirth ? calculateAge(form.dateOfBirth) : '';
  return (
    <form onSubmit={submit} noValidate>
      <Alert type="error">{formError}</Alert>
      {locationError && (
        <>
          <Alert type="error">{locationError}</Alert>
          <Button type="button" variant="secondary" small onClick={() => setLocationRetry((retry) => retry + 1)}>Retry location options</Button>
        </>
      )}
      <div className="form-grid">
        <TextField label="First name" autoComplete="given-name" value={form.firstName} onChange={update('firstName')} error={errors.firstName} />
        <TextField label="Last name" autoComplete="family-name" value={form.lastName} onChange={update('lastName')} error={errors.lastName} />
        <TextField label="Middle name" optional autoComplete="additional-name" value={form.middleName} onChange={update('middleName')} error={errors.middleName} />
        <TextField label="Date of birth" type="date" max={localToday()} autoComplete="bday" value={form.dateOfBirth} onChange={update('dateOfBirth')} error={errors.dateOfBirth} />
        <TextField label="Age" type="number" value={age} readOnly placeholder="Calculated from date of birth" />
        <SelectField label="Sex" options={SEX_OPTIONS} value={form.sex} onChange={update('sex')} error={errors.sex} />
        <SelectField label="Province" options={provinces.map(({ code, name }) => ({ value: code, label: name }))} value={provinceCode} onChange={selectProvince} error={errors.province} disabled={provinceLoading} />
        <SelectField label="City/Municipality" options={cities.map(({ code, name }) => ({ value: code, label: name }))} value={cityCode} onChange={selectCity} error={errors.city} disabled={!provinceCode || cityLoading} placeholder={provinceCode ? 'Select…' : 'Select province first'} />
        <SelectField label="Barangay" options={barangays.map(({ code, name }) => ({ value: code, label: name }))} value={form.barangay ? barangays.find((item) => item.name === form.barangay)?.code || '' : ''} onChange={selectBarangay} error={errors.barangay} disabled={!cityCode || barangayLoading} placeholder={cityCode ? 'Select…' : 'Select city/municipality first'} />
        <TextField label="Contact number" type="tel" autoComplete="tel" placeholder="+63" value={form.contactNumber} onChange={update('contactNumber')} error={errors.contactNumber} />
        <TextField className="span-2" label="Email address" type="email" autoComplete="email" value={form.email} onChange={update('email')} error={errors.email} hint="The user can set their password from the Forgot password page." />
        {!lockRole && <SelectField label="Account type" options={ROLE_CHOICES} value={form.role} onChange={update('role')} error={errors.role} />}
        {(lockRole ? defaultRole : form.role) === 'employer' && <TextField className="span-2" label="Organization or office name" value={form.organizationName} onChange={update('organizationName')} error={errors.organizationName} />}
      </div>
      <div className="form-actions" style={{ maxWidth: 240 }}>
        <Button type="submit" loading={busy}>Create account</Button>
      </div>
    </form>
  );
}

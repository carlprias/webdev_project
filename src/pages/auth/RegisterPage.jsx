import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Alert from '../../components/common/Alert';
import Button from '../../components/common/Button';
import TextField from '../../components/forms/TextField';
import PasswordField from '../../components/forms/PasswordField';
import SelectField from '../../components/forms/SelectField';
import { authService } from '../../services/authService';
import { listBarangays, listCities, listProvinces } from '../../services/philippineLocationService';
import { parseApiError } from '../../utils/errors';
import { localToday, validateRegistration } from '../../utils/validation';

const SEX_OPTIONS = [{ value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }];

const INITIAL = {
  firstName: '', middleName: '', lastName: '', province: '', city: '', barangay: '', contactNumber: '',
  sex: '', email: '', dateOfBirth: '', password: '', confirmPassword: '',
};

export default function RegisterPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState(INITIAL);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [pendingEmail, setPendingEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [closed, setClosed] = useState(false);
  const [provinces, setProvinces] = useState([]);
  const [cities, setCities] = useState([]);
  const [barangays, setBarangays] = useState([]);
  const [provinceCode, setProvinceCode] = useState('');
  const [cityCode, setCityCode] = useState('');
  const [barangayCode, setBarangayCode] = useState('');
  const [provinceLoading, setProvinceLoading] = useState(true);
  const [cityLoading, setCityLoading] = useState(false);
  const [barangayLoading, setBarangayLoading] = useState(false);
  const [locationError, setLocationError] = useState('');
  const [locationRetry, setLocationRetry] = useState(0);

  useEffect(() => { authService.publicSettings().then((r) => setClosed(r.registrationEnabled === false)).catch(() => {}); }, []);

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
    if (!selectedProvince) { setCities([]); return undefined; }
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
    if (!cityCode) { setBarangays([]); return undefined; }
    const controller = new AbortController();
    setBarangayLoading(true);
    setLocationError('');
    listBarangays(cityCode, controller.signal)
      .then(setBarangays)
      .catch((error) => { if (error.name !== 'AbortError') setLocationError('Location options could not be loaded. Check your connection and retry.'); })
      .finally(() => { if (!controller.signal.aborted) setBarangayLoading(false); });
    return () => controller.abort();
  }, [cityCode, locationRetry]);

  const update = (field) => (e) => {
    setForm((f) => ({ ...f, [field]: e.target.value }));
    if (errors[field]) setErrors((er) => ({ ...er, [field]: undefined }));
  };

  const selectProvince = (e) => {
    const selected = provinces.find((item) => item.code === e.target.value);
    setProvinceCode(selected?.code || '');
    setCityCode('');
    setBarangayCode('');
    setCities([]);
    setBarangays([]);
    setLocationError('');
    setForm((f) => ({ ...f, province: selected?.name || '', city: '', barangay: '' }));
    setErrors((er) => ({ ...er, province: undefined, city: undefined, barangay: undefined }));
  };

  const selectCity = (e) => {
    const selected = cities.find((item) => item.code === e.target.value);
    setCityCode(selected?.code || '');
    setBarangayCode('');
    setBarangays([]);
    setLocationError('');
    setForm((f) => ({ ...f, city: selected?.name || '', barangay: '' }));
    setErrors((er) => ({ ...er, city: undefined, barangay: undefined }));
  };

  const selectBarangay = (e) => {
    const selected = barangays.find((item) => item.code === e.target.value);
    setBarangayCode(selected?.code || '');
    setForm((f) => ({ ...f, barangay: selected?.name || '' }));
    if (errors.barangay) setErrors((er) => ({ ...er, barangay: undefined }));
  };

  const submit = async (e) => {
    e.preventDefault();
    setFormError('');
    setPendingEmail('');
    const found = validateRegistration(form, { requireGender: false });
    setErrors(found);
    if (Object.keys(found).length) {
      setFormError(found.dateOfBirth?.startsWith('Registration Unsuccessful.') ? found.dateOfBirth : 'Please correct the highlighted fields.');
      return;
    }
    setLoading(true);
    try {
      const res = await authService.register(form);
      navigate('/verify-email', { state: { email: res.email, expiresInSeconds: res.expiresInSeconds, resendAvailableInSeconds: res.resendAvailableInSeconds } });
    } catch (err) {
      const parsed = parseApiError(err);
      if (parsed.code === 'REGISTRATION_CLOSED') setClosed(true);
      if (parsed.code === 'EMAIL_PENDING_VERIFICATION') setPendingEmail(form.email.trim().toLowerCase());
      setFormError(parsed.message);
      setErrors((er) => ({ ...er, ...parsed.fieldErrors, ...(parsed.code === 'EMAIL_EXISTS' ? { email: parsed.data.email } : {}) }));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-card wide">
      <h1>Create your student account</h1>
      <p className="lead">Already registered? <Link to="/login">Sign in</Link></p>
      {closed ? (
        <Alert type="info">New student registration is currently closed. Please contact the campus office. If you already have an account, <Link to="/login">sign in</Link>.</Alert>
      ) : null}
      <Alert type="error">{closed ? '' : formError}</Alert>
      {pendingEmail && (
        <p><Button variant="secondary" small onClick={() => navigate('/verify-email', { state: { email: pendingEmail } })}>Verify this email</Button></p>
      )}
      <form onSubmit={submit} noValidate hidden={closed}>
        <h2 className="form-section-title">Personal information</h2>
        {locationError && (
          <>
            <Alert type="error">{locationError}</Alert>
            <Button type="button" variant="secondary" small onClick={() => setLocationRetry((retry) => retry + 1)}>Retry location options</Button>
          </>
        )}
        <div className="form-grid">
          <TextField label="First name" autoComplete="given-name" value={form.firstName} onChange={update('firstName')} error={errors.firstName} />
          <TextField label="Middle initial" optional autoComplete="additional-name" value={form.middleName} onChange={update('middleName')} error={errors.middleName} />
          <TextField label="Last name" autoComplete="family-name" value={form.lastName} onChange={update('lastName')} error={errors.lastName} />
          <TextField label="Date of birth" type="date" max={localToday()} autoComplete="bday" value={form.dateOfBirth} onChange={update('dateOfBirth')} error={errors.dateOfBirth} />
          <SelectField className="span-2" label="Sex" options={SEX_OPTIONS} value={form.sex} onChange={update('sex')} error={errors.sex} />
          <SelectField label="Province" options={provinces.map(({ code, name }) => ({ value: code, label: name }))} value={provinceCode} onChange={selectProvince} error={errors.province} disabled={provinceLoading} />
          <SelectField label="City/Municipality" options={cities.map(({ code, name }) => ({ value: code, label: name }))} value={cityCode} onChange={selectCity} error={errors.city} disabled={!provinceCode || cityLoading} placeholder={provinceCode ? 'Select…' : 'Select province first'} />
          <SelectField label="Barangay" options={barangays.map(({ code, name }) => ({ value: code, label: name }))} value={barangayCode} onChange={selectBarangay} error={errors.barangay} disabled={!cityCode || barangayLoading} placeholder={cityCode ? 'Select…' : 'Select city/municipality first'} />
          <TextField label="Contact number" type="tel" autoComplete="tel" placeholder="+63" value={form.contactNumber} onChange={update('contactNumber')} error={errors.contactNumber} />
        </div>

        <h2 className="form-section-title">Account information</h2>
        <div className="form-grid">
          <TextField className="span-2" label="Email address" type="email" autoComplete="email" hint="We will send a verification code to this address." value={form.email} onChange={update('email')} error={errors.email} />
          <PasswordField label="Password" autoComplete="new-password" showStrength hint="8+ characters with upper and lower case, a number and a symbol." value={form.password} onChange={update('password')} error={errors.password} />
          <PasswordField label="Confirm password" autoComplete="new-password" value={form.confirmPassword} onChange={update('confirmPassword')} error={errors.confirmPassword} />
        </div>

        <div className="form-actions">
          <Button type="submit" block loading={loading}>Create account</Button>
        </div>
      </form>
    </div>
  );
}

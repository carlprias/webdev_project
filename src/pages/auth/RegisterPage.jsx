import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Alert from '../../components/common/Alert';
import Button from '../../components/common/Button';
import TextField from '../../components/forms/TextField';
import PasswordField from '../../components/forms/PasswordField';
import SelectField from '../../components/forms/SelectField';
import { authService } from '../../services/authService';
import { parseApiError } from '../../utils/errors';
import { localToday, validateRegistration } from '../../utils/validation';

const SEX_OPTIONS = [{ value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }];
const GENDER_OPTIONS = [
  { value: 'man', label: 'Man' },
  { value: 'woman', label: 'Woman' },
  { value: 'non_binary', label: 'Non-binary' },
  { value: 'other', label: 'Other' },
  { value: 'prefer_not_to_say', label: 'Prefer not to say' },
];

const INITIAL = {
  firstName: '', middleName: '', lastName: '', address: '', city: '', contactNumber: '',
  sex: '', gender: '', email: '', dateOfBirth: '', password: '', confirmPassword: '',
};

export default function RegisterPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState(INITIAL);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [pendingEmail, setPendingEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [closed, setClosed] = useState(false);

  useEffect(() => { authService.publicSettings().then((r) => setClosed(r.registrationEnabled === false)).catch(() => {}); }, []);

  const update = (field) => (e) => {
    setForm((f) => ({ ...f, [field]: e.target.value }));
    if (errors[field]) setErrors((er) => ({ ...er, [field]: undefined }));
  };

  const submit = async (e) => {
    e.preventDefault();
    setFormError('');
    setPendingEmail('');
    const found = validateRegistration(form);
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
        <div className="form-grid">
          <TextField label="First name" autoComplete="given-name" value={form.firstName} onChange={update('firstName')} error={errors.firstName} />
          <TextField label="Last name" autoComplete="family-name" value={form.lastName} onChange={update('lastName')} error={errors.lastName} />
          <TextField label="Middle name" optional autoComplete="additional-name" value={form.middleName} onChange={update('middleName')} error={errors.middleName} />
          <TextField label="Date of birth" type="date" max={localToday()} autoComplete="bday" value={form.dateOfBirth} onChange={update('dateOfBirth')} error={errors.dateOfBirth} />
          <SelectField label="Sex" options={SEX_OPTIONS} value={form.sex} onChange={update('sex')} error={errors.sex} />
          <SelectField label="Gender" options={GENDER_OPTIONS} value={form.gender} onChange={update('gender')} error={errors.gender} />
          <TextField className="span-2" label="Complete address" autoComplete="street-address" value={form.address} onChange={update('address')} error={errors.address} />
          <TextField label="City" autoComplete="address-level2" value={form.city} onChange={update('city')} error={errors.city} />
          <TextField label="Contact number" type="tel" autoComplete="tel" hint="For example 09171234567" value={form.contactNumber} onChange={update('contactNumber')} error={errors.contactNumber} />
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

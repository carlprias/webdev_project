import { useState } from 'react';
import { Link } from 'react-router-dom';
import Alert from '../../components/common/Alert';
import Button from '../../components/common/Button';
import PasswordField from '../../components/forms/PasswordField';
import PersonalInfoForm from '../../components/forms/PersonalInfoForm';
import { useAuth } from '../../contexts/AuthContext';
import { accountService } from '../../services/profileService';
import { parseApiError } from '../../utils/errors';
import { ROLE_LABELS } from '../../utils/roles';
import { passwordMissing } from '../../utils/validation';

function ChangePasswordForm() {
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);
  const update = (name) => (e) => { setForm((f) => ({ ...f, [name]: e.target.value })); setSuccess(''); };

  const submit = async (e) => {
    e.preventDefault();
    const next = {};
    if (!form.currentPassword) next.currentPassword = 'Enter your current password.';
    if (!form.newPassword) next.newPassword = 'New password is required.';
    else if (passwordMissing(form.newPassword).length) next.newPassword = `Password needs ${passwordMissing(form.newPassword).join(', ')}.`;
    else if (form.newPassword === form.currentPassword) next.newPassword = 'Choose a password different from your current one.';
    if (!form.confirmPassword) next.confirmPassword = 'Confirm your new password.';
    else if (form.confirmPassword !== form.newPassword) next.confirmPassword = 'Passwords do not match.';
    setErrors(next);
    setFormError('');
    setSuccess('');
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      const res = await accountService.changePassword(form);
      setSuccess(res.message);
      setForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
    } catch (err) {
      const parsed = parseApiError(err);
      setFormError(parsed.message);
      setErrors(parsed.fieldErrors);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="stack" style={{ maxWidth: 420 }}>
      <Alert type="error">{formError}</Alert>
      <Alert type="success">{success}</Alert>
      <PasswordField label="Current password" autoComplete="current-password" value={form.currentPassword} onChange={update('currentPassword')} error={errors.currentPassword} />
      <PasswordField label="New password" autoComplete="new-password" showStrength value={form.newPassword} onChange={update('newPassword')} error={errors.newPassword} hint="8+ characters with upper and lower case, a number and a symbol." />
      <PasswordField label="Confirm new password" autoComplete="new-password" value={form.confirmPassword} onChange={update('confirmPassword')} error={errors.confirmPassword} />
      <Button type="submit" loading={busy}>Change password</Button>
    </form>
  );
}

export default function AccountSettingsPage() {
  const { user, setUser } = useAuth();
  return (
    <>
      <div className="page-head"><h1>Account settings</h1><p>Manage how you sign in and your contact details.</p></div>

      <section className="card section-card">
        <h2>Sign-in details</h2>
        <dl className="detail-grid">
          <div><dt>Email address</dt><dd>{user.email}</dd></div>
          <div><dt>Account type</dt><dd><span className={`badge badge-role badge-role-${user.role}`}>{ROLE_LABELS[user.role]}</span></dd></div>
        </dl>
        <p className="field-hint" style={{ marginTop: 12 }}>Your email and account type are managed by the campus administrators.</p>
      </section>

      {user.role === 'student' ? (
        <section className="card section-card">
          <h2>Personal information</h2>
          <p>Edit your name, address and contact details on <Link to="/student/profile">My profile</Link>.</p>
        </section>
      ) : (
        <section className="card section-card">
          <h2>Personal information</h2>
          <PersonalInfoForm initial={user} submit={accountService.updateProfile} onSaved={(res) => setUser(res.user)} />
        </section>
      )}

      <section className="card section-card">
        <h2>Change password</h2>
        <p className="muted">Changing your password signs you out on your other devices.</p>
        <ChangePasswordForm />
      </section>
    </>
  );
}

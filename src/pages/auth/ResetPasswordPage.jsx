import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import Alert from '../../components/common/Alert';
import Button from '../../components/common/Button';
import PasswordField from '../../components/forms/PasswordField';
import { authService } from '../../services/authService';
import { parseApiError } from '../../utils/errors';
import { passwordMissing } from '../../utils/validation';

export default function ResetPasswordPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const state = location.state || {};
  const [form, setForm] = useState({ password: '', confirmPassword: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [loading, setLoading] = useState(false);

  if (!state.email) return <Navigate to="/forgot-password" replace />;

  const submit = async (e) => {
    e.preventDefault();
    const next = {};
    if (!form.password) next.password = 'Password is required.';
    else if (passwordMissing(form.password).length) next.password = `Password needs ${passwordMissing(form.password).join(', ')}.`;
    if (!form.confirmPassword) next.confirmPassword = 'Confirm your password.';
    else if (form.confirmPassword !== form.password) next.confirmPassword = 'Passwords do not match.';
    setErrors(next);
    setFormError('');
    if (Object.keys(next).length) return;

    setLoading(true);
    try {
      await authService.resetPassword({ email: state.email, ...form });
      navigate('/login', { replace: true, state: { notice: 'Password updated. Sign in with your new password.' } });
    } catch (err) {
      const parsed = parseApiError(err);
      setFormError(parsed.message);
      setErrors(parsed.fieldErrors);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-card">
      <h1>Choose a new password</h1>
      <p className="lead">Setting a new password for <strong>{state.email}</strong>. You will be signed out everywhere after this change.</p>
      <Alert type="error">{formError}</Alert>
      <form onSubmit={submit} noValidate className="stack">
        <PasswordField label="New password" autoComplete="new-password" showStrength value={form.password} onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))} error={errors.password} hint="8+ characters with upper and lower case, a number and a symbol." />
        <PasswordField label="Confirm new password" autoComplete="new-password" value={form.confirmPassword} onChange={(e) => setForm((f) => ({ ...f, confirmPassword: e.target.value }))} error={errors.confirmPassword} />
        <Button type="submit" block loading={loading}>Update password</Button>
      </form>
      <div className="auth-footer"><p><Link to="/login">Back to sign in</Link></p></div>
    </div>
  );
}

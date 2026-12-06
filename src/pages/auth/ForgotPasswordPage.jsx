import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Alert from '../../components/common/Alert';
import Button from '../../components/common/Button';
import TextField from '../../components/forms/TextField';
import { authService } from '../../services/authService';
import { parseApiError } from '../../utils/errors';
import { EMAIL_RE } from '../../utils/validation';

export default function ForgotPasswordPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setFormError('');
    if (!EMAIL_RE.test(email.trim())) { setError('Enter a valid email address.'); return; }
    setError('');
    setLoading(true);
    try {
      const res = await authService.forgotPassword(email.trim());
      navigate('/reset-password', { state: { email: email.trim().toLowerCase(), expiresInSeconds: res.expiresInSeconds, resendAvailableInSeconds: res.resendAvailableInSeconds } });
    } catch (err) {
      setFormError(parseApiError(err).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-card">
      <h1>Forgot your password?</h1>
      <p className="lead">Enter your registered email and we will send a verification code.</p>
      <Alert type="error">{formError}</Alert>
      <form onSubmit={submit} noValidate className="stack">
        <TextField label="Email address" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} error={error} autoFocus />
        <Button type="submit" block loading={loading}>Send code</Button>
      </form>
      <div className="auth-footer"><p><Link to="/login">Back to sign in</Link></p></div>
    </div>
  );
}

import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import Alert from '../../components/common/Alert';
import Button from '../../components/common/Button';
import TextField from '../../components/forms/TextField';
import PasswordField from '../../components/forms/PasswordField';
import OtpVerifyForm from '../../components/forms/OtpVerifyForm';
import { useAuth } from '../../contexts/AuthContext';
import { authService } from '../../services/authService';
import { parseApiError } from '../../utils/errors';
import { dashboardFor } from '../../utils/roles';
import { EMAIL_RE } from '../../utils/validation';

/** The single login card for every account type. There is intentionally no role selector. */
export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { setUser } = useAuth();

  const [step, setStep] = useState('credentials');
  const [form, setForm] = useState({ email: '', password: '', rememberMe: false });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [loading, setLoading] = useState(false);
  const [otpMeta, setOtpMeta] = useState({ expiresInSeconds: 0, resendAvailableInSeconds: 0 });

  const notice = location.state?.notice;
  const update = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  const submitCredentials = async (e) => {
    e.preventDefault();
    const next = {};
    if (!form.email.trim()) next.email = 'Email address is required.';
    else if (!EMAIL_RE.test(form.email.trim())) next.email = 'Enter a valid email address.';
    if (!form.password) next.password = 'Password is required.';
    setErrors(next);
    setFormError('');
    if (Object.keys(next).length) return;

    setLoading(true);
    try {
      const res = await authService.login(form.email.trim(), form.password);
      setOtpMeta({ expiresInSeconds: res.expiresInSeconds || 0, resendAvailableInSeconds: res.resendAvailableInSeconds || 0 });
      setStep('otp');
    } catch (err) {
      const parsed = parseApiError(err);
      if (parsed.code === 'EMAIL_NOT_VERIFIED') {
        navigate('/verify-email', { state: { email: form.email.trim().toLowerCase(), notice: parsed.message } });
        return;
      }
      setFormError(parsed.message);
      setErrors(parsed.fieldErrors);
    } finally {
      setLoading(false);
    }
  };

  const verifyOtp = async (otp) => {
    const res = await authService.verifyLoginOtp(form.email.trim().toLowerCase(), otp, form.rememberMe);
    setUser(res.user);
    // The destination always comes from the role stored on the server. A saved page is only reused if it belongs to that role.
    let from = location.state?.from?.pathname;
    const publicPosting = from && /^\/opportunities\/(\d+)$/.exec(from);
    if (publicPosting && res.user.role === 'student') from = `/student/opportunities/${publicPosting[1]}`;
    const target = from && from.startsWith(`/${res.user.role}/`) ? from : res.redirectTo || dashboardFor(res.user.role);
    navigate(target, { replace: true });
  };

  if (step === 'otp') {
    return (
      <div className="auth-card">
        <Link className="auth-back-link" to="/">← Back to home</Link>
        <h1>Check your email</h1>
        <p className="lead">Enter the code to finish signing in.</p>
        <OtpVerifyForm
          email={form.email.trim().toLowerCase()}
          purpose="login"
          expiresInSeconds={otpMeta.expiresInSeconds}
          resendAvailableInSeconds={otpMeta.resendAvailableInSeconds}
          onVerify={verifyOtp}
          submitLabel="Verify and sign in"
        />
        <div className="auth-footer">
          <Button variant="ghost" small onClick={() => { setStep('credentials'); setForm((f) => ({ ...f, password: '' })); }}>Use a different account</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-card">
      <Link className="auth-back-link" to="/">← Back to home</Link>
      <h1>Sign in</h1>
      <p className="lead">Welcome to the Campus Internship and Job Portal.</p>
      <Alert type="success">{notice}</Alert>
      <Alert type="error">{formError}</Alert>
      <form onSubmit={submitCredentials} noValidate className="stack">
        <TextField label="Email address" type="email" autoComplete="email" value={form.email} onChange={update('email')} error={errors.email} autoFocus />
        <PasswordField label="Password" autoComplete="current-password" value={form.password} onChange={update('password')} error={errors.password} />
        <div className="form-row">
          <label className="checkbox"><input type="checkbox" checked={form.rememberMe} onChange={update('rememberMe')} /> Remember me</label>
          <Link to="/forgot-password">Forgot password?</Link>
        </div>
        <Button type="submit" block loading={loading}>Sign in</Button>
      </form>
      <div className="auth-footer">
        <p>New student? <Link to="/register">Create an account</Link></p>
      </div>
    </div>
  );
}

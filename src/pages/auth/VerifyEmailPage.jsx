import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import Alert from '../../components/common/Alert';
import OtpVerifyForm from '../../components/forms/OtpVerifyForm';
import { authService } from '../../services/authService';

export default function VerifyEmailPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const state = location.state || {};
  const email = (state.email || params.get('email') || '').trim().toLowerCase();

  if (!email) return <Navigate to="/register" replace />;

  const verify = async (otp) => {
    await authService.verifyRegistration(email, otp);
    navigate('/login', { replace: true, state: { notice: 'Email verified. Sign in to continue.' } });
  };

  return (
    <div className="auth-card">
      <h1>Verify your email</h1>
      <p className="lead">Confirm your address to activate your account.</p>
      <Alert type="info">{state.notice}</Alert>
      <OtpVerifyForm
        email={email}
        purpose="registration"
        expiresInSeconds={state.expiresInSeconds ?? 0}
        resendAvailableInSeconds={state.resendAvailableInSeconds ?? 0}
        onVerify={verify}
        submitLabel="Verify email"
      />
      <div className="auth-footer"><p>Wrong address? <Link to="/register">Start over</Link></p></div>
    </div>
  );
}

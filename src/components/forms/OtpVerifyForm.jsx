import { useState } from 'react';
import Alert from '../common/Alert';
import Button from '../common/Button';
import OtpInput from './OtpInput';
import useCountdown, { formatClock } from '../../hooks/useCountdown';
import { authService } from '../../services/authService';
import { parseApiError } from '../../utils/errors';

/**
 * Shared OTP step used by login, email verification and password reset.
 * onVerify(otp) must perform the API call and throw on failure.
 */
export default function OtpVerifyForm({ email, purpose, expiresInSeconds, resendAvailableInSeconds, onVerify, submitLabel = 'Verify code' }) {
  const [otp, setOtp] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [expiresIn, restartExpiry] = useCountdown(expiresInSeconds || 0);
  const [cooldown, restartCooldown] = useCountdown(resendAvailableInSeconds || 0);

  const submit = async (e) => {
    e.preventDefault();
    setNotice('');
    if (otp.length !== 6) { setError('Enter the 6-digit code.'); return; }
    setSubmitting(true);
    setError('');
    try {
      await onVerify(otp);
    } catch (err) {
      const parsed = parseApiError(err);
      setError(parsed.message);
      if (['OTP_LOCKED', 'OTP_EXPIRED', 'OTP_INVALID'].includes(parsed.code) || parsed.code === 'OTP_INCORRECT') setOtp('');
      if (['OTP_LOCKED', 'OTP_EXPIRED'].includes(parsed.code)) restartExpiry(0);
      setSubmitting(false);
    }
  };

  const resend = async () => {
    setResending(true);
    setError('');
    setNotice('');
    try {
      const res = await authService.resendOtp(email, purpose);
      if (res.expiresInSeconds) {
        restartExpiry(res.expiresInSeconds);
        restartCooldown(res.resendAvailableInSeconds);
        setOtp('');
        setNotice('A new code is on its way. Earlier codes no longer work.');
      } else {
        setNotice('No new code could be sent. Go back and start again.');
      }
    } catch (err) {
      const parsed = parseApiError(err);
      if (parsed.code === 'OTP_COOLDOWN') restartCooldown(parsed.data.retryAfterSeconds || 30);
      setError(parsed.message);
    } finally {
      setResending(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate>
      <p className="otp-help">We sent a 6-digit code to <strong>{email}</strong>.</p>
      <Alert type="error">{error}</Alert>
      <Alert type="success">{notice}</Alert>
      <OtpInput value={otp} onChange={setOtp} disabled={submitting} error={!!error} />
      <p className="resend-row" style={{ marginTop: 16 }} aria-live="polite">
        {expiresIn > 0
          ? <>Code expires in <span className="countdown">{formatClock(expiresIn)}</span></>
          : 'This code has expired. Request a new one.'}
      </p>
      <div className="form-actions">
        <Button type="submit" block loading={submitting} disabled={otp.length !== 6 || expiresIn <= 0}>{submitLabel}</Button>
        <div className="resend-row">
          {cooldown > 0
            ? <>You can request a new code in <span className="countdown">{cooldown}s</span></>
            : <Button variant="ghost" small loading={resending} onClick={resend}>Resend code</Button>}
        </div>
      </div>
    </form>
  );
}

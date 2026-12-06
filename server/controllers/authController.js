const asyncHandler = require('../utils/asyncHandler');
const v = require('../validators/authValidators');
const auth = require('../services/authService');
const { setAuthCookies, clearAuthCookies, verifyAccessToken } = require('../utils/tokens');

const ip = (req) => req.ip;
const ctx = (req) => ({ ip: req.ip, userAgent: req.get('user-agent') });

exports.register = asyncHandler(async (req, res) => {
  const result = await auth.register(v.validateRegistration(req.body, { requireDateOfBirth: true }), ip(req));
  res.status(201).json({ message: 'Account created. Check your email for a verification code.', ...result });
});

exports.verifyRegistration = asyncHandler(async (req, res) => {
  await auth.verifyRegistration(v.validateEmailOtp(req.body), ip(req));
  res.json({ message: 'Email verified. You can now sign in.' });
});

exports.login = asyncHandler(async (req, res) => {
  const result = await auth.login(v.validateLogin(req.body), ip(req));
  res.json({ message: 'We sent a 6-digit code to your email.', otpRequired: true, ...result });
});

exports.verifyLoginOtp = asyncHandler(async (req, res) => {
  const result = await auth.verifyLoginOtp(v.validateEmailOtp(req.body), ctx(req));
  setAuthCookies(res, result);
  res.json({ message: 'Signed in.', user: result.user, redirectTo: result.redirectTo });
});

exports.resendOtp = asyncHandler(async (req, res) => {
  res.json(await auth.resendOtp(v.validateResend(req.body)));
});

exports.forgotPassword = asyncHandler(async (req, res) => {
  res.json(await auth.forgotPassword(v.validateForgotPassword(req.body), ip(req)));
});

exports.verifyResetOtp = asyncHandler(async (req, res) => {
  const { email, otp } = v.validateEmailOtp(req.body);
  res.json(await auth.verifyResetOtp({ email, otp }, ip(req)));
});

exports.resetPassword = asyncHandler(async (req, res) => {
  await auth.resetPassword(v.validateResetPassword(req.body), ip(req));
  clearAuthCookies(res);
  res.json({ message: 'Password updated. Sign in with your new password.' });
});

exports.refresh = asyncHandler(async (req, res) => {
  const result = await auth.refreshSession(req.cookies.refresh_token, ctx(req));
  setAuthCookies(res, result);
  res.json({ user: result.user });
});

exports.logout = asyncHandler(async (req, res) => {
  let sessionId = null;
  let userId = null;
  const token = req.cookies.access_token;
  if (token) {
    try {
      const payload = verifyAccessToken(token);
      sessionId = payload.sid;
      userId = payload.sub;
    } catch { /* expired token: still revoke by refresh cookie */ }
  }
  await auth.logout({ sessionId, refreshToken: req.cookies.refresh_token }, ip(req), userId);
  clearAuthCookies(res);
  res.json({ message: 'Signed out.' });
});

exports.me = asyncHandler(async (req, res) => {
  res.json({ user: await auth.getCurrentUser(req.user.id) });
});

const router = require('express').Router();
const c = require('../controllers/authController');
const { authenticate } = require('../middleware/auth');
const { loginLimiter, otpLimiter, registerLimiter, passwordResetLimiter } = require('../middleware/rateLimiters');

router.post('/register', registerLimiter, c.register);
router.post('/verify-registration', otpLimiter, c.verifyRegistration);
router.post('/login', loginLimiter, c.login);
router.post('/verify-login-otp', otpLimiter, c.verifyLoginOtp);
router.post('/resend-otp', otpLimiter, c.resendOtp);
router.post('/forgot-password', passwordResetLimiter, c.forgotPassword);
router.post('/verify-reset-otp', otpLimiter, c.verifyResetOtp);
router.post('/reset-password', passwordResetLimiter, c.resetPassword);
router.post('/refresh', otpLimiter, c.refresh);
router.post('/logout', c.logout);
router.get('/me', authenticate, c.me);

module.exports = router;

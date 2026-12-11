const router = require('express').Router();
const c = require('../controllers/authController');
const { authenticate } = require('../middleware/auth');
const { loginLimiter, refreshLimiter, registerLimiter, passwordResetLimiter } = require('../middleware/rateLimiters');

router.post('/register', registerLimiter, c.register);
router.post('/login', loginLimiter, c.login);
router.post('/forgot-password', passwordResetLimiter, c.forgotPassword);
router.post('/reset-password', passwordResetLimiter, c.resetPassword);
router.post('/refresh', refreshLimiter, c.refresh);
router.post('/logout', c.logout);
router.get('/me', authenticate, c.me);

module.exports = router;

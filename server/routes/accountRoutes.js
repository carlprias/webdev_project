const router = require('express').Router();
const c = require('../controllers/accountController');
const { authenticate } = require('../middleware/auth');
const { loginLimiter } = require('../middleware/rateLimiters');

router.use(authenticate);
router.put('/profile', c.updateProfile);
router.put('/password', loginLimiter, c.changePassword);

module.exports = router;

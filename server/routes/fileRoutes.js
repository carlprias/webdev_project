const router = require('express').Router();
const c = require('../controllers/fileController');
const { authenticate } = require('../middleware/auth');

// Organization logos are public branding shown on public posting pages.
router.get('/logo/:userId', c.logo);

// Personal files require a session and an ownership check in the controller.
router.get('/photo/:userId', authenticate, c.photo);
router.get('/resume/:userId', authenticate, c.resume);

module.exports = router;

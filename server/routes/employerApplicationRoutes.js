const router = require('express').Router();
const c = require('../controllers/employerApplicationController');
const { authenticate, authorize } = require('../middleware/auth');
const { uploadSingle } = require('../services/fileService');

router.use(authenticate, authorize('student'));
router.get('/mine', c.mine);
router.post('/', uploadSingle('logo', true), c.submit);

module.exports = router;

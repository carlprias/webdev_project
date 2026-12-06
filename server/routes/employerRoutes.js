const router = require('express').Router();
const c = require('../controllers/employerController');
const { authenticate, authorize } = require('../middleware/auth');
const p = require('../controllers/postingController');
const t = require('../controllers/applicationTrackingController');
const { uploadSingle } = require('../services/fileService');

router.use(authenticate, authorize('employer'));
router.get('/dashboard', p.dashboard);
router.get('/jobs', p.listOwn);
router.get('/jobs/:id', p.getOwn);
router.get('/jobs/:id/applications', t.listForPosting);
const an = require('../controllers/analyticsController');
router.get('/analytics', an.employer);
router.get('/reports/applicants.csv', an.employerApplicantsCsv);
router.get('/profile', c.getProfile);
router.put('/profile', c.updateProfile);
router.post('/logo', uploadSingle('logo'), c.uploadLogo);

module.exports = router;

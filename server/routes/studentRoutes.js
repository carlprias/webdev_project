const router = require('express').Router();
const c = require('../controllers/studentController');
const t = require('../controllers/applicationTrackingController');
const { authenticate, authorize } = require('../middleware/auth');
const { uploadSingle } = require('../services/fileService');

router.use(authenticate, authorize('student'));
router.get('/dashboard', c.dashboard);
router.get('/applications', t.list);
router.get('/applications/:id', t.get);
router.get('/profile', c.getProfile);
router.put('/profile', c.updateProfile);
router.post('/resume', uploadSingle('resume'), c.uploadResume);
router.delete('/resume', c.deleteResume);
router.post('/photo', uploadSingle('photo'), c.uploadPhoto);

// Phase 10
router.get('/saved', c.listSaved);
router.put('/saved/:jobId', c.saveJob);
router.delete('/saved/:jobId', c.unsaveJob);
router.get('/documents', c.listDocuments);
router.post('/documents', uploadSingle('library'), c.addDocument);
router.get('/documents/:id/download', c.downloadDocument);
router.delete('/documents/:id', c.deleteDocument);

module.exports = router;

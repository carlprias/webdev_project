const router = require('express').Router();
const c = require('../controllers/applicationController');
const t = require('../controllers/applicationTrackingController');
const { authenticate, authorize } = require('../middleware/auth');
const { uploadFields } = require('../services/fileService');
const { MAX_DOCUMENTS } = require('../validators/applicationValidators');

router.use(authenticate);
// Students submit applications (multipart: fields + "resume" (0-1 file) + "documents" (0-8 files)).
router.post('/', authorize('student'), uploadFields('application', { resume: 1, documents: MAX_DOCUMENTS, selfie: 1 }), c.submit);
// Tracking: lists and details are scoped by role (students: own; employers: their postings; admins: all).
router.get('/', authorize('employer', 'admin'), t.list);
router.get('/:id', authorize('employer', 'admin'), t.get);
router.get('/:id/history', authorize('employer', 'admin'), t.history);
router.patch('/:id/status', authorize('employer'), t.updateStatus);
router.patch('/:id/resubmission', authorize('admin'), c.setResubmission);
router.delete('/:id/selfie', authorize('student'), c.deleteSelfie);
// File access is checked per application: owner student, owner employer, or admin.
router.get('/:id/resume', authorize('employer', 'admin'), c.resume);
router.get('/:id/documents/:docId', authorize('student', 'employer', 'admin'), c.document);

module.exports = router;

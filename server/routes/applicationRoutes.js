const router = require('express').Router();
const c = require('../controllers/applicationController');
const t = require('../controllers/applicationTrackingController');
const { authenticate, authorize } = require('../middleware/auth');
const { uploadFields } = require('../services/fileService');
const { MAX_DOCUMENTS } = require('../validators/applicationValidators');

router.use(authenticate);
// Students and approved employers may apply to other organizations' postings.
router.post('/', authorize('student', 'employer'), uploadFields('application', { resume: 1, documents: MAX_DOCUMENTS, selfie: 1 }), c.submit);
// Employer and admin tracking is scoped to the employer's postings; applicant tracking lives under /students/applications.
router.get('/', authorize('employer', 'admin'), t.list);
router.get('/:id', authorize('employer', 'admin'), t.get);
router.get('/:id/history', authorize('employer', 'admin'), t.history);
router.patch('/:id/status', authorize('employer'), t.updateStatus);
router.patch('/:id/resubmission', authorize('admin'), c.setResubmission);
router.delete('/:id/selfie', authorize('student', 'employer'), c.deleteSelfie);
// File access is checked per application: owner student, owner employer, or admin.
router.get('/:id/resume', authorize('student', 'employer', 'admin'), c.resume);
router.get('/:id/documents/:docId', authorize('student', 'employer', 'admin'), c.document);

module.exports = router;

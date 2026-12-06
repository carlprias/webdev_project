const router = require('express').Router();
const c = require('../controllers/jobController');
const p = require('../controllers/postingController');
const { authenticate, authorize, optionalAuth } = require('../middleware/auth');

// Public browsing
router.get('/', optionalAuth, c.list);
router.get('/:id', optionalAuth, c.get);

// Posting management. Employers act on their own postings; administrators may edit, close, reopen or delete any posting.
router.post('/', authenticate, authorize('employer'), p.create);
router.put('/:id', authenticate, authorize('employer', 'admin'), p.update);
router.patch('/:id/status', authenticate, authorize('employer', 'admin'), p.setStatus);
router.delete('/:id', authenticate, authorize('employer', 'admin'), p.remove);

module.exports = router;

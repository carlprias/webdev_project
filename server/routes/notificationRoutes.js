const router = require('express').Router();
const c = require('../controllers/notificationController');
const { authenticate } = require('../middleware/auth');

router.use(authenticate);
router.get('/', c.list);
router.get('/unread-count', c.unreadCount);
router.patch('/read-all', c.markAllRead); // declared before "/:id/read" so "read-all" is never treated as an id
router.patch('/:id/read', c.markRead);

module.exports = router;

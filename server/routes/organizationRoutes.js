const router = require('express').Router();
const c = require('../controllers/organizationController');

// Public: anyone can see which organizations are hiring.
router.get('/', c.list);
router.get('/:id', c.get);

module.exports = router;

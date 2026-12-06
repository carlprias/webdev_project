const router = require('express').Router();

router.get('/health', (req, res) => res.json({ status: 'ok', time: new Date().toISOString() }));
router.use('/auth', require('./authRoutes'));
router.get('/settings/public', require('../controllers/adminController').publicSettings);
router.use('/account', require('./accountRoutes'));
router.use('/jobs', require('./jobRoutes'));
router.use('/applications', require('./applicationRoutes'));
router.use('/notifications', require('./notificationRoutes'));
router.use('/students', require('./studentRoutes'));
router.use('/employer', require('./employerRoutes'));
router.use('/employer-applications', require('./employerApplicationRoutes'));
router.use('/organizations', require('./organizationRoutes'));
router.use('/files', require('./fileRoutes'));
router.use('/admin', require('./adminRoutes'));

module.exports = router;

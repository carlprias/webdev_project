const router = require('express').Router();
const c = require('../controllers/adminUserController');
const a = require('../controllers/adminController');
const employerApplications = require('../controllers/employerApplicationController');
const { authenticate, authorize } = require('../middleware/auth');

router.use(authenticate, authorize('admin'));
router.get('/users', c.list);
router.post('/users', c.create);
router.get('/users/:id', c.get);
router.put('/users/:id', c.update);
router.patch('/users/:id/status', c.setStatus);
router.patch('/users/:id/role', c.setRole);
router.patch('/users/:id/verification', c.setVerification);
router.get('/employer-applications', employerApplications.list);
router.patch('/employer-applications/:id', employerApplications.review);


// Phase 9: monitoring and oversight
router.get('/dashboard', a.dashboard);
router.get('/jobs', a.listJobs);
router.get('/jobs/:id', a.getJob);
router.post('/jobs/:id/remove', a.removeJob);
router.post('/jobs/:id/restore', a.restoreJob);
router.get('/applications', a.listApplications);
router.get('/status-changes', a.statusChanges);
router.get('/activity-logs', a.activityLogs);
const an = require('../controllers/analyticsController');
router.get('/analytics', an.admin);
router.get('/reports/:type.csv', an.adminReportCsv);
router.get('/settings', a.getSettings);
router.put('/settings', a.updateSettings);
router.post('/maintenance/close-expired', a.closeExpired);
router.post('/maintenance/send-reminders', a.sendReminders);

module.exports = router;

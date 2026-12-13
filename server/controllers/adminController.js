const asyncHandler = require('../utils/asyncHandler');
const dashboard = require('../services/adminDashboardService');
const postings = require('../services/adminPostingService');
const monitoring = require('../services/adminMonitoringService');
const tracking = require('../services/applicationTrackingService');
const maintenance = require('../services/maintenanceService');
const settings = require('../services/settingsService');

exports.dashboard = asyncHandler(async (req, res) => res.json(await dashboard.getDashboard()));
exports.listJobs = asyncHandler(async (req, res) => res.json(await postings.listPostings(req.query)));
exports.getJob = asyncHandler(async (req, res) => res.json({ posting: await postings.getPosting(req.params.id) }));
exports.removeJob = asyncHandler(async (req, res) => res.json({ message: 'Posting removed. The employer was told why.', posting: await postings.removePosting(req.user, req.params.id, req.body?.reason, req.ip) }));
exports.restoreJob = asyncHandler(async (req, res) => res.json({ message: 'Posting restored.', posting: await postings.restorePosting(req.user, req.params.id, req.ip) }));
exports.deleteJob = asyncHandler(async (req, res) => {
  const posting = await postings.deletePosting(req.user, req.params.id, req.ip);
  res.json({ message: 'Posting permanently deleted.', posting });
});
exports.listApplications = asyncHandler(async (req, res) => res.json(await tracking.listApplications(req.user, req.query)));
exports.statusChanges = asyncHandler(async (req, res) => res.json(await monitoring.listStatusChanges(req.query)));
exports.activityLogs = asyncHandler(async (req, res) => res.json(await monitoring.listActivityLogs(req.query)));
exports.getSettings = asyncHandler(async (req, res) => res.json(await maintenance.getSettingsOverview()));
exports.updateSettings = asyncHandler(async (req, res) => {
  await settings.update(req.user, req.body, req.ip);
  res.json({ message: 'Settings saved.', ...(await maintenance.getSettingsOverview()) });
});
exports.closeExpired = asyncHandler(async (req, res) => res.json(await maintenance.runCloseExpired(req.user, req.ip)));
exports.sendReminders = asyncHandler(async (req, res) => res.json(await maintenance.runReminders(req.user, req.ip)));
exports.publicSettings = asyncHandler(async (req, res) => res.json({ registrationEnabled: await settings.get('registrationEnabled') }));

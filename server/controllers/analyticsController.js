const asyncHandler = require('../utils/asyncHandler');
const analytics = require('../services/analyticsService');
const { sendCsv } = require('../utils/csv');
const { logActivity } = require('../services/activityService');

exports.employer = asyncHandler(async (req, res) => res.json(await analytics.employerAnalytics(req.user.id, req.query.days)));
exports.admin = asyncHandler(async (req, res) => res.json(await analytics.adminAnalytics(req.query.days)));

exports.employerApplicantsCsv = asyncHandler(async (req, res) => {
  const r = await analytics.employerApplicantsExport(req.user.id, req.query);
  await logActivity({ userId: req.user.id, action: 'REPORT_EXPORTED', description: `Exported ${r.rows.length} applicant record(s) to CSV.`, ip: req.ip });
  sendCsv(res, r.filename, r.headers, r.rows);
});

exports.adminReportCsv = asyncHandler(async (req, res) => {
  const r = await analytics.adminExport(req.params.type, req.query);
  await logActivity({ userId: req.user.id, action: 'REPORT_EXPORTED', description: `Exported the ${req.params.type} report (${r.rows.length} row(s)) to CSV.`, ip: req.ip });
  sendCsv(res, r.filename, r.headers, r.rows);
});

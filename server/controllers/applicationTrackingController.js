const asyncHandler = require('../utils/asyncHandler');
const HttpError = require('../utils/httpError');
const tracking = require('../services/applicationTrackingService');
const { query } = require('../config/db');

exports.list = asyncHandler(async (req, res) => res.json(await tracking.listApplications(req.user, req.query)));
exports.get = asyncHandler(async (req, res) => res.json({ application: await tracking.getApplication(req.user, req.params.id) }));
exports.listMine = asyncHandler(async (req, res) => res.json(await tracking.listApplications(req.user, req.query, { asApplicant: true })));
exports.getMine = asyncHandler(async (req, res) => res.json({ application: await tracking.getApplication(req.user, req.params.id, { asApplicant: true }) }));
exports.history = asyncHandler(async (req, res) => res.json({ history: await tracking.getHistory(req.user, req.params.id) }));
exports.updateStatus = asyncHandler(async (req, res) => {
  const application = await tracking.updateStatus(req.user, req.params.id, req.body?.status, req.body?.remarks, req.body?.interviewScheduledAt, req.ip);
  res.json({ message: 'Application status updated.', application });
});

// Applicants of one of the employer's own postings. Someone else's posting does not exist as far as this employer can tell.
exports.listForPosting = asyncHandler(async (req, res) => {
  if (!/^\d{1,18}$/.test(req.params.id)) throw new HttpError(404, 'Posting not found.', 'NOT_FOUND');
  const own = await query('SELECT 1 FROM job_postings WHERE id = $1 AND employer_id = $2', [req.params.id, req.user.id]);
  if (!own.rowCount) throw new HttpError(404, 'Posting not found.', 'NOT_FOUND');
  res.json(await tracking.listApplications(req.user, { ...req.query, jobId: req.params.id }));
});

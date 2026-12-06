const asyncHandler = require('../utils/asyncHandler');
const jobs = require('../services/jobService');

exports.list = asyncHandler(async (req, res) => res.json(await jobs.listJobs(req.query, req.user)));
exports.get = asyncHandler(async (req, res) => res.json({ job: await jobs.getJob(req.params.id, req.user) }));

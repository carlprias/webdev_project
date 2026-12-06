const asyncHandler = require('../utils/asyncHandler');
const postings = require('../services/postingService');

exports.create = asyncHandler(async (req, res) => {
  const posting = await postings.createPosting(req.user, req.body, req.ip);
  res.status(201).json({ message: posting.postingStatus === 'open' ? 'Posting published.' : 'Draft saved.', posting });
});
exports.update = asyncHandler(async (req, res) => {
  res.json({ message: 'Posting saved.', posting: await postings.updatePosting(req.user, req.params.id, req.body, req.ip) });
});
exports.setStatus = asyncHandler(async (req, res) => {
  const posting = await postings.setStatus(req.user, req.params.id, req.body?.status, { deadline: req.body?.deadline }, req.ip);
  res.json({ message: posting.postingStatus === 'open' ? 'Posting is open for applications.' : 'Posting closed.', posting });
});
exports.remove = asyncHandler(async (req, res) => {
  await postings.deletePosting(req.user, req.params.id, req.ip);
  res.json({ message: 'Posting deleted.' });
});
exports.listOwn = asyncHandler(async (req, res) => res.json(await postings.listOwnPostings(req.user, req.query)));
exports.getOwn = asyncHandler(async (req, res) => res.json({ posting: await postings.getOwnPosting(req.user, req.params.id) }));
exports.dashboard = asyncHandler(async (req, res) => res.json(await postings.employerDashboard(req.user)));

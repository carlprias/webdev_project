const asyncHandler = require('../utils/asyncHandler');
const HttpError = require('../utils/httpError');
const profiles = require('../services/profileService');
const files = require('../services/fileService');
const { query } = require('../config/db');

const parseId = (v) => {
  if (!/^\d{1,18}$/.test(v)) throw new HttpError(404, 'File not found.', 'NOT_FOUND');
  return v;
};
// A student's own files, or an administrator. Employer access to applicants' files is added with application ownership checks in Phase 7.
const ownerOrAdmin = (req, id) => {
  if (req.user.role !== 'admin' && String(req.user.id) !== String(id)) throw new HttpError(403, 'You do not have permission to view this file.', 'FORBIDDEN');
};

exports.photo = asyncHandler(async (req, res) => {
  const id = parseId(req.params.userId);
  ownerOrAdmin(req, id);
  files.sendStored(res, await profiles.storedPath('photo', id));
});

exports.resume = asyncHandler(async (req, res) => {
  const id = parseId(req.params.userId);
  ownerOrAdmin(req, id);
  const u = (await query('SELECT last_name FROM users WHERE id = $1', [id])).rows[0];
  files.sendStored(res, await profiles.storedPath('resume', id), { downloadName: `Resume-${u ? u.last_name : id}`, inline: req.query.view === '1' });
});

// Organization logos are shown to every signed-in user (they appear on postings).
exports.logo = asyncHandler(async (req, res) => {
  files.sendStored(res, await profiles.storedPath('logo', parseId(req.params.userId)));
});

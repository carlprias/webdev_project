const asyncHandler = require('../utils/asyncHandler');
const { validateStudentProfile } = require('../validators/profileValidators');
const profiles = require('../services/profileService');
const dashboard = require('../services/studentDashboardService');

exports.getProfile = asyncHandler(async (req, res) => res.json({ profile: await profiles.getStudentProfile(req.user.id) }));

exports.updateProfile = asyncHandler(async (req, res) => {
  const profile = await profiles.updateStudentProfile(req.user.id, validateStudentProfile(req.body), req.ip);
  res.json({ message: 'Profile saved.', profile });
});

exports.uploadResume = asyncHandler(async (req, res) => {
  await profiles.setStudentResume(req.user.id, req.storedFile, req.ip);
  res.status(201).json({ message: 'Resume uploaded.', profile: await profiles.getStudentProfile(req.user.id) });
});

exports.deleteResume = asyncHandler(async (req, res) => {
  await profiles.deleteStudentResume(req.user.id, req.ip);
  res.json({ message: 'Resume deleted.', profile: await profiles.getStudentProfile(req.user.id) });
});

exports.uploadPhoto = asyncHandler(async (req, res) => {
  await profiles.setStudentPhoto(req.user.id, req.storedFile, req.ip);
  res.status(201).json({ message: 'Profile photo updated.', profile: await profiles.getStudentProfile(req.user.id) });
});

exports.dashboard = asyncHandler(async (req, res) => res.json(await dashboard.getDashboard(req.user.id)));

// ---- Phase 10: saved opportunities and the document library ----
const saved = require('../services/savedJobService');
const library = require('../services/studentDocumentService');
const files = require('../services/fileService');

exports.listSaved = asyncHandler(async (req, res) => res.json(await saved.listSaved(req.user.id, req.query)));
exports.saveJob = asyncHandler(async (req, res) => res.json(await saved.save(req.user.id, req.params.jobId)));
exports.unsaveJob = asyncHandler(async (req, res) => res.json(await saved.unsave(req.user.id, req.params.jobId)));

exports.listDocuments = asyncHandler(async (req, res) => res.json(await library.list(req.user.id)));
exports.addDocument = asyncHandler(async (req, res) => {
  const document = await library.add(req.user.id, req.storedFile, req.body, req.ip);
  res.status(201).json({ message: 'Document added to your library.', document });
});
exports.deleteDocument = asyncHandler(async (req, res) => {
  await library.remove(req.user.id, req.params.id, req.ip);
  res.json({ message: 'Document deleted.' });
});
exports.downloadDocument = asyncHandler(async (req, res) => {
  const d = await library.getOwned(req.user.id, req.params.id);
  if (req.query.view === '1') return files.sendStored(res, d.document_path);
  files.sendStored(res, d.document_path, { downloadName: d.original_name.replace(/\.[^.]+$/, '') });
});

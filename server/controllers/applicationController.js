const path = require('path');
const asyncHandler = require('../utils/asyncHandler');
const apps = require('../services/applicationService');
const files = require('../services/fileService');
const { logActivity } = require('../services/activityService');

exports.submit = asyncHandler(async (req, res) => {
  const application = await apps.submitApplication(req.user, req.body, req.storedFiles, req.ip);
  res.status(201).json({ message: application.resubmitted ? 'Application resubmitted.' : 'Application submitted.', application });
});

exports.setResubmission = asyncHandler(async (req, res) => {
  res.json({ message: 'Resubmission setting updated.', application: await apps.setResubmission(req.user, req.params.id, req.body?.allowed, req.ip) });
});

exports.resume = asyncHandler(async (req, res) => {
  const a = await apps.authorizeFileAccess(req.user, req.params.id);
  await logActivity({ userId: req.user.id, action: 'DOCUMENT_DOWNLOADED', description: `Opened resume of application ${a.application_reference}.`, ip: req.ip });
  files.sendStored(res, a.resume_path, { downloadName: `Resume-${a.last_name}-${a.application_reference}` });
});

exports.document = asyncHandler(async (req, res) => {
  const a = await apps.authorizeFileAccess(req.user, req.params.id);
  const doc = await apps.getDocument(req.user, req.params.id, req.params.docId);
  await logActivity({ userId: req.user.id, action: 'DOCUMENT_DOWNLOADED', description: `Opened a document of application ${a.application_reference}.`, ip: req.ip });
  files.sendStored(res, doc.document_path, { downloadName: path.parse(doc.document_name).name, inline: doc.document_type === 'Applicant selfie' && req.query.view === '1' });
});

exports.deleteSelfie = asyncHandler(async (req, res) => {
  res.json(await apps.removeSelfie(req.user, req.params.id, req.ip));
});

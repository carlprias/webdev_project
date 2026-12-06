const asyncHandler = require('../utils/asyncHandler');
const { validateEmployerApplication } = require('../validators/employerApplicationValidators');
const applications = require('../services/employerApplicationService');

exports.mine = asyncHandler(async (req, res) => res.json({ application: await applications.getMine(req.user.id) }));
exports.submit = asyncHandler(async (req, res) => {
  let application;
  try {
    application = await applications.submit(req.user.id, validateEmployerApplication(req.body), req.storedFile, req.ip);
  } catch (err) {
    if (req.storedFile) await require('../services/fileService').deleteStored(req.storedFile.relativePath);
    throw err;
  }
  res.status(201).json({ message: 'Employer application submitted for verification.', application });
});
exports.list = asyncHandler(async (req, res) => res.json(await applications.list(req.query.status || 'pending')));
exports.review = asyncHandler(async (req, res) => {
  const application = await applications.review(req.user, req.params.id, req.body?.decision, req.body?.note, req.ip);
  res.json({ message: `Employer application ${application.status}.`, application });
});

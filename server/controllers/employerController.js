const asyncHandler = require('../utils/asyncHandler');
const { validateEmployerProfile } = require('../validators/profileValidators');
const profiles = require('../services/profileService');

exports.getProfile = asyncHandler(async (req, res) => res.json({ profile: await profiles.getEmployerProfile(req.user.id) }));

exports.updateProfile = asyncHandler(async (req, res) => {
  const profile = await profiles.updateEmployerProfile(req.user.id, validateEmployerProfile(req.body), req.ip);
  res.json({ message: 'Organization profile saved.', profile });
});

exports.uploadLogo = asyncHandler(async (req, res) => {
  await profiles.setEmployerLogo(req.user.id, req.storedFile, req.ip);
  res.status(201).json({ message: 'Logo updated.', profile: await profiles.getEmployerProfile(req.user.id) });
});

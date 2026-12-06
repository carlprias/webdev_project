const asyncHandler = require('../utils/asyncHandler');
const v = require('../validators/authValidators');
const account = require('../services/accountService');

exports.updateProfile = asyncHandler(async (req, res) => {
  const user = await account.updatePersonalInfo(req.user.id, v.validatePersonalInfo(req.body), req.ip);
  res.json({ message: 'Personal information saved.', user });
});

exports.changePassword = asyncHandler(async (req, res) => {
  await account.changePassword(req.user.id, req.user.sessionId, v.validateChangePassword(req.body), req.ip);
  res.json({ message: 'Password changed. Other devices were signed out.' });
});

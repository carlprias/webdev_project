const asyncHandler = require('../utils/asyncHandler');
const HttpError = require('../utils/httpError');
const v = require('../validators/authValidators');
const admin = require('../services/adminUserService');
const files = require('../services/fileService');

const id = (req) => {
  if (!/^\d{1,18}$/.test(req.params.id)) throw new HttpError(404, 'User not found.', 'NOT_FOUND');
  return req.params.id;
};

exports.list = asyncHandler(async (req, res) => res.json(await admin.listUsers(req.query)));
exports.get = asyncHandler(async (req, res) => res.json({ user: await admin.getUser(id(req)) }));
exports.logo = asyncHandler(async (req, res) => files.sendStored(res, await admin.getOrganizationLogo(id(req))));
exports.create = asyncHandler(async (req, res) => {
  const user = await admin.createAccount(req.user, v.validateAdminCreate(req.body), req.ip);
  res.status(201).json({ message: 'Account created. The user was emailed instructions to set a password.', user });
});
exports.update = asyncHandler(async (req, res) => {
  res.json({ message: 'User updated.', user: await admin.updateUser(req.user, id(req), v.validateAdminUserInfo(req.body), req.ip) });
});
exports.setStatus = asyncHandler(async (req, res) => {
  res.json({ message: 'Account status updated.', user: await admin.setStatus(req.user, id(req), req.body?.status, req.ip) });
});
exports.setRole = asyncHandler(async (req, res) => {
  res.json({ message: 'Role updated. The user must sign in again.', user: await admin.setRole(req.user, id(req), req.body?.role, req.body?.organizationName, req.ip) });
});
exports.remove = asyncHandler(async (req, res) => {
  await admin.deleteUser(req.user, id(req), req.ip);
  res.json({ message: 'Account deleted.' });
});

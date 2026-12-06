const asyncHandler = require('../utils/asyncHandler');
const orgs = require('../services/organizationService');

exports.list = asyncHandler(async (req, res) => res.json(await orgs.listOrganizations(req.query)));
exports.get = asyncHandler(async (req, res) => res.json(await orgs.getOrganization(req.params.id)));

const asyncHandler = require('../utils/asyncHandler');
const notifications = require('../services/notificationService');

exports.list = asyncHandler(async (req, res) => res.json(await notifications.listNotifications(req.user, req.query)));
exports.unreadCount = asyncHandler(async (req, res) => res.json({ unreadCount: await notifications.unreadCount(req.user) }));
exports.markRead = asyncHandler(async (req, res) => res.json(await notifications.markRead(req.user, req.params.id)));
exports.markAllRead = asyncHandler(async (req, res) => res.json(await notifications.markAllRead(req.user)));

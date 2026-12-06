const { query } = require('../config/db');

/** Records an audit entry. Never throws: auditing must not break the request that triggered it. */
async function logActivity({ userId = null, action, description = null, ip = null }, client = null) {
  try {
    await (client || { query }).query(
      'INSERT INTO activity_logs (user_id, action, description, ip_address) VALUES ($1, $2, $3, $4)',
      [userId, action, description, ip]
    );
  } catch (err) {
    console.error('Failed to write activity log:', err.message);
  }
}

module.exports = { logActivity };

const { query } = require('../config/db');
const HttpError = require('../utils/httpError');
const { hashPassword, verifyPassword } = require('../utils/password');
const emailService = require('./emailService');
const { logActivity } = require('./activityService');
const { toPublicUser } = require('./authService');

async function updatePersonalInfo(userId, d, ip) {
  const { rows } = await query(
    `UPDATE users SET first_name=$2, last_name=$3, middle_name=$4, address=$5, city=$6, contact_number=$7, sex=$8, gender=$9, age=$10
      WHERE id = $1 RETURNING *`,
    [userId, d.firstName, d.lastName, d.middleName, d.address, d.city, d.contactNumber, d.sex, d.gender, d.age]
  );
  await logActivity({ userId, action: 'ACCOUNT_UPDATED', description: 'Personal information updated.', ip });
  return toPublicUser(rows[0]);
}

async function changePassword(userId, sessionId, { currentPassword, newPassword }, ip) {
  const user = (await query('SELECT * FROM users WHERE id = $1', [userId])).rows[0];
  if (!(await verifyPassword(currentPassword, user.password_hash))) {
    await logActivity({ userId, action: 'PASSWORD_CHANGE_FAILED', description: 'Wrong current password supplied.', ip });
    throw new HttpError(400, 'Your current password is incorrect.', 'VALIDATION_ERROR', { currentPassword: 'Your current password is incorrect.' });
  }
  const hash = await hashPassword(newPassword);
  await query('UPDATE users SET password_hash = $2 WHERE id = $1', [userId, hash]);
  // Sign out every other device; keep the session making this request.
  await query('UPDATE sessions SET revoked_at = NOW() WHERE user_id = $1 AND id <> $2 AND revoked_at IS NULL', [userId, sessionId]);
  await logActivity({ userId, action: 'PASSWORD_CHANGED', description: 'Password changed from account settings.', ip });
  await emailService.sendPasswordChangedEmail(user.email, user.first_name);
}

module.exports = { updatePersonalInfo, changePassword };

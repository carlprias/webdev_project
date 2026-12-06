const crypto = require('crypto');
const { query, withTransaction } = require('../config/db');
const HttpError = require('../utils/httpError');
const { hashPassword } = require('../utils/password');
const { parsePagination, likePattern, pageMeta } = require('../utils/pagination');
const emailService = require('./emailService');
const { logActivity } = require('./activityService');

const ROLES = ['student', 'employer', 'admin'];
const STATUSES = ['active', 'deactivated', 'suspended'];

const listShape = (r) => ({
  id: r.id, firstName: r.first_name, lastName: r.last_name, email: r.email, role: r.role,
  roles: r.employer_application_status === 'approved' && r.role === 'student' ? ['student', 'employer'] : [r.role],
  employerStatus: r.employer_application_status || null,
  accountStatus: r.account_status, emailVerified: r.email_verified, organizationName: r.organization_name || null,
  createdAt: r.created_at, lastLoginAt: r.last_login_at,
});

const detailShape = (r) => ({
  ...listShape(r),
  middleName: r.middle_name, address: r.address, city: r.city, contactNumber: r.contact_number,
  sex: r.sex, gender: r.gender, age: r.age,
});

async function listUsers(q) {
  const pg = parsePagination(q);
  const where = [];
  const params = [];
  if (q.role) {
    if (!ROLES.includes(q.role)) throw new HttpError(400, 'Invalid role filter.', 'VALIDATION_ERROR');
    params.push(q.role);
    where.push(q.role === 'employer'
      ? `(u.role = $${params.length} OR EXISTS (SELECT 1 FROM employer_applications ea2 WHERE ea2.user_id=u.id AND ea2.status='approved'))`
      : `u.role = $${params.length}`);
  }
  if (q.status) {
    if (![...STATUSES, 'pending_verification'].includes(q.status)) throw new HttpError(400, 'Invalid status filter.', 'VALIDATION_ERROR');
    params.push(q.status); where.push(`u.account_status = $${params.length}`);
  }
  if (q.search && String(q.search).trim()) {
    params.push(likePattern(String(q.search).trim().slice(0, 100)));
    const n = params.length;
    where.push(`(u.first_name ILIKE $${n} OR u.last_name ILIKE $${n} OR u.email::text ILIKE $${n} OR (u.first_name || ' ' || u.last_name) ILIKE $${n} OR ep.organization_name ILIKE $${n})`);
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const from = `FROM users u LEFT JOIN employer_profiles ep ON ep.user_id = u.id LEFT JOIN employer_applications ea ON ea.user_id=u.id ${clause}`;
  const total = Number((await query(`SELECT COUNT(*) ${from}`, params)).rows[0].count);
  const { rows } = await query(
    `SELECT u.*, ep.organization_name, ea.status AS employer_application_status ${from} ORDER BY u.created_at DESC, u.id DESC LIMIT ${pg.limit} OFFSET ${pg.offset}`,
    params
  );
  return { users: rows.map(listShape), pagination: pageMeta(pg, total) };
}

async function getUser(id) {
  const { rows } = await query(
    `SELECT u.*, ep.organization_name, ea.status AS employer_application_status FROM users u LEFT JOIN employer_profiles ep ON ep.user_id = u.id LEFT JOIN employer_applications ea ON ea.user_id=u.id WHERE u.id = $1`, [id]
  );
  if (!rows[0]) throw new HttpError(404, 'User not found.', 'NOT_FOUND');
  return detailShape(rows[0]);
}

const revokeSessions = (userId, db = { query }) =>
  db.query('UPDATE sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL', [userId]);

async function createAccount(actor, d, ip) {
  if (await query('SELECT 1 FROM users WHERE email = $1', [d.email]).then((r) => r.rowCount)) {
    throw new HttpError(409, 'An account with this email already exists.', 'EMAIL_EXISTS', { email: 'This email is already registered.' });
  }
  // No password is chosen by the administrator: the user sets their own through the Forgot password flow.
  const unusableHash = await hashPassword(crypto.randomBytes(32).toString('hex'));
  const user = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `INSERT INTO users (first_name,last_name,middle_name,address,city,contact_number,sex,gender,email,age,password_hash,role,email_verified,account_status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,TRUE,'active') RETURNING *`,
      [d.firstName, d.lastName, d.middleName, d.address, d.city, d.contactNumber, d.sex, d.gender, d.email, d.age, unusableHash, d.role]
    );
    if (d.role === 'employer') {
      await client.query('INSERT INTO employer_profiles (user_id, organization_name, contact_person) VALUES ($1,$2,$3)',
        [rows[0].id, d.organizationName, `${d.firstName} ${d.lastName}`]);
    }
    await logActivity({ userId: actor.id, action: 'ACCOUNT_CREATED', description: `Created ${d.role} account for ${d.email}.`, ip }, client);
    return rows[0];
  });
  await emailService.sendAccountCreatedEmail(user.email, user.first_name, user.role);
  return getUser(user.id);
}

async function updateUser(actor, id, d, ip) {
  const { rowCount } = await query(
    `UPDATE users SET first_name=$2, last_name=$3, middle_name=$4, address=$5, city=$6, contact_number=$7, sex=$8, gender=$9, age=$10 WHERE id=$1`,
    [id, d.firstName, d.lastName, d.middleName, d.address, d.city, d.contactNumber, d.sex, d.gender, d.age]
  );
  if (!rowCount) throw new HttpError(404, 'User not found.', 'NOT_FOUND');
  await logActivity({ userId: actor.id, action: 'USER_UPDATED', description: `Edited information of user #${id}.`, ip });
  return getUser(id);
}

const forbidSelf = (actor, id, what) => {
  if (String(actor.id) === String(id)) throw new HttpError(403, `You cannot ${what} your own account.`, 'SELF_ACTION');
};

async function setStatus(actor, id, status, ip) {
  if (!STATUSES.includes(status)) throw new HttpError(400, 'Status must be active, deactivated or suspended.', 'VALIDATION_ERROR');
  forbidSelf(actor, id, 'change the status of');
  const user = (await query('SELECT id, email_verified, account_status FROM users WHERE id = $1', [id])).rows[0];
  if (!user) throw new HttpError(404, 'User not found.', 'NOT_FOUND');
  if (status === 'active' && !user.email_verified) {
    throw new HttpError(409, 'This account has not verified its email. Mark the email as verified first.', 'NOT_VERIFIED');
  }
  await withTransaction(async (client) => {
    await client.query('UPDATE users SET account_status = $2, failed_login_attempts = 0, locked_until = NULL WHERE id = $1', [id, status]);
    if (status !== 'active') await revokeSessions(id, client);
    await logActivity({ userId: actor.id, action: 'ACCOUNT_STATUS_CHANGED', description: `Changed user #${id} status from ${user.account_status} to ${status}.`, ip }, client);
  });
  return getUser(id);
}

async function setRole(actor, id, role, organizationName, ip) {
  if (!ROLES.includes(role)) throw new HttpError(400, 'Role must be student, employer or admin.', 'VALIDATION_ERROR');
  forbidSelf(actor, id, 'change the role of');
  const user = (await query('SELECT id, role FROM users WHERE id = $1', [id])).rows[0];
  if (!user) throw new HttpError(404, 'User not found.', 'NOT_FOUND');
  if (user.role === role) return getUser(id);

  if (user.role === 'employer') {
    const postings = Number((await query('SELECT COUNT(*) FROM job_postings WHERE employer_id = $1', [id])).rows[0].count);
    if (postings > 0) throw new HttpError(409, 'This employer still owns postings. Remove or reassign them before changing the role.', 'HAS_POSTINGS');
  }
  await withTransaction(async (client) => {
    if (role === 'employer') {
      const hasProfile = (await client.query('SELECT 1 FROM employer_profiles WHERE user_id = $1', [id])).rowCount;
      if (!hasProfile) {
        const name = typeof organizationName === 'string' ? organizationName.trim().slice(0, 160) : '';
        if (!name) throw new HttpError(400, 'Organization name is required when assigning the employer role.', 'VALIDATION_ERROR', { organizationName: 'Organization name is required.' });
        await client.query('INSERT INTO employer_profiles (user_id, organization_name) VALUES ($1, $2)', [id, name]);
      }
    }
    if (role === 'student') await client.query('INSERT INTO student_profiles (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING', [id]);
    await client.query('UPDATE users SET role = $2 WHERE id = $1', [id, role]);
    await revokeSessions(id, client); // forces the user to sign in again under the new role
    await logActivity({ userId: actor.id, action: 'ROLE_CHANGED', description: `Changed user #${id} role from ${user.role} to ${role}.`, ip }, client);
  });
  return getUser(id);
}

async function setVerification(actor, id, verified, ip) {
  if (typeof verified !== 'boolean') throw new HttpError(400, 'emailVerified must be true or false.', 'VALIDATION_ERROR');
  forbidSelf(actor, id, 'change the verification of');
  const user = (await query('SELECT id, account_status FROM users WHERE id = $1', [id])).rows[0];
  if (!user) throw new HttpError(404, 'User not found.', 'NOT_FOUND');
  await withTransaction(async (client) => {
    if (verified) {
      await client.query(
        `UPDATE users SET email_verified = TRUE,
                account_status = CASE WHEN account_status = 'pending_verification' THEN 'active' ELSE account_status END
          WHERE id = $1`, [id]);
    } else {
      await client.query(`UPDATE users SET email_verified = FALSE, account_status = 'pending_verification' WHERE id = $1`, [id]);
      await revokeSessions(id, client);
    }
    await logActivity({ userId: actor.id, action: 'VERIFICATION_CHANGED', description: `Set user #${id} email verified = ${verified}.`, ip }, client);
  });
  return getUser(id);
}

module.exports = { listUsers, getUser, createAccount, updateUser, setStatus, setRole, setVerification };

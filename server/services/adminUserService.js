const crypto = require('crypto');
const { query, withTransaction } = require('../config/db');
const HttpError = require('../utils/httpError');
const { hashPassword } = require('../utils/password');
const { parsePagination, likePattern, pageMeta } = require('../utils/pagination');
const { logActivity } = require('./activityService');
const files = require('./fileService');

const ROLES = ['student', 'employer', 'admin'];
const STATUSES = ['active', 'deactivated', 'suspended'];

const listShape = (r) => ({
  id: r.id, firstName: r.first_name, lastName: r.last_name, email: r.email, role: r.role,
  roles: [r.role],
  employerStatus: r.employer_application_status || null,
  accountStatus: r.account_status, organizationName: r.organization_name || null,
  createdAt: r.created_at, lastLoginAt: r.last_login_at,
});

const detailShape = (r) => ({
  ...listShape(r),
  middleName: r.middle_name, address: r.address, city: r.city, contactNumber: r.contact_number,
  sex: r.sex, age: r.age,
  dateOfBirth: r.date_of_birth ? new Date(r.date_of_birth).toISOString().slice(0, 10) : null,
  hasPhoto: !!r.profile_photo,
  hasLogo: !!(r.organization_logo || r.application_logo),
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
    if (!STATUSES.includes(q.status)) throw new HttpError(400, 'Invalid status filter.', 'VALIDATION_ERROR');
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
    `SELECT u.*, COALESCE(ep.organization_name, ea.organization_name) AS organization_name,
       sp.profile_photo, ep.organization_logo, ea.organization_logo AS application_logo,
       ea.status AS employer_application_status
       FROM users u
       LEFT JOIN employer_profiles ep ON ep.user_id = u.id
       LEFT JOIN student_profiles sp ON sp.user_id = u.id
       LEFT JOIN employer_applications ea ON ea.user_id = u.id
       WHERE u.id = $1`, [id]
  );
  if (!rows[0]) throw new HttpError(404, 'User not found.', 'NOT_FOUND');
  return detailShape(rows[0]);
}

async function getOrganizationLogo(id) {
  const { rows } = await query(
    `SELECT COALESCE(ep.organization_logo, ea.organization_logo) AS organization_logo
       FROM users u
       LEFT JOIN employer_profiles ep ON ep.user_id = u.id
       LEFT JOIN employer_applications ea ON ea.user_id = u.id
       WHERE u.id = $1`, [id]
  );
  if (!rows[0]?.organization_logo) throw new HttpError(404, 'File not found.', 'NOT_FOUND');
  return rows[0].organization_logo;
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
      `INSERT INTO users (first_name,last_name,middle_name,address,city,contact_number,sex,email,date_of_birth,age,password_hash,role,email_verified,account_status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,TRUE,'active') RETURNING *`,
      [d.firstName, d.lastName, d.middleName, d.address, d.city, d.contactNumber, d.sex, d.email, d.dateOfBirth, d.age, unusableHash, d.role]
    );
    if (d.role === 'employer') {
      await client.query('INSERT INTO employer_profiles (user_id, organization_name, contact_person) VALUES ($1,$2,$3)',
        [rows[0].id, d.organizationName, `${d.firstName} ${d.lastName}`]);
    }
    if (d.role === 'student') {
      await client.query('INSERT INTO student_profiles (user_id) VALUES ($1)', [rows[0].id]);
    }
    await logActivity({ userId: actor.id, action: 'ACCOUNT_CREATED', description: `Created ${d.role} account for ${d.email}.`, ip }, client);
    return rows[0];
  });
  return getUser(user.id);
}

async function updateUser(actor, id, d, ip) {
  const { rowCount } = await query(
    `UPDATE users SET first_name=$2, last_name=$3, middle_name=$4, address=$5, city=$6, contact_number=$7, sex=$8, age=$9, date_of_birth=$10 WHERE id=$1`,
    [id, d.firstName, d.lastName, d.middleName, d.address, d.city, d.contactNumber, d.sex, d.age, d.dateOfBirth]
  );
  if (!rowCount) throw new HttpError(404, 'User not found.', 'NOT_FOUND');
  await logActivity({ userId: actor.id, action: 'USER_UPDATED', description: `Edited information of user #${id}.`, ip });
  return getUser(id);
}

async function deleteUser(actor, id, ip) {
  forbidSelf(actor, id, 'delete');
  const filePaths = await withTransaction(async (client) => {
    const user = (await client.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [id])).rows[0];
    if (!user) throw new HttpError(404, 'User not found.', 'NOT_FOUND');
    const postingCount = Number((await client.query('SELECT COUNT(*) FROM job_postings WHERE employer_id = $1', [id])).rows[0].count);
    if (postingCount) throw new HttpError(409, 'This account still owns job postings. Remove or reassign them before deleting it.', 'HAS_POSTINGS');

    const { rows } = await client.query(
      `SELECT stored_path FROM (
         SELECT resume_path AS stored_path FROM student_profiles WHERE user_id = $1
         UNION ALL SELECT profile_photo FROM student_profiles WHERE user_id = $1
         UNION ALL SELECT organization_logo FROM employer_profiles WHERE user_id = $1
         UNION ALL SELECT organization_logo FROM employer_applications WHERE user_id = $1
         UNION ALL SELECT resume_path FROM applications WHERE student_id = $1
         UNION ALL SELECT d.document_path FROM application_documents d JOIN applications a ON a.id = d.application_id WHERE a.student_id = $1
         UNION ALL SELECT document_path FROM student_documents WHERE student_id = $1
       ) stored_files WHERE stored_path IS NOT NULL`,
      [id]
    );
    await client.query('DELETE FROM users WHERE id = $1', [id]);
    await logActivity({ userId: actor.id, action: 'ACCOUNT_DELETED', description: `Deleted user #${id}.`, ip }, client);
    return rows.map((row) => row.stored_path);
  });
  await Promise.all(filePaths.map((filePath) => files.deleteStored(filePath)));
}

const forbidSelf = (actor, id, what) => {
  if (String(actor.id) === String(id)) throw new HttpError(403, `You cannot ${what} your own account.`, 'SELF_ACTION');
};

async function setStatus(actor, id, status, ip) {
  if (!STATUSES.includes(status)) throw new HttpError(400, 'Status must be active, deactivated or suspended.', 'VALIDATION_ERROR');
  forbidSelf(actor, id, 'change the status of');
  const user = (await query('SELECT id, account_status FROM users WHERE id = $1', [id])).rows[0];
  if (!user) throw new HttpError(404, 'User not found.', 'NOT_FOUND');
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

module.exports = { listUsers, getUser, getOrganizationLogo, createAccount, updateUser, setStatus, setRole, deleteUser };

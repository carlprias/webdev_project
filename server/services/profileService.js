const { query } = require('../config/db');
const path = require('path');
const HttpError = require('../utils/httpError');
const files = require('./fileService');
const { logActivity } = require('./activityService');

// ---------- Student ----------
const studentShape = (r) => ({
  educationalBackground: r.educational_background,
  skills: r.skills,
  workExperience: r.work_experience,
  certifications: r.certifications,
  hasResume: !!r.resume_path,
  resumeExtension: r.resume_path ? path.extname(r.resume_path).slice(1).toLowerCase() : null,
  hasPhoto: !!r.profile_photo,
  updatedAt: r.updated_at,
});

async function ensureStudentProfile(userId) {
  await query('INSERT INTO student_profiles (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING', [userId]);
}

async function getStudentProfile(userId) {
  await ensureStudentProfile(userId);
  const { rows } = await query('SELECT * FROM student_profiles WHERE user_id = $1', [userId]);
  return studentShape(rows[0]);
}

async function updateStudentProfile(userId, d, ip) {
  await ensureStudentProfile(userId);
  const { rows } = await query(
    `UPDATE student_profiles
        SET educational_background = $2::jsonb, skills = $3, work_experience = $4::jsonb, certifications = $5::jsonb
      WHERE user_id = $1 RETURNING *`,
    [userId, JSON.stringify(d.educationalBackground), d.skills, JSON.stringify(d.workExperience), JSON.stringify(d.certifications)]
  );
  await logActivity({ userId, action: 'PROFILE_UPDATED', description: 'Student profile updated.', ip });
  return studentShape(rows[0]);
}

async function replaceStudentFile(userId, column, newPath, action, ip) {
  await ensureStudentProfile(userId);
  const old = (await query(`SELECT ${column} AS path FROM student_profiles WHERE user_id = $1`, [userId])).rows[0]?.path;
  await query(`UPDATE student_profiles SET ${column} = $2 WHERE user_id = $1`, [userId, newPath]);
  await files.deleteStored(old);
  await logActivity({ userId, action, description: `${column === 'resume_path' ? 'Resume' : 'Profile photo'} uploaded.`, ip });
}

const setStudentResume = (userId, stored, ip) => replaceStudentFile(userId, 'resume_path', stored.relativePath, 'RESUME_UPLOADED', ip);
const setStudentPhoto = (userId, stored, ip) => replaceStudentFile(userId, 'profile_photo', stored.relativePath, 'PHOTO_UPLOADED', ip);

async function deleteStudentResume(userId, ip) {
  await ensureStudentProfile(userId);
  const previous = (await query('SELECT resume_path FROM student_profiles WHERE user_id = $1', [userId])).rows[0]?.resume_path;
  await query('UPDATE student_profiles SET resume_path = NULL WHERE user_id = $1', [userId]);
  await files.deleteStored(previous);
  await logActivity({ userId, action: 'RESUME_DELETED', description: 'Resume deleted.', ip });
}

// ---------- Employer ----------
const employerShape = (r) => ({
  organizationName: r.organization_name,
  organizationDescription: r.organization_description,
  organizationAddress: r.organization_address,
  contactPerson: r.contact_person,
  hasLogo: !!r.organization_logo,
  contactEmail: r.email,
  businessEmail: r.business_email || r.email,
  businessPhone: r.business_phone || r.contact_number,
  industry: r.industry || '',
  website: r.website || '',
  updatedAt: r.updated_at,
});

async function getEmployerProfile(userId) {
  const { rows } = await query(
    `SELECT ep.*, COALESCE(ep.business_email, u.email) AS email, COALESCE(ep.business_phone, u.contact_number) AS contact_number FROM employer_profiles ep JOIN users u ON u.id = ep.user_id WHERE ep.user_id = $1`,
    [userId]
  );
  if (!rows[0]) throw new HttpError(404, 'No organization profile exists for this account yet. Contact an administrator.', 'NO_ORG_PROFILE');
  return employerShape(rows[0]);
}

async function updateEmployerProfile(userId, d, ip) {
  const { rowCount } = await query(
    `UPDATE employer_profiles SET organization_name = $2, organization_description = $3, organization_address = $4, contact_person = $5,
        business_email = $6, business_phone = $7, industry = $8, website = $9
      WHERE user_id = $1`,
    [userId, d.organizationName, d.organizationDescription, d.organizationAddress, d.contactPerson, d.businessEmail || null, d.businessPhone || null, d.industry || null, d.website || null]
  );
  if (!rowCount) throw new HttpError(404, 'No organization profile exists for this account yet. Contact an administrator.', 'NO_ORG_PROFILE');
  await logActivity({ userId, action: 'PROFILE_UPDATED', description: 'Organization profile updated.', ip });
  return getEmployerProfile(userId);
}

async function setEmployerLogo(userId, stored, ip) {
  const row = (await query('SELECT organization_logo FROM employer_profiles WHERE user_id = $1', [userId])).rows[0];
  if (!row) { await files.deleteStored(stored.relativePath); throw new HttpError(404, 'No organization profile exists for this account yet.', 'NO_ORG_PROFILE'); }
  await query('UPDATE employer_profiles SET organization_logo = $2 WHERE user_id = $1', [userId, stored.relativePath]);
  await files.deleteStored(row.organization_logo);
  await logActivity({ userId, action: 'LOGO_UPLOADED', description: 'Organization logo uploaded.', ip });
}

// ---------- File lookups for the protected file endpoints ----------
async function storedPath(kind, userId) {
  const sql = {
    resume: 'SELECT resume_path AS p FROM student_profiles WHERE user_id = $1',
    photo: 'SELECT profile_photo AS p FROM student_profiles WHERE user_id = $1',
    logo: 'SELECT organization_logo AS p FROM employer_profiles WHERE user_id = $1',
  }[kind];
  const row = (await query(sql, [userId])).rows[0];
  if (!row || !row.p) throw new HttpError(404, 'File not found.', 'NOT_FOUND');
  return row.p;
}

module.exports = {
  getStudentProfile, updateStudentProfile, setStudentResume, setStudentPhoto, deleteStudentResume,
  getEmployerProfile, updateEmployerProfile, setEmployerLogo, storedPath,
};

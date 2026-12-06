/* Phase 10: a student's saved ("bookmarked") opportunities. */
const { query } = require('../config/db');
const HttpError = require('../utils/httpError');
const { parsePagination, pageMeta } = require('../utils/pagination');
const { CARD_COLUMNS, FROM, VISIBLE, IS_OPEN, cardShape } = require('./jobService');

const MAX_SAVED = 200;
const parseJobId = (id) => {
  if (!/^\d{1,18}$/.test(String(id))) throw new HttpError(404, 'Opportunity not found.', 'NOT_FOUND');
  return String(id);
};

/** Adds `saved: true|false` to every card, for a signed-in student. */
async function markSaved(studentId, jobs) {
  if (!jobs.length) return jobs;
  const { rows } = await query('SELECT job_posting_id FROM saved_jobs WHERE student_id = $1 AND job_posting_id = ANY($2::bigint[])', [studentId, jobs.map((j) => j.id)]);
  const set = new Set(rows.map((r) => String(r.job_posting_id)));
  return jobs.map((j) => ({ ...j, saved: set.has(String(j.id)) }));
}

async function isSaved(studentId, jobId) {
  return (await query('SELECT 1 FROM saved_jobs WHERE student_id = $1 AND job_posting_id = $2', [studentId, jobId])).rowCount > 0;
}

/** Saving is idempotent. Only postings the public can see may be saved. */
async function save(studentId, rawJobId) {
  const jobId = parseJobId(rawJobId);
  const visible = await query(`SELECT j.id ${FROM} WHERE j.id = $1 AND ${VISIBLE}`, [jobId]);
  if (!visible.rowCount) throw new HttpError(404, 'Opportunity not found.', 'NOT_FOUND');
  if (!(await isSaved(studentId, jobId))) {
    const count = Number((await query('SELECT COUNT(*) FROM saved_jobs WHERE student_id = $1', [studentId])).rows[0].count);
    if (count >= MAX_SAVED) throw new HttpError(409, `You can save up to ${MAX_SAVED} opportunities. Remove some to save more.`, 'SAVED_LIMIT');
    await query('INSERT INTO saved_jobs (student_id, job_posting_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [studentId, jobId]);
  }
  return { saved: true, savedCount: await countSaved(studentId) };
}

async function unsave(studentId, rawJobId) {
  const jobId = parseJobId(rawJobId);
  await query('DELETE FROM saved_jobs WHERE student_id = $1 AND job_posting_id = $2', [studentId, jobId]);
  return { saved: false, savedCount: await countSaved(studentId) };
}

async function countSaved(studentId) {
  return Number((await query(
    `SELECT COUNT(*) FROM saved_jobs s JOIN job_postings j ON j.id = s.job_posting_id
       JOIN users u ON u.id = j.employer_id WHERE s.student_id = $1 AND ${VISIBLE}`, [studentId])).rows[0].count);
}

/** Saved postings that are still public, newest save first. Closed ones are kept so the student can see what happened. */
async function listSaved(studentId, q = {}) {
  const pg = parsePagination(q, { defaultLimit: 10, maxLimit: 50 });
  const status = q.status || 'all';
  if (!['all', 'open', 'closed'].includes(status)) throw new HttpError(400, 'Invalid status filter.', 'VALIDATION_ERROR');
  const where = ['s.student_id = $1', VISIBLE];
  if (status === 'open') where.push(IS_OPEN);
  if (status === 'closed') where.push(`NOT ${IS_OPEN}`);
  const clause = `WHERE ${where.join(' AND ')}`;
  const from = `${FROM} JOIN saved_jobs s ON s.job_posting_id = j.id`;
  const total = Number((await query(`SELECT COUNT(*) ${from} ${clause}`, [studentId])).rows[0].count);
  const { rows } = await query(
    `SELECT ${CARD_COLUMNS}, s.created_at AS saved_at,
            EXISTS (SELECT 1 FROM applications a WHERE a.job_posting_id = j.id AND a.student_id = $1) AS applied
       ${from} ${clause} ORDER BY s.created_at DESC, j.id DESC LIMIT ${pg.limit} OFFSET ${pg.offset}`,
    [studentId]
  );
  return { jobs: rows.map((r) => ({ ...cardShape(r), saved: true, savedAt: r.saved_at, applied: r.applied })), pagination: pageMeta(pg, total) };
}

module.exports = { save, unsave, listSaved, markSaved, isSaved, countSaved, MAX_SAVED };

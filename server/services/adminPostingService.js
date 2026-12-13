const { query, withTransaction } = require('../config/db');
const HttpError = require('../utils/httpError');
const { parsePagination, likePattern, pageMeta } = require('../utils/pagination');
const { cleanText } = require('../validators/common');
const { DISPLAY_STATUS } = require('./postingService');
const { createNotification } = require('./notificationService');
const { logActivity } = require('./activityService');
const files = require('./fileService');

const SORTS = {
  recent: 'j.created_at DESC, j.id DESC',
  oldest: 'j.created_at ASC, j.id ASC',
  deadline: 'j.deadline ASC NULLS LAST, j.id ASC',
  title: 'LOWER(j.title) ASC, j.id ASC',
  applicants: 'applicant_count DESC, j.id DESC',
};
const FROM = `FROM job_postings j JOIN employer_profiles ep ON ep.user_id = j.employer_id JOIN users u ON u.id = j.employer_id`;
const COUNTS = `(SELECT COUNT(*) FROM applications a WHERE a.job_posting_id = j.id) AS applicant_count,
  (SELECT COUNT(*) FROM applications a WHERE a.job_posting_id = j.id AND a.application_status = 'pending') AS pending_count`;

const row = (r) => ({
  id: r.id, title: r.title, opportunityType: r.opportunity_type, employmentType: r.employment_type,
  deadline: r.deadline, openingDate: r.opening_date, postingStatus: r.posting_status, displayStatus: r.display_status, createdAt: r.created_at,
  daysLeft: r.days_left === null || r.days_left === undefined ? null : Number(r.days_left),
  organization: { id: r.employer_id, name: r.organization_name },
  applicantCount: Number(r.applicant_count), pendingCount: Number(r.pending_count),
  removalReason: r.removed_at ? r.removal_reason : null,
});

/** Every posting in the system (drafts included), with search, category, company, status and deadline filters. */
async function listPostings(q = {}) {
  const pg = parsePagination(q, { defaultLimit: 10, maxLimit: 50 });
  const where = [];
  const params = [];
  const add = (v) => { params.push(v); return `$${params.length}`; };

  if (q.type) {
    if (!['job', 'internship'].includes(q.type)) throw new HttpError(400, 'Invalid category filter.', 'VALIDATION_ERROR');
    where.push(`j.opportunity_type = ${add(q.type)}`);
  }
  const status = q.status || 'all';
  if (!['all', 'draft', 'scheduled', 'open', 'closed', 'removed'].includes(status)) throw new HttpError(400, 'Invalid status filter.', 'VALIDATION_ERROR');
  if (status !== 'all') where.push(`${DISPLAY_STATUS} = ${add(status)}`);
  if (q.q && String(q.q).trim()) {
    const term = likePattern(String(q.q).trim().slice(0, 100));
    const titleParam = add(term);
    const companyParam = add(term);
    where.push(`(j.title ILIKE ${titleParam} OR ep.organization_name ILIKE ${companyParam})`);
  }
  if (q.company && String(q.company).trim()) where.push(`ep.organization_name ILIKE ${add(likePattern(String(q.company).trim().slice(0, 100)))}`);
  if (q.employerId !== undefined && q.employerId !== '') {
    if (!/^\d{1,18}$/.test(String(q.employerId))) throw new HttpError(400, 'Invalid employer filter.', 'VALIDATION_ERROR');
    where.push(`j.employer_id = ${add(q.employerId)}`);
  }
  if (q.deadlineWithin !== undefined && q.deadlineWithin !== '') {
    const n = Number(q.deadlineWithin);
    if (!Number.isInteger(n) || n < 1 || n > 365) throw new HttpError(400, 'Invalid deadline filter.', 'VALIDATION_ERROR');
    where.push(`${DISPLAY_STATUS} = 'open' AND j.deadline <= CURRENT_DATE + ${add(n)}::int`);
  }
  const sort = q.sort === undefined || q.sort === '' ? 'recent' : q.sort;
  if (!SORTS[sort]) throw new HttpError(400, 'Invalid sort option.', 'VALIDATION_ERROR');

  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = Number((await query(`SELECT COUNT(*) ${FROM} ${clause}`, params)).rows[0].count);
  const { rows } = await query(
    `SELECT j.id, j.title, j.opportunity_type, j.employment_type, j.deadline, j.opening_date, j.posting_status, j.created_at, j.employer_id,
            j.removed_at, j.removal_reason, ${DISPLAY_STATUS} AS display_status, (j.deadline - CURRENT_DATE)::int AS days_left,
            ep.organization_name, ${COUNTS}
       ${FROM} ${clause} ORDER BY ${SORTS[sort]} LIMIT ${pg.limit} OFFSET ${pg.offset}`,
    params
  );
  return { postings: rows.map(row), pagination: pageMeta(pg, total) };
}

async function getPosting(id) {
  if (!/^\d{1,18}$/.test(String(id))) throw new HttpError(404, 'Posting not found.', 'NOT_FOUND');
  const { rows } = await query(
    `SELECT j.*, ${DISPLAY_STATUS} AS display_status, (j.deadline - CURRENT_DATE)::int AS days_left, ep.organization_name, ep.organization_description,
            u.email AS employer_email, ru.first_name AS rb_first, ru.last_name AS rb_last, ${COUNTS}
       ${FROM} LEFT JOIN users ru ON ru.id = j.removed_by WHERE j.id = $1`, [id]
  );
  const r = rows[0];
  if (!r) throw new HttpError(404, 'Posting not found.', 'NOT_FOUND');
  return {
    ...row(r),
    description: r.description, responsibilities: r.responsibilities, qualifications: r.qualifications, educationalRequirements: r.educational_requirements,
    requiredSkills: r.required_skills, requiredDocuments: r.required_documents, workLocation: r.work_location, workArrangement: r.work_arrangement,
    internshipDuration: r.internship_duration, salaryOrAllowance: r.salary_or_allowance, availablePositions: r.available_positions, updatedAt: r.updated_at,
    organization: { id: r.employer_id, name: r.organization_name, description: r.organization_description, contactEmail: r.employer_email },
    removal: r.removed_at ? { removedAt: r.removed_at, reason: r.removal_reason, removedBy: r.rb_first ? `${r.rb_first} ${r.rb_last}` : null } : null,
  };
}

/**
 * Soft removal for inappropriate postings: the posting disappears from students and cannot be changed by its employer,
 * but the row and every application stay in the database as a record. The employer is told why.
 */
async function removePosting(actor, id, reasonInput, ip) {
  const reason = cleanText(reasonInput);
  if (reason.length < 5) throw new HttpError(400, 'Give a reason of at least 5 characters. The employer will see it.', 'VALIDATION_ERROR', { reason: 'A reason is required.' });
  if (reason.length > 500) throw new HttpError(400, 'The reason must be 500 characters or fewer.', 'VALIDATION_ERROR', { reason: 'Must be 500 characters or fewer.' });
  if (!/^\d{1,18}$/.test(String(id))) throw new HttpError(404, 'Posting not found.', 'NOT_FOUND');

  await withTransaction(async (client) => {
    const { rows } = await client.query('SELECT id, title, employer_id, posting_status, removed_at FROM job_postings WHERE id = $1 FOR UPDATE', [id]);
    const r = rows[0];
    if (!r) throw new HttpError(404, 'Posting not found.', 'NOT_FOUND');
    if (r.removed_at) throw new HttpError(409, 'This posting has already been removed.', 'ALREADY_REMOVED');
    // An open posting is also closed; a draft stays a draft (a closed row must be complete).
    await client.query(
      `UPDATE job_postings SET removed_at = NOW(), removed_by = $2, removal_reason = $3,
              posting_status = CASE WHEN posting_status = 'open' THEN 'closed' ELSE posting_status END WHERE id = $1`,
      [id, actor.id, reason]
    );
    await createNotification(client, {
      userId: r.employer_id, type: 'posting_removed', title: 'Posting removed by an administrator', jobId: r.id,
      message: `Your posting "${r.title}" was removed. Reason: ${reason}`,
    });
    await logActivity({ userId: actor.id, action: 'POSTING_REMOVED', description: `Removed posting #${r.id} "${r.title}". Reason: ${reason}`, ip }, client);
  });
  return getPosting(id);
}

/** Brings a removed posting back. It stays closed; the employer (or an admin) can reopen it. */
async function restorePosting(actor, id, ip) {
  if (!/^\d{1,18}$/.test(String(id))) throw new HttpError(404, 'Posting not found.', 'NOT_FOUND');
  await withTransaction(async (client) => {
    const { rows } = await client.query('SELECT id, title, employer_id, removed_at FROM job_postings WHERE id = $1 FOR UPDATE', [id]);
    const r = rows[0];
    if (!r) throw new HttpError(404, 'Posting not found.', 'NOT_FOUND');
    if (!r.removed_at) throw new HttpError(409, 'This posting has not been removed.', 'NOT_REMOVED');
    await client.query('UPDATE job_postings SET removed_at = NULL, removed_by = NULL, removal_reason = NULL WHERE id = $1', [id]);
    await createNotification(client, {
      userId: r.employer_id, type: 'posting_restored', title: 'Posting restored', jobId: r.id,
      message: `Your posting "${r.title}" was restored by an administrator. It is closed; reopen it when you are ready.`,
    });
    await logActivity({ userId: actor.id, action: 'POSTING_RESTORED', description: `Restored posting #${r.id} "${r.title}".`, ip }, client);
  });
  return getPosting(id);
}

async function deletePosting(actor, id, ip) {
  if (!/^\d{1,18}$/.test(String(id))) throw new HttpError(404, 'Posting not found.', 'NOT_FOUND');
  const deleted = await withTransaction(async (client) => {
    const posting = (await client.query('SELECT id, title FROM job_postings WHERE id = $1 FOR UPDATE', [id])).rows[0];
    if (!posting) throw new HttpError(404, 'Posting not found.', 'NOT_FOUND');
    const { rows } = await client.query(
      `SELECT stored_path FROM (
         SELECT resume_path AS stored_path FROM applications WHERE job_posting_id = $1
         UNION ALL SELECT d.document_path FROM application_documents d JOIN applications a ON a.id = d.application_id WHERE a.job_posting_id = $1
       ) application_files`,
      [id]
    );
    await client.query('DELETE FROM job_postings WHERE id = $1', [id]);
    await logActivity({ userId: actor.id, action: 'POSTING_DELETED', description: `Permanently deleted posting #${posting.id} "${posting.title}".`, ip }, client);
    return { posting, filePaths: rows.map((row) => row.stored_path) };
  });
  await Promise.all(deleted.filePaths.map((filePath) => files.deleteStored(filePath)));
  return { id: deleted.posting.id, title: deleted.posting.title };
}

module.exports = { listPostings, getPosting, removePosting, restorePosting, deletePosting };

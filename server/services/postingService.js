const { query, withTransaction } = require('../config/db');
const HttpError = require('../utils/httpError');
const { parsePagination, likePattern, pageMeta } = require('../utils/pagination');
const { validatePosting } = require('../validators/jobValidators');
const { logActivity } = require('./activityService');
const emailService = require('./emailService');
const { createNotification } = require('./notificationService');

const today = async (db = { query }) => (await db.query(`SELECT TO_CHAR(CURRENT_DATE, 'YYYY-MM-DD') AS d`)).rows[0].d;

// What the employer sees: draft, scheduled (published but not yet open), open, or closed (closed by hand or past its deadline).
const DISPLAY_STATUS = `CASE
  WHEN j.removed_at IS NOT NULL THEN 'removed'
  WHEN j.posting_status = 'draft' THEN 'draft'
  WHEN j.posting_status = 'closed' OR j.deadline < CURRENT_DATE THEN 'closed'
  WHEN j.opening_date > CURRENT_DATE THEN 'scheduled'
  ELSE 'open' END`;

const shape = (r) => ({
  id: r.id,
  title: r.title,
  opportunityType: r.opportunity_type,
  description: r.description,
  responsibilities: r.responsibilities,
  qualifications: r.qualifications,
  educationalRequirements: r.educational_requirements,
  requiredSkills: r.required_skills,
  requiredDocuments: r.required_documents,
  employmentType: r.employment_type,
  workLocation: r.work_location,
  workArrangement: r.work_arrangement,
  internshipDuration: r.internship_duration,
  salaryOrAllowance: r.salary_or_allowance,
  availablePositions: r.available_positions,
  openingDate: r.opening_date,
  deadline: r.deadline,
  postingStatus: r.posting_status,
  displayStatus: r.display_status,
  removedAt: r.removed_at || null,
  removalReason: r.removed_at ? r.removal_reason : null,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  applicantCount: r.applicant_count === undefined ? undefined : Number(r.applicant_count),
  pendingCount: r.pending_count === undefined ? undefined : Number(r.pending_count),
});

const rowToInput = (r) => ({
  title: r.title, opportunityType: r.opportunity_type, description: r.description, responsibilities: r.responsibilities,
  qualifications: r.qualifications, educationalRequirements: r.educational_requirements, requiredSkills: r.required_skills,
  requiredDocuments: r.required_documents, employmentType: r.employment_type, workLocation: r.work_location,
  workArrangement: r.work_arrangement, internshipDuration: r.internship_duration, salaryOrAllowance: r.salary_or_allowance,
  availablePositions: r.available_positions, openingDate: r.opening_date, deadline: r.deadline,
});

const SELECT_ONE = `SELECT j.*, ${DISPLAY_STATUS} AS display_status,
  (SELECT COUNT(*) FROM applications a WHERE a.job_posting_id = j.id) AS applicant_count,
  (SELECT COUNT(*) FROM applications a WHERE a.job_posting_id = j.id AND a.application_status = 'pending') AS pending_count
  FROM job_postings j`;

/** Loads a posting the actor may manage. Employers only ever see their own; to them someone else's posting simply does not exist. */
async function loadManaged(actor, id, db = { query }, lock = false) {
  if (!/^\d{1,18}$/.test(String(id))) throw new HttpError(404, 'Posting not found.', 'NOT_FOUND');
  const { rows } = await db.query(`${SELECT_ONE} WHERE j.id = $1${lock ? ' FOR UPDATE OF j' : ''}`, [id]);
  const row = rows[0];
  if (!row || (actor.role === 'employer' && String(row.employer_id) !== String(actor.id))) throw new HttpError(404, 'Posting not found.', 'NOT_FOUND');
  return row;
}

/** A posting an administrator removed cannot be changed by its employer; it has to be restored first. */
const assertNotRemoved = (row, { allowAdmin = false, actor } = {}) => {
  if (row.removed_at && !(allowAdmin && actor.role === 'admin')) {
    throw new HttpError(409, 'This posting was removed by an administrator and cannot be changed. Contact an administrator.', 'POSTING_REMOVED');
  }
};

const COLUMNS = `title, opportunity_type, description, responsibilities, qualifications, educational_requirements, required_skills,
  required_documents, employment_type, work_location, work_arrangement, internship_duration, salary_or_allowance, available_positions, opening_date, deadline`;
const values = (d) => [d.title, d.opportunityType, d.description, d.responsibilities, d.qualifications, d.educationalRequirements, d.requiredSkills,
  d.requiredDocuments, d.employmentType, d.workLocation, d.workArrangement, d.internshipDuration, d.salaryOrAllowance, d.availablePositions, d.openingDate, d.deadline];

async function createPosting(actor, body, ip) {
  const t = await today();
  const publish = body.publish === true;
  const d = validatePosting(body, { complete: publish, requireFutureDeadline: publish, today: t });
  const status = publish ? 'open' : 'draft';
  const id = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `INSERT INTO job_postings (employer_id, ${COLUMNS}, posting_status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) RETURNING id`,
      [actor.id, ...values(d), status]
    );
    await logActivity({ userId: actor.id, action: 'POSTING_CREATED', description: `Created ${status === 'open' ? 'and published ' : 'draft '}${d.opportunityType} posting #${rows[0].id} "${d.title}".`, ip }, client);
    return rows[0].id;
  });
  return shape(await loadManaged(actor, id));
}

async function updatePosting(actor, id, body, ip) {
  const t = await today();
  return withTransaction(async (client) => {
    const row = await loadManaged(actor, id, client, true);
    assertNotRemoved(row, { allowAdmin: true, actor });
    const wasDraft = row.posting_status === 'draft';
    const publishNow = wasDraft && body.publish === true;
    const resultStatus = publishNow ? 'open' : row.posting_status;
    const complete = resultStatus !== 'draft';
    const d = validatePosting({ ...body, opportunityType: body.opportunityType ?? row.opportunity_type }, {
      complete, requireFutureDeadline: resultStatus === 'open', today: t,
    });
    if (d.opportunityType !== row.opportunity_type && Number(row.applicant_count) > 0) {
      throw new HttpError(409, 'The category cannot be changed because students have already applied.', 'HAS_APPLICATIONS', { opportunityType: 'Cannot change after applications are received.' });
    }
    await client.query(
      `UPDATE job_postings SET title=$2, opportunity_type=$3, description=$4, responsibilities=$5, qualifications=$6, educational_requirements=$7,
         required_skills=$8, required_documents=$9, employment_type=$10, work_location=$11, work_arrangement=$12, internship_duration=$13,
         salary_or_allowance=$14, available_positions=$15, opening_date=$16, deadline=$17, posting_status=$18 WHERE id=$1`,
      [id, ...values(d), resultStatus]
    );
    await logActivity({ userId: actor.id, action: 'POSTING_UPDATED', description: `Updated posting #${id} "${d.title}"${publishNow ? ' and published it' : ''}.`, ip }, client);
    return shape(await loadManaged(actor, id, client));
  });
}

/** Allowed moves: draft -> open (publish), open -> closed, closed -> open (reopen). Publishing and reopening re-check completeness. */
async function setStatus(actor, id, status, { deadline } = {}, ip) {
  if (!['open', 'closed'].includes(status)) throw new HttpError(400, 'Status must be open or closed.', 'VALIDATION_ERROR');
  const t = await today();
  let closedByAdmin = null;
  const result = await withTransaction(async (client) => {
    const row = await loadManaged(actor, id, client, true);
    assertNotRemoved(row);
    const from = row.posting_status;
    if (from === status) return shape(row);
    if (status === 'closed' && from === 'draft') throw new HttpError(409, 'A draft has not been published, so it cannot be closed. Delete it or publish it.', 'INVALID_TRANSITION');

    if (status === 'open') {
      // Say so plainly when the only thing blocking a reopen is the passed deadline.
      if (from === 'closed' && row.deadline && row.deadline < t && deadline === undefined) {
        throw new HttpError(409, 'The deadline has passed. Choose a new deadline to reopen this posting.', 'DEADLINE_PASSED', { deadline: 'Choose a deadline of today or later.' });
      }
      const input = rowToInput(row);
      if (deadline !== undefined) input.deadline = deadline;
      const d = validatePosting(input, { complete: true, requireFutureDeadline: true, today: t });
      await client.query('UPDATE job_postings SET posting_status = $2, deadline = $3, opening_date = LEAST(opening_date, $3::date) WHERE id = $1', [id, 'open', d.deadline]);
    } else {
      await client.query('UPDATE job_postings SET posting_status = $2 WHERE id = $1', [id, 'closed']);
    }
    if (status === 'closed' && actor.role === 'admin') {
      await createNotification(client, {
        userId: row.employer_id, type: 'posting_closed', title: 'Posting closed by an administrator', jobId: row.id,
        message: `Your posting "${row.title}" was closed by an administrator. Existing applications are kept.`,
      });
      closedByAdmin = { employerId: row.employer_id, jobTitle: row.title, jobId: row.id };
    }
    const verb = from === 'draft' ? 'Published' : status === 'open' ? 'Reopened' : 'Closed';
    await logActivity({ userId: actor.id, action: 'POSTING_STATUS_CHANGED', description: `${verb} posting #${id} "${row.title}" (${from} to ${status}).`, ip }, client);
    return shape(await loadManaged(actor, id, client));
  });
  if (closedByAdmin) {
    const owner = (await query('SELECT email, first_name FROM users WHERE id = $1', [closedByAdmin.employerId])).rows[0];
    if (owner) await emailService.sendPostingClosedEmail(owner.email, { firstName: owner.first_name, jobTitle: closedByAdmin.jobTitle, reason: 'admin', jobId: closedByAdmin.jobId });
  }
  return result;
}

/** A posting that has received applications is kept (close it instead) so students' records are never destroyed. */
async function deletePosting(actor, id, ip) {
  await withTransaction(async (client) => {
    const row = await loadManaged(actor, id, client, true);
    assertNotRemoved(row, { allowAdmin: true, actor });
    if (Number(row.applicant_count) > 0) {
      throw new HttpError(409, 'This posting has applications and cannot be deleted. Close it instead.', 'HAS_APPLICATIONS');
    }
    await client.query('DELETE FROM job_postings WHERE id = $1', [id]);
    await logActivity({ userId: actor.id, action: 'POSTING_DELETED', description: `Deleted posting #${id} "${row.title}".`, ip }, client);
  });
}

async function getOwnPosting(actor, id) {
  return shape(await loadManaged(actor, id));
}

async function listOwnPostings(actor, q = {}) {
  const pg = parsePagination(q, { defaultLimit: 10, maxLimit: 50 });
  const params = [actor.id];
  const where = ['j.employer_id = $1'];
  const add = (v) => { params.push(v); return `$${params.length}`; };

  const status = q.status || 'all';
  if (!['all', 'draft', 'open', 'closed', 'scheduled', 'removed'].includes(status)) throw new HttpError(400, 'Invalid status filter.', 'VALIDATION_ERROR');
  if (status !== 'all') where.push(`${DISPLAY_STATUS} = ${add(status)}`);
  if (q.type) {
    if (!['job', 'internship'].includes(q.type)) throw new HttpError(400, 'Invalid category filter.', 'VALIDATION_ERROR');
    where.push(`j.opportunity_type = ${add(q.type)}`);
  }
  if (q.search && String(q.search).trim()) where.push(`j.title ILIKE ${add(likePattern(String(q.search).trim().slice(0, 100)))}`);

  const clause = `WHERE ${where.join(' AND ')}`;
  const total = Number((await query(`SELECT COUNT(*) FROM job_postings j ${clause}`, params)).rows[0].count);
  const { rows } = await query(
    `SELECT j.id, j.title, j.opportunity_type, j.employment_type, j.deadline, j.opening_date, j.posting_status, j.created_at, j.updated_at,
            j.removed_at, j.removal_reason, ${DISPLAY_STATUS} AS display_status,
            (SELECT COUNT(*) FROM applications a WHERE a.job_posting_id = j.id) AS applicant_count,
            (SELECT COUNT(*) FROM applications a WHERE a.job_posting_id = j.id AND a.application_status = 'pending') AS pending_count
       FROM job_postings j ${clause} ORDER BY j.created_at DESC, j.id DESC LIMIT ${pg.limit} OFFSET ${pg.offset}`,
    params
  );
  return {
    postings: rows.map((r) => ({
      id: r.id, title: r.title, opportunityType: r.opportunity_type, employmentType: r.employment_type, deadline: r.deadline,
      openingDate: r.opening_date, postingStatus: r.posting_status, displayStatus: r.display_status, createdAt: r.created_at,
      removalReason: r.removed_at ? r.removal_reason : null,
      applicantCount: Number(r.applicant_count), pendingCount: Number(r.pending_count),
    })),
    pagination: pageMeta(pg, total),
  };
}

async function employerDashboard(actor) {
  const [postings, apps, recent] = await Promise.all([
    query(
      `SELECT j.opportunity_type, ${DISPLAY_STATUS} AS s, COUNT(*)::int AS n FROM job_postings j WHERE j.employer_id = $1 GROUP BY 1, 2`, [actor.id]
    ),
    query(
      `SELECT a.application_status AS status, COUNT(*)::int AS n FROM applications a JOIN job_postings j ON j.id = a.job_posting_id
        WHERE j.employer_id = $1 GROUP BY 1`, [actor.id]
    ),
    query(
      `SELECT a.id, a.application_reference, a.application_status, a.applied_at, j.id AS job_id, j.title, u.first_name, u.last_name
         FROM applications a JOIN job_postings j ON j.id = a.job_posting_id JOIN users u ON u.id = a.student_id
        WHERE j.employer_id = $1 ORDER BY a.applied_at DESC, a.id DESC LIMIT 8`, [actor.id]
    ),
  ]);
  const sum = (pred) => postings.rows.filter(pred).reduce((n, r) => n + r.n, 0);
  const byStatus = Object.fromEntries(apps.rows.map((r) => [r.status, r.n]));
  return {
    stats: {
      totalJobPostings: sum((r) => r.opportunity_type === 'job'),
      totalInternshipPostings: sum((r) => r.opportunity_type === 'internship'),
      activePostings: sum((r) => r.s === 'open' || r.s === 'scheduled'),
      closedPostings: sum((r) => r.s === 'closed' || r.s === 'removed'),
      draftPostings: sum((r) => r.s === 'draft'),
      totalApplications: Object.values(byStatus).reduce((a, b) => a + b, 0),
      pending: byStatus.pending || 0,
      shortlisted: byStatus.shortlisted || 0,
      accepted: byStatus.accepted || 0,
      rejected: byStatus.rejected || 0,
    },
    recentApplications: recent.rows.map((r) => ({
      id: r.id, reference: r.application_reference, status: r.application_status, appliedAt: r.applied_at,
      jobId: r.job_id, jobTitle: r.title, studentName: `${r.first_name} ${r.last_name}`,
    })),
  };
}

module.exports = { DISPLAY_STATUS, createPosting, updatePosting, setStatus, deletePosting, getOwnPosting, listOwnPostings, employerDashboard };

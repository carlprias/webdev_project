const { query, withTransaction } = require('../config/db');
const HttpError = require('../utils/httpError');
const { parsePagination, likePattern, pageMeta } = require('../utils/pagination');
const { cleanMultiline } = require('../validators/common');
const { logActivity } = require('./activityService');
const { notifyStatusChange } = require('./notificationService');

const STATUSES = ['pending', 'shortlisted', 'accepted', 'rejected'];
const SORTS = {
  recent: 'a.applied_at DESC, a.id DESC',
  oldest: 'a.applied_at ASC, a.id ASC',
  updated: 'last_update DESC NULLS LAST, a.id DESC',
  name: 'LOWER(su.last_name) ASC, LOWER(su.first_name) ASC, a.id ASC',
  title: 'LOWER(j.title) ASC, a.id ASC',
};

const FROM = `FROM applications a
  JOIN job_postings j ON j.id = a.job_posting_id
  JOIN employer_profiles ep ON ep.user_id = j.employer_id
  JOIN users su ON su.id = a.student_id`;

const LAST_UPDATE = `COALESCE((SELECT MAX(h.changed_at) FROM application_status_history h WHERE h.application_id = a.id), a.applied_at)`;
const JOB_IS_OPEN = `(j.posting_status = 'open' AND j.deadline >= CURRENT_DATE)`;

/** Employers and admins see applicant contact details; students never need them (they are the applicant). */
const canSeeApplicant = (user) => user.role === 'employer' || user.role === 'admin';

function shape(r, user, { asApplicant = false } = {}) {
  const item = {
    id: r.id,
    reference: r.application_reference,
    status: r.application_status,
    appliedAt: r.applied_at,
    lastStatusUpdate: r.last_update,
    documentCount: Number(r.doc_count),
    job: { id: r.job_id, title: r.title, opportunityType: r.opportunity_type, isOpen: r.job_is_open },
    organization: { id: r.employer_id, name: r.organization_name, hasLogo: !!r.organization_logo },
  };
  if (canSeeApplicant(user) && !asApplicant) {
    item.applicant = { id: r.student_id, name: `${r.first_name} ${r.last_name}`, email: r.email, contactNumber: r.contact_number };
  }
  if (user.role !== 'employer' || asApplicant) item.resubmissionAllowed = r.resubmission_allowed;
  return item;
}

const COLUMNS = `a.id, a.student_id, a.application_reference, a.application_status, a.applied_at, a.resubmission_allowed, a.cover_letter, a.additional_information,
  ${LAST_UPDATE} AS last_update,
  (SELECT COUNT(*) FROM application_documents d WHERE d.application_id = a.id) AS doc_count,
  j.id AS job_id, j.title, j.opportunity_type, j.employer_id, ${JOB_IS_OPEN} AS job_is_open,
  ep.organization_name, ep.organization_logo, su.first_name, su.last_name, su.email, su.contact_number`;

/** Builds role-scoped application views; employers can view either their applicants or their own submissions. */
function buildScope(user, q, { withStatus = true, asApplicant = false } = {}) {
  const where = [];
  const params = [];
  const add = (v) => { params.push(v); return `$${params.length}`; };

  if (asApplicant && !['student', 'employer'].includes(user.role)) throw new HttpError(403, 'You do not have permission to do that.', 'FORBIDDEN');
  if (asApplicant || user.role === 'student') where.push(`a.student_id = ${add(user.id)}`);
  else if (user.role === 'employer') where.push(`j.employer_id = ${add(user.id)}`);
  else if (user.role !== 'admin') throw new HttpError(403, 'You do not have permission to do that.', 'FORBIDDEN');

  if (q.jobId !== undefined && q.jobId !== '') {
    if (!/^\d{1,18}$/.test(String(q.jobId))) throw new HttpError(400, 'Invalid posting filter.', 'VALIDATION_ERROR');
    where.push(`a.job_posting_id = ${add(q.jobId)}`);
  }
  if (user.role === 'admin' && q.studentId !== undefined && q.studentId !== '') {
    if (!/^\d{1,18}$/.test(String(q.studentId))) throw new HttpError(400, 'Invalid student filter.', 'VALIDATION_ERROR');
    where.push(`a.student_id = ${add(q.studentId)}`);
  }
  if (withStatus && q.status) {
    if (!STATUSES.includes(q.status)) throw new HttpError(400, 'Invalid status filter.', 'VALIDATION_ERROR');
    where.push(`a.application_status = ${add(q.status)}`);
  }
  if (q.q && String(q.q).trim()) {
    const p = add(likePattern(String(q.q).trim().slice(0, 100)));
    const own = asApplicant || user.role === 'student';
    where.push(`(a.application_reference ILIKE ${p} OR j.title ILIKE ${p} OR ep.organization_name ILIKE ${p}
      ${own ? '' : `OR su.first_name ILIKE ${p} OR su.last_name ILIKE ${p} OR (su.first_name || ' ' || su.last_name) ILIKE ${p} OR su.email::text ILIKE ${p}`})`);
  }
  return { where: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

async function listApplications(user, q = {}, { asApplicant = false } = {}) {
  const pg = parsePagination(q, { defaultLimit: 10, maxLimit: 50 });
  const sort = q.sort === undefined || q.sort === '' ? 'recent' : q.sort;
  if (!SORTS[sort]) throw new HttpError(400, 'Invalid sort option.', 'VALIDATION_ERROR');
  if (sort === 'name' && (user.role === 'student' || asApplicant)) throw new HttpError(400, 'Invalid sort option.', 'VALIDATION_ERROR');

  const { where, params } = buildScope(user, q, { asApplicant });
  const total = Number((await query(`SELECT COUNT(*) ${FROM} ${where}`, params)).rows[0].count);
  const { rows } = await query(`SELECT ${COLUMNS} ${FROM} ${where} ORDER BY ${SORTS[sort]} LIMIT ${pg.limit} OFFSET ${pg.offset}`, params);

  // Counts per status for the same search/posting filters, so the status tabs can show how many are in each.
  const scope = buildScope(user, q, { withStatus: false, asApplicant });
  const counted = await query(`SELECT a.application_status AS s, COUNT(*)::int AS n ${FROM} ${scope.where} GROUP BY 1`, scope.params);
  const counts = { all: 0, pending: 0, shortlisted: 0, accepted: 0, rejected: 0 };
  counted.rows.forEach((r) => { counts[r.s] = r.n; counts.all += r.n; });

  return { applications: rows.map((r) => shape(r, user, { asApplicant })), counts, pagination: pageMeta(pg, total) };
}

/** Loads one application the caller may see. Anyone else is told it does not exist. */
async function loadAccessible(user, id, { asApplicant = false } = {}) {
  if (!/^\d{1,18}$/.test(String(id))) throw new HttpError(404, 'Application not found.', 'NOT_FOUND');
  const { rows } = await query(`SELECT ${COLUMNS} ${FROM} WHERE a.id = $1`, [id]);
  const r = rows[0];
  const ok = r && (user.role === 'admin'
    || ((user.role === 'student' || asApplicant) && String(r.student_id) === String(user.id))
    || (user.role === 'employer' && String(r.employer_id) === String(user.id)));
  if (!ok) throw new HttpError(404, 'Application not found.', 'NOT_FOUND');
  return r;
}

async function getHistory(user, id, row, { asApplicant = false } = {}) {
  const r = row || (await loadAccessible(user, id, { asApplicant }));
  const { rows } = await query(
    `SELECT h.id, h.previous_status, h.new_status, h.remarks, h.changed_at, h.changed_by, h.interview_scheduled_at,
            hu.role AS actor_role, hu.first_name, hu.last_name, hep.organization_name
       FROM application_status_history h
       LEFT JOIN users hu ON hu.id = h.changed_by
       LEFT JOIN employer_profiles hep ON hep.user_id = hu.id
      WHERE h.application_id = $1 ORDER BY h.changed_at ASC, h.id ASC`,
    [r.id]
  );
  return rows.map((h) => {
    // Applicants see their own actions and the organization or administrator behind status changes, not personal names.
    let name = null;
    if (asApplicant && String(h.changed_by) === String(user.id)) name = 'You';
    else if (canSeeApplicant(user) && !asApplicant) name = h.first_name ? `${h.first_name} ${h.last_name}` : null;
    else name = h.actor_role === 'student' ? 'You' : h.actor_role === 'employer' ? h.organization_name : 'Administrator';
    return {
      id: h.id,
      previousStatus: h.previous_status,
      newStatus: h.new_status,
      remarks: h.remarks,
      interviewScheduledAt: h.interview_scheduled_at,
      changedAt: h.changed_at,
      changedBy: { role: h.actor_role, name },
    };
  });
}

async function getApplication(user, id, { asApplicant = false } = {}) {
  const r = await loadAccessible(user, id, { asApplicant });
  const [docs, history, resume] = await Promise.all([
    query('SELECT id, document_name, document_type FROM application_documents WHERE application_id = $1 ORDER BY id', [r.id]),
    getHistory(user, id, r, { asApplicant }),
    query('SELECT resume_path FROM applications WHERE id = $1', [r.id]),
  ]);
  const detail = {
    ...shape(r, user, { asApplicant }),
    coverLetter: r.cover_letter,
    additionalInformation: r.additional_information,
    hasResume: !!resume.rows[0].resume_path,
    documents: docs.rows.map((d) => ({ id: d.id, name: d.document_name, type: d.document_type })),
    history,
  };
  if (canSeeApplicant(user) && !asApplicant) {
    // Only recruitment-relevant profile details are shared with employers: no age, sex or home address.
    const p = (await query('SELECT educational_background, skills, work_experience, certifications FROM student_profiles WHERE user_id = $1', [r.student_id])).rows[0];
    detail.applicantProfile = p
      ? { educationalBackground: p.educational_background, skills: p.skills, workExperience: p.work_experience, certifications: p.certifications }
      : { educationalBackground: [], skills: [], workExperience: [], certifications: [] };
  }
  return detail;
}

/**
 * The posting's employer decides applications; shortlisting requires an interview time,
 * and applications cannot be moved back to pending. Administrators can monitor only.
 */
async function updateStatus(user, id, status, remarksInput, interviewScheduledAtInput, ip) {
  if (!STATUSES.includes(status)) throw new HttpError(400, 'Status must be shortlisted, accepted or rejected.', 'VALIDATION_ERROR', { status: 'Choose a valid status.' });
  const remarks = cleanMultiline(remarksInput) || null;
  if (remarks && remarks.length > 1000) throw new HttpError(400, 'Remarks must be 1000 characters or fewer.', 'VALIDATION_ERROR', { remarks: 'Remarks must be 1000 characters or fewer.' });
  let interviewScheduledAt = null;
  if (status === 'shortlisted') {
    const scheduledDate = typeof interviewScheduledAtInput === 'string' ? new Date(interviewScheduledAtInput) : null;
    if (!scheduledDate || !Number.isFinite(scheduledDate.getTime()) || scheduledDate.toISOString() !== interviewScheduledAtInput) {
      throw new HttpError(400, 'A valid interview date and time is required when shortlisting.', 'VALIDATION_ERROR', { interviewScheduledAt: 'Choose a valid interview date and time.' });
    }
    if (scheduledDate.getTime() <= Date.now()) {
      throw new HttpError(400, 'The interview date and time must be in the future.', 'VALIDATION_ERROR', { interviewScheduledAt: 'Choose a future interview date and time.' });
    }
    interviewScheduledAt = scheduledDate.toISOString();
  } else if (interviewScheduledAtInput !== undefined && interviewScheduledAtInput !== null && interviewScheduledAtInput !== '') {
    throw new HttpError(400, 'An interview schedule can only be provided when shortlisting.', 'VALIDATION_ERROR', { interviewScheduledAt: 'Only set an interview schedule when shortlisting.' });
  }

  return withTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT a.id, a.student_id, a.application_status, a.application_reference, j.id AS job_id, j.title, j.employer_id, ep.organization_name
         FROM applications a JOIN job_postings j ON j.id = a.job_posting_id JOIN employer_profiles ep ON ep.user_id = j.employer_id
        WHERE a.id = $1 FOR UPDATE OF a`,
      [/^\d{1,18}$/.test(String(id)) ? id : 0]
    );
    const a = rows[0];
    if (!a || String(a.employer_id) !== String(user.id)) throw new HttpError(404, 'Application not found.', 'NOT_FOUND');
    if (a.application_status === status) throw new HttpError(400, `The application is already ${status}.`, 'VALIDATION_ERROR', { status: `Already ${status}.` });
    if (status === 'pending') throw new HttpError(400, 'Applications cannot be moved back to pending.', 'INVALID_STATUS_TRANSITION', { status: 'An application cannot be moved back to pending.' });

    await client.query('UPDATE applications SET application_status = $2 WHERE id = $1', [a.id, status]);
    await client.query(
      'INSERT INTO application_status_history (application_id, previous_status, new_status, changed_by, remarks, interview_scheduled_at) VALUES ($1,$2,$3,$4,$5,$6)',
      [a.id, a.application_status, status, user.id, remarks, interviewScheduledAt]
    );
    await notifyStatusChange(client, {
      studentId: a.student_id,
      applicationId: a.id,
      jobId: a.job_id,
      jobTitle: a.title,
      organizationName: a.organization_name,
      newStatus: status,
      remarks,
      interviewScheduledAt,
    });
    await logActivity({ userId: user.id, action: 'APPLICATION_STATUS_CHANGED', description: `Changed application ${a.application_reference} from ${a.application_status} to ${status}.`, ip }, client);
    return a;
  }).then((a) => getApplication(user, a.id));
}

module.exports = { listApplications, getApplication, getHistory, updateStatus, STATUSES };

const { query } = require('../config/db');
const HttpError = require('../utils/httpError');
const { parsePagination, likePattern, pageMeta } = require('../utils/pagination');

const OPPORTUNITY_TYPES = ['job', 'internship'];
const EMPLOYMENT_TYPES = ['internship', 'full_time', 'part_time', 'temporary'];
const ARRANGEMENTS = ['on_site', 'remote', 'hybrid'];
const STATUS_FILTERS = ['open', 'closed', 'all'];
const SORTS = {
  recent: 'j.created_at DESC, j.id DESC',
  oldest: 'j.created_at ASC, j.id ASC',
  deadline: 'j.deadline ASC, j.id ASC',
  alphabetical: 'LOWER(j.title) ASC, j.id ASC',
};

// A posting is shown publicly once it is published (not a draft), its opening date has arrived,
// and its employer account is active. "Open" additionally requires the deadline not to have passed.
const VISIBLE = `j.posting_status <> 'draft' AND j.removed_at IS NULL AND j.opening_date <= CURRENT_DATE AND u.account_status = 'active'`;
const IS_OPEN = `(j.posting_status = 'open' AND j.deadline >= CURRENT_DATE)`;
const FROM = `FROM job_postings j
  JOIN users u ON u.id = j.employer_id
  JOIN employer_profiles ep ON ep.user_id = j.employer_id`;

const csv = (v) => (typeof v === 'string' && v.trim() ? v.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 10) : []);
const enumList = (v, allowed, name) => {
  const list = csv(v);
  const bad = list.find((x) => !allowed.includes(x));
  if (bad) throw new HttpError(400, `Invalid ${name} filter: ${bad}.`, 'VALIDATION_ERROR');
  return list;
};
const positiveInt = (v, name, max = 365) => {
  if (v === undefined || v === '') return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > max) throw new HttpError(400, `Invalid ${name} filter.`, 'VALIDATION_ERROR');
  return n;
};

const cardShape = (r) => ({
  id: r.id,
  title: r.title,
  opportunityType: r.opportunity_type,
  employmentType: r.employment_type,
  workArrangement: r.work_arrangement,
  workLocation: r.work_location,
  salaryOrAllowance: r.salary_or_allowance,
  requiredSkills: r.required_skills,
  shortDescription: r.short_description,
  postedAt: r.created_at,
  openingDate: r.opening_date,
  deadline: r.deadline,
  status: r.is_open ? 'open' : 'closed',
  organization: { id: r.employer_id, name: r.organization_name, hasLogo: !!r.organization_logo },
});

const CARD_COLUMNS = `j.id, j.title, j.opportunity_type, j.employment_type, j.work_arrangement, j.work_location,
  j.salary_or_allowance, j.required_skills, LEFT(j.description, 260) AS short_description, j.created_at,
  j.opening_date, j.deadline, j.employer_id, ep.organization_name, ep.organization_logo,
  ${IS_OPEN} AS is_open`;

/** Public, filterable, sortable, paginated listing of published opportunities. */
async function listJobs(q = {}, user = null) {
  const pg = parsePagination(q, { defaultLimit: 10, maxLimit: 50 });
  const where = [VISIBLE];
  const params = [];
  const add = (v) => { params.push(v); return `$${params.length}`; };

  const status = q.status || 'open';
  if (!STATUS_FILTERS.includes(status)) throw new HttpError(400, 'Invalid status filter.', 'VALIDATION_ERROR');
  if (status === 'open') where.push(IS_OPEN);
  if (status === 'closed') where.push(`NOT ${IS_OPEN}`);

  if (q.type) {
    if (!OPPORTUNITY_TYPES.includes(q.type)) throw new HttpError(400, 'Invalid category filter.', 'VALIDATION_ERROR');
    where.push(`j.opportunity_type = ${add(q.type)}`);
  }
  const employmentTypes = enumList(q.employmentType, EMPLOYMENT_TYPES, 'employment type');
  if (employmentTypes.length) where.push(`j.employment_type = ANY(${add(employmentTypes)})`);
  const arrangements = enumList(q.arrangement, ARRANGEMENTS, 'work arrangement');
  if (arrangements.length) where.push(`j.work_arrangement = ANY(${add(arrangements)})`);

  const posted = positiveInt(q.postedWithin, 'posted date');
  if (posted) where.push(`j.created_at >= NOW() - (${add(posted)} || ' days')::interval`);
  const deadlineIn = positiveInt(q.deadlineWithin, 'deadline');
  if (deadlineIn) where.push(`j.deadline <= CURRENT_DATE + ${add(deadlineIn)}::int`);

  if (q.location && String(q.location).trim()) where.push(`j.work_location ILIKE ${add(likePattern(String(q.location).trim().slice(0, 100)))}`);
  if (q.company && String(q.company).trim()) where.push(`ep.organization_name ILIKE ${add(likePattern(String(q.company).trim().slice(0, 100)))}`);

  const skills = csv(q.skills).map((s) => likePattern(s.slice(0, 50)));
  if (skills.length) where.push(`EXISTS (SELECT 1 FROM unnest(j.required_skills) sk WHERE sk ILIKE ANY(${add(skills)}))`);

  // Keywords: every word must appear in the title, description, duties, qualifications, company, location or a skill.
  const terms = String(q.q || '').trim().split(/\s+/).filter(Boolean).slice(0, 6);
  for (const term of terms) {
    const p = add(likePattern(term.slice(0, 60)));
    where.push(`(j.title ILIKE ${p} OR j.description ILIKE ${p} OR j.responsibilities ILIKE ${p} OR j.qualifications ILIKE ${p}
      OR ep.organization_name ILIKE ${p} OR j.work_location ILIKE ${p}
      OR EXISTS (SELECT 1 FROM unnest(j.required_skills) sk WHERE sk ILIKE ${p}))`);
  }

  const sort = q.sort === undefined || q.sort === '' ? 'recent' : q.sort;
  if (!SORTS[sort]) throw new HttpError(400, 'Invalid sort option.', 'VALIDATION_ERROR');

  const clause = `WHERE ${where.join(' AND ')}`;
  const total = Number((await query(`SELECT COUNT(*) ${FROM} ${clause}`, params)).rows[0].count);
  const { rows } = await query(
    `SELECT ${CARD_COLUMNS} ${FROM} ${clause} ORDER BY ${SORTS[sort]} LIMIT ${pg.limit} OFFSET ${pg.offset}`,
    params
  );
  let jobs = rows.map(cardShape);
  if (user && ['student', 'employer'].includes(user.role)) jobs = await require('./savedJobService').markSaved(user.id, jobs);
  return { jobs, pagination: pageMeta(pg, total) };
}

/** Full posting details. Applicant accounts also get their own application (if any) for this posting. */
async function getJob(id, user) {
  if (!/^\d{1,18}$/.test(String(id))) throw new HttpError(404, 'Opportunity not found.', 'NOT_FOUND');
  const { rows } = await query(
    `SELECT j.*, ${IS_OPEN} AS is_open, ep.organization_name, ep.organization_description, ep.organization_address,
            ep.organization_logo, ep.contact_person
       ${FROM} WHERE j.id = $1 AND ${VISIBLE}`,
    [id]
  );
  const r = rows[0];
  if (!r) throw new HttpError(404, 'Opportunity not found.', 'NOT_FOUND');

  const job = {
    ...cardShape({ ...r, short_description: null }),
    ownOrganization: !!(user && (user.roles || [user.role]).includes('employer') && String(user.id) === String(r.employer_id)),
    description: r.description,
    responsibilities: r.responsibilities,
    qualifications: r.qualifications,
    educationalRequirements: r.educational_requirements,
    requiredDocuments: r.required_documents,
    internshipDuration: r.internship_duration,
    availablePositions: r.available_positions,
    organization: {
      id: r.employer_id, name: r.organization_name, hasLogo: !!r.organization_logo,
      description: r.organization_description, address: r.organization_address, contactPerson: r.contact_person,
    },
    application: null,
  };
  if (user && ['student', 'employer'].includes(user.role)) {
    const app = (await query(
      'SELECT id, application_reference, application_status, applied_at, resubmission_allowed FROM applications WHERE student_id = $1 AND job_posting_id = $2',
      [user.id, r.id]
    )).rows[0];
    job.saved = await require('./savedJobService').isSaved(user.id, r.id);
    if (app) job.application = { id: app.id, reference: app.application_reference, status: app.application_status, appliedAt: app.applied_at, resubmissionAllowed: app.resubmission_allowed };
  }
  return job;
}

module.exports = { listJobs, getJob, cardShape, CARD_COLUMNS, FROM, VISIBLE, IS_OPEN };

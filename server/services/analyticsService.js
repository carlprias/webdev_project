/* Phase 11: analytics for employers (their own postings only) and administrators (whole system). */
const { query } = require('../config/db');
const HttpError = require('../utils/httpError');

const PERIODS = [7, 30, 90, 365];
const STATUSES = ['pending', 'shortlisted', 'accepted', 'rejected'];

function parseDays(v) {
  if (v === undefined || v === '') return 30;
  const n = Number(v);
  if (!PERIODS.includes(n)) throw new HttpError(400, `Choose a period of ${PERIODS.join(', ')} days.`, 'VALIDATION_ERROR');
  return n;
}

/** One row per calendar day in the period (zeros included) so charts have no gaps. */
async function dailySeries(table, column, days, extraWhere = '', params = []) {
  const { rows } = await query(
    `SELECT to_char(d.day, 'YYYY-MM-DD') AS day, COALESCE(c.n, 0)::int AS n
       FROM generate_series(CURRENT_DATE - ($1::int - 1), CURRENT_DATE, interval '1 day') AS d(day)
       LEFT JOIN (SELECT ${column}::date AS day, COUNT(*) AS n FROM ${table}
                   WHERE ${column} >= CURRENT_DATE - ($1::int - 1) ${extraWhere} GROUP BY 1) c ON c.day = d.day::date
      ORDER BY d.day`,
    [days, ...params]
  );
  return rows.map((r) => ({ date: r.day, count: r.n }));
}

const statusCounts = (rows) => {
  const out = Object.fromEntries(STATUSES.map((s) => [s, 0]));
  rows.forEach((r) => { out[r.status] = r.n; });
  out.total = STATUSES.reduce((a, s) => a + out[s], 0);
  return out;
};
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : 0);

async function employerAnalytics(employerId, rawDays) {
  const days = parseDays(rawDays);
  const [byStatus, series, perPosting, decision, skills] = await Promise.all([
    query(`SELECT a.application_status AS status, COUNT(*)::int AS n FROM applications a JOIN job_postings j ON j.id = a.job_posting_id
            WHERE j.employer_id = $1 AND a.applied_at >= CURRENT_DATE - ($2::int - 1) GROUP BY 1`, [employerId, days]),
    dailySeries('applications a JOIN job_postings j ON j.id = a.job_posting_id', 'a.applied_at', days, 'AND j.employer_id = $2', [employerId]),
    query(
      `SELECT j.id, j.title, j.opportunity_type, j.posting_status, j.deadline, j.removed_at,
              (j.posting_status = 'open' AND j.deadline >= CURRENT_DATE AND j.removed_at IS NULL) AS is_open,
              COUNT(a.id)::int AS applicants,
              COUNT(a.id) FILTER (WHERE a.application_status = 'pending')::int AS pending,
              COUNT(a.id) FILTER (WHERE a.application_status = 'shortlisted')::int AS shortlisted,
              COUNT(a.id) FILTER (WHERE a.application_status = 'accepted')::int AS accepted,
              COUNT(a.id) FILTER (WHERE a.application_status = 'rejected')::int AS rejected,
              (SELECT COUNT(*) FROM saved_jobs s WHERE s.job_posting_id = j.id)::int AS saves
         FROM job_postings j LEFT JOIN applications a ON a.job_posting_id = j.id
        WHERE j.employer_id = $1 AND j.posting_status <> 'draft'
        GROUP BY j.id ORDER BY applicants DESC, j.created_at DESC, j.id DESC LIMIT 100`, [employerId]),
    // Time from submission to this employer's first decision (any status change made by the employer).
    query(
      `SELECT AVG(EXTRACT(EPOCH FROM (h.first_at - a.applied_at)) / 3600)::float AS avg_hours, COUNT(*)::int AS decided
         FROM applications a JOIN job_postings j ON j.id = a.job_posting_id
         JOIN LATERAL (SELECT MIN(changed_at) AS first_at FROM application_status_history WHERE application_id = a.id AND changed_by = j.employer_id) h ON h.first_at IS NOT NULL
        WHERE j.employer_id = $1 AND a.applied_at >= CURRENT_DATE - ($2::int - 1)`, [employerId, days]),
    // Skills of applicants, counted only: no names or profiles are returned.
    query(
      `SELECT LOWER(sk) AS skill, COUNT(DISTINCT a.student_id)::int AS n
         FROM applications a JOIN job_postings j ON j.id = a.job_posting_id
         JOIN student_profiles sp ON sp.user_id = a.student_id, unnest(sp.skills) sk
        WHERE j.employer_id = $1 AND a.applied_at >= CURRENT_DATE - ($2::int - 1)
        GROUP BY 1 ORDER BY n DESC, skill ASC LIMIT 10`, [employerId, days]),
  ]);
  const totals = statusCounts(byStatus.rows);
  const decided = totals.shortlisted + totals.accepted + totals.rejected;
  return {
    period: { days },
    totals: { ...totals, decided, shortlistRate: pct(totals.shortlisted + totals.accepted, totals.total), acceptanceRate: pct(totals.accepted, totals.total) },
    averageDecisionHours: decision.rows[0].avg_hours === null ? null : Math.round(decision.rows[0].avg_hours * 10) / 10,
    applicationsPerDay: series,
    postings: perPosting.rows.map((r) => ({
      id: r.id, title: r.title, opportunityType: r.opportunity_type, deadline: r.deadline, saves: r.saves,
      status: r.removed_at ? 'removed' : r.is_open ? 'open' : 'closed',
      applicants: r.applicants, pending: r.pending, shortlisted: r.shortlisted, accepted: r.accepted, rejected: r.rejected,
      acceptanceRate: pct(r.accepted, r.applicants),
    })),
    topApplicantSkills: skills.rows.map((r) => ({ skill: r.skill, applicants: r.n })),
  };
}

async function adminAnalytics(rawDays) {
  const days = parseDays(rawDays);
  const since = 'CURRENT_DATE - ($1::int - 1)';
  const [users, apps, posts, byStatus, byType, byEmployment, orgs, demand, supply, decision] = await Promise.all([
    dailySeries('users', 'created_at', days),
    dailySeries('applications', 'applied_at', days),
    dailySeries('job_postings', 'created_at', days, `AND posting_status <> 'draft'`),
    query(`SELECT application_status AS status, COUNT(*)::int AS n FROM applications WHERE applied_at >= ${since} GROUP BY 1`, [days]),
    query(`SELECT opportunity_type AS k, COUNT(*)::int AS n FROM job_postings WHERE posting_status <> 'draft' AND created_at >= ${since} GROUP BY 1`, [days]),
    query(`SELECT employment_type AS k, COUNT(*)::int AS n FROM job_postings WHERE posting_status <> 'draft' AND created_at >= ${since} GROUP BY 1`, [days]),
    query(
      `SELECT ep.user_id AS id, ep.organization_name AS name,
              COUNT(DISTINCT j.id) FILTER (WHERE j.posting_status <> 'draft')::int AS postings,
              COUNT(a.id)::int AS applicants,
              COUNT(a.id) FILTER (WHERE a.application_status <> 'pending')::int AS decided,
              COUNT(a.id) FILTER (WHERE a.application_status = 'accepted')::int AS accepted
         FROM employer_profiles ep JOIN job_postings j ON j.employer_id = ep.user_id
         LEFT JOIN applications a ON a.job_posting_id = j.id AND a.applied_at >= ${since}
        WHERE j.posting_status <> 'draft' GROUP BY ep.user_id, ep.organization_name HAVING COUNT(a.id) > 0
        ORDER BY applicants DESC, name ASC LIMIT 10`, [days]),
    query(`SELECT LOWER(sk) AS skill, COUNT(*)::int AS n FROM job_postings j, unnest(j.required_skills) sk
            WHERE j.posting_status = 'open' AND j.removed_at IS NULL AND j.deadline >= CURRENT_DATE GROUP BY 1 ORDER BY n DESC, skill ASC LIMIT 10`),
    query(`SELECT LOWER(sk) AS skill, COUNT(*)::int AS n FROM student_profiles sp JOIN users u ON u.id = sp.user_id AND u.account_status = 'active', unnest(sp.skills) sk
            GROUP BY 1 ORDER BY n DESC, skill ASC LIMIT 10`),
    query(
      `SELECT AVG(EXTRACT(EPOCH FROM (h.first_at - a.applied_at)) / 3600)::float AS avg_hours
         FROM applications a JOIN job_postings j ON j.id = a.job_posting_id
         JOIN LATERAL (SELECT MIN(changed_at) AS first_at FROM application_status_history WHERE application_id = a.id AND changed_by = j.employer_id) h ON h.first_at IS NOT NULL
        WHERE a.applied_at >= ${since}`, [days]),
  ]);
  const totals = statusCounts(byStatus.rows);
  const sum = (s) => s.reduce((a, r) => a + r.count, 0);
  const kv = (rows) => Object.fromEntries(rows.map((r) => [r.k, r.n]));
  return {
    period: { days },
    totals: { newUsers: sum(users), newApplications: sum(apps), newPostings: sum(posts), applications: totals, acceptanceRate: pct(totals.accepted, totals.total) },
    averageDecisionHours: decision.rows[0].avg_hours === null ? null : Math.round(decision.rows[0].avg_hours * 10) / 10,
    newUsersPerDay: users, applicationsPerDay: apps, postingsPerDay: posts,
    postingsByCategory: { job: 0, internship: 0, ...kv(byType.rows) },
    postingsByEmploymentType: kv(byEmployment.rows),
    topEmployers: orgs.rows.map((r) => ({ id: r.id, name: r.name, postings: r.postings, applicants: r.applicants, responseRate: pct(r.decided, r.applicants), accepted: r.accepted })),
    skillsInDemand: demand.rows.map((r) => ({ skill: r.skill, postings: r.n })),
    studentSkills: supply.rows.map((r) => ({ skill: r.skill, students: r.n })),
  };
}

const MAX_EXPORT_ROWS = 20000;
const ymd = (v, name) => {
  if (v === undefined || v === '') return null;
  // Round-trip so impossible dates such as 2026-02-31 are refused here instead of failing in the database.
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v)) || new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) !== v) throw new HttpError(400, `Invalid ${name} date. Use YYYY-MM-DD.`, 'VALIDATION_ERROR');
  return v;
};

/** Employers export applicants to their own postings: recruitment details only (no age, sex, gender or address). */
async function employerApplicantsExport(employerId, q = {}) {
  const where = ['j.employer_id = $1'];
  const params = [employerId];
  if (q.status) {
    if (!STATUSES.includes(q.status)) throw new HttpError(400, 'Invalid status filter.', 'VALIDATION_ERROR');
    params.push(q.status); where.push(`a.application_status = $${params.length}`);
  }
  if (q.jobId) {
    if (!/^\d{1,18}$/.test(String(q.jobId))) throw new HttpError(400, 'Invalid posting filter.', 'VALIDATION_ERROR');
    params.push(q.jobId); where.push(`j.id = $${params.length}`);
  }
  const from = ymd(q.from, 'from'); const to = ymd(q.to, 'to');
  if (from) { params.push(from); where.push(`a.applied_at >= $${params.length}::date`); }
  if (to) { params.push(to); where.push(`a.applied_at < $${params.length}::date + 1`); }
  const { rows } = await query(
    `SELECT a.application_reference, u.first_name, u.last_name, u.email, u.contact_number, j.title, a.applied_at, a.application_status, a.updated_at
       FROM applications a JOIN job_postings j ON j.id = a.job_posting_id JOIN users u ON u.id = a.student_id
      WHERE ${where.join(' AND ')} ORDER BY a.applied_at DESC, a.id DESC LIMIT ${MAX_EXPORT_ROWS}`, params);
  return {
    filename: 'applicants.csv',
    headers: ['Reference', 'First name', 'Last name', 'Email', 'Contact number', 'Posting', 'Applied', 'Status', 'Last updated'],
    rows: rows.map((r) => [r.application_reference, r.first_name, r.last_name, r.email, r.contact_number, r.title, r.applied_at, r.application_status, r.updated_at]),
  };
}

const ADMIN_REPORTS = {
  users: {
    headers: ['ID', 'First name', 'Last name', 'Email', 'Role', 'Status', 'Email verified', 'Organization', 'Joined', 'Last sign-in'],
    sql: `SELECT u.id, u.first_name, u.last_name, u.email, u.role, u.account_status, u.email_verified, ep.organization_name, u.created_at, u.last_login_at
            FROM users u LEFT JOIN employer_profiles ep ON ep.user_id = u.id`,
    dateColumn: 'u.created_at', order: 'u.id',
  },
  postings: {
    headers: ['ID', 'Title', 'Organization', 'Category', 'Employment type', 'Location', 'Status', 'Opening date', 'Deadline', 'Applicants', 'Created', 'Removed'],
    sql: `SELECT j.id, j.title, ep.organization_name, j.opportunity_type, j.employment_type, j.work_location,
                 CASE WHEN j.removed_at IS NOT NULL THEN 'removed' ELSE j.posting_status END AS status, j.opening_date, j.deadline,
                 (SELECT COUNT(*) FROM applications a WHERE a.job_posting_id = j.id) AS applicants, j.created_at, j.removed_at IS NOT NULL AS removed
            FROM job_postings j JOIN employer_profiles ep ON ep.user_id = j.employer_id`,
    dateColumn: 'j.created_at', order: 'j.id',
  },
  applications: {
    headers: ['Reference', 'Applicant', 'Applicant email', 'Posting', 'Organization', 'Applied', 'Status', 'Last updated'],
    sql: `SELECT a.application_reference, u.first_name || ' ' || u.last_name, u.email, j.title, ep.organization_name, a.applied_at, a.application_status, a.updated_at
            FROM applications a JOIN users u ON u.id = a.student_id JOIN job_postings j ON j.id = a.job_posting_id JOIN employer_profiles ep ON ep.user_id = j.employer_id`,
    dateColumn: 'a.applied_at', order: 'a.id',
  },
  activity: {
    headers: ['When', 'User', 'Role', 'Action', 'Details', 'IP address'],
    sql: `SELECT l.created_at, u.email, u.role, l.action, l.description, l.ip_address FROM activity_logs l LEFT JOIN users u ON u.id = l.user_id`,
    dateColumn: 'l.created_at', order: 'l.id',
  },
};

async function adminExport(type, q = {}) {
  const spec = ADMIN_REPORTS[type];
  if (!spec) throw new HttpError(404, 'Unknown report.', 'NOT_FOUND');
  const where = []; const params = [];
  const from = ymd(q.from, 'from'); const to = ymd(q.to, 'to');
  if (from) { params.push(from); where.push(`${spec.dateColumn} >= $${params.length}::date`); }
  if (to) { params.push(to); where.push(`${spec.dateColumn} < $${params.length}::date + 1`); }
  const { rows } = await query(`${spec.sql} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY ${spec.order} DESC LIMIT ${MAX_EXPORT_ROWS}`, params);
  return { filename: `${type}.csv`, headers: spec.headers, rows: rows.map((r) => Object.values(r)) };
}

module.exports = { employerAnalytics, adminAnalytics, employerApplicantsExport, adminExport, PERIODS };

const { query } = require('../config/db');
const HttpError = require('../utils/httpError');
const { parsePagination, likePattern, pageMeta } = require('../utils/pagination');

const STATUSES = ['pending', 'shortlisted', 'accepted', 'rejected'];

/** Recent status history entries across all applications, newest first. */
async function listStatusChanges(q = {}) {
  const pg = parsePagination(q, { defaultLimit: 15, maxLimit: 50 });
  const where = [];
  const params = [];
  const add = (v) => { params.push(v); return `$${params.length}`; };
  if (q.status) {
    if (!STATUSES.includes(q.status)) throw new HttpError(400, 'Invalid status filter.', 'VALIDATION_ERROR');
    where.push(`h.new_status = ${add(q.status)}`);
  }
  if (q.kind) {
    if (!['decisions', 'submissions'].includes(q.kind)) throw new HttpError(400, 'Invalid kind filter.', 'VALIDATION_ERROR');
    where.push(q.kind === 'decisions' ? `hu.role = 'employer'` : `hu.role = 'student'`);
  }
  if (q.q && String(q.q).trim()) {
    const p = add(likePattern(String(q.q).trim().slice(0, 100)));
    where.push(`(a.application_reference ILIKE ${p} OR j.title ILIKE ${p} OR ep.organization_name ILIKE ${p} OR (su.first_name || ' ' || su.last_name) ILIKE ${p} OR su.email::text ILIKE ${p})`);
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const from = `FROM application_status_history h
    JOIN applications a ON a.id = h.application_id JOIN job_postings j ON j.id = a.job_posting_id
    JOIN employer_profiles ep ON ep.user_id = j.employer_id JOIN users su ON su.id = a.student_id
    LEFT JOIN users hu ON hu.id = h.changed_by`;
  const total = Number((await query(`SELECT COUNT(*) ${from} ${clause}`, params)).rows[0].count);
  const { rows } = await query(
    `SELECT h.id, h.previous_status, h.new_status, h.remarks, h.changed_at, a.id AS application_id, a.application_reference,
            j.id AS job_id, j.title, ep.organization_name, su.first_name AS s_first, su.last_name AS s_last, hu.role AS actor_role, hu.first_name AS a_first, hu.last_name AS a_last
       ${from} ${clause} ORDER BY h.changed_at DESC, h.id DESC LIMIT ${pg.limit} OFFSET ${pg.offset}`, params
  );
  return {
    changes: rows.map((r) => ({
      id: r.id, previousStatus: r.previous_status, newStatus: r.new_status, remarks: r.remarks, changedAt: r.changed_at,
      application: { id: r.application_id, reference: r.application_reference },
      job: { id: r.job_id, title: r.title, organizationName: r.organization_name },
      student: `${r.s_first} ${r.s_last}`,
      actor: r.a_first ? { name: `${r.a_first} ${r.a_last}`, role: r.actor_role } : null,
    })),
    pagination: pageMeta(pg, total),
  };
}

const parseDay = (v, name, endOfDay) => {
  if (v === undefined || v === '') return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v)) || Number.isNaN(Date.parse(v))) throw new HttpError(400, `Invalid ${name} date. Use YYYY-MM-DD.`, 'VALIDATION_ERROR');
  return endOfDay ? `${v} 23:59:59.999` : `${v} 00:00:00`;
};

/** Searchable, filterable audit log. */
async function listActivityLogs(q = {}) {
  const pg = parsePagination(q, { defaultLimit: 25, maxLimit: 100 });
  const where = [];
  const params = [];
  const add = (v) => { params.push(v); return `$${params.length}`; };
  if (q.action) where.push(`l.action = ${add(String(q.action).slice(0, 60))}`);
  if (q.userId !== undefined && q.userId !== '') {
    if (!/^\d{1,18}$/.test(String(q.userId))) throw new HttpError(400, 'Invalid user filter.', 'VALIDATION_ERROR');
    where.push(`l.user_id = ${add(q.userId)}`);
  }
  const from = parseDay(q.from, 'from', false); const to = parseDay(q.to, 'to', true);
  if (from) where.push(`l.created_at >= ${add(from)}::timestamp`);
  if (to) where.push(`l.created_at <= ${add(to)}::timestamp`);
  if (q.q && String(q.q).trim()) {
    const p = add(likePattern(String(q.q).trim().slice(0, 100)));
    where.push(`(l.description ILIKE ${p} OR l.action ILIKE ${p} OR l.ip_address ILIKE ${p} OR u.email::text ILIKE ${p} OR (u.first_name || ' ' || u.last_name) ILIKE ${p})`);
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const fromSql = 'FROM activity_logs l LEFT JOIN users u ON u.id = l.user_id';
  const [total, rows, actions] = await Promise.all([
    query(`SELECT COUNT(*) ${fromSql} ${clause}`, params),
    query(`SELECT l.id, l.action, l.description, l.ip_address, l.created_at, l.user_id, u.first_name, u.last_name, u.email, u.role ${fromSql} ${clause}
            ORDER BY l.created_at DESC, l.id DESC LIMIT ${pg.limit} OFFSET ${pg.offset}`, params),
    query('SELECT DISTINCT action FROM activity_logs ORDER BY action'),
  ]);
  return {
    logs: rows.rows.map((r) => ({
      id: r.id, action: r.action, description: r.description, ipAddress: r.ip_address, createdAt: r.created_at,
      user: r.user_id ? { id: r.user_id, name: `${r.first_name} ${r.last_name}`, email: r.email, role: r.role } : null,
    })),
    actions: actions.rows.map((r) => r.action),
    pagination: pageMeta(pg, Number(total.rows[0].count)),
  };
}

module.exports = { listStatusChanges, listActivityLogs };

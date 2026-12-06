/* Phase 10: public organization pages. Only active employers are shown; contact email and phone are never exposed. */
const { query } = require('../config/db');
const HttpError = require('../utils/httpError');
const { parsePagination, likePattern, pageMeta } = require('../utils/pagination');
const { CARD_COLUMNS, FROM, VISIBLE, IS_OPEN, cardShape } = require('./jobService');

const OPEN_COUNT = `(SELECT COUNT(*) FROM job_postings j WHERE j.employer_id = u.id AND j.posting_status = 'open' AND j.removed_at IS NULL
                      AND j.opening_date <= CURRENT_DATE AND j.deadline >= CURRENT_DATE)::int`;

const summary = (r) => ({
  id: r.id, name: r.organization_name, hasLogo: !!r.organization_logo, address: r.organization_address,
  description: r.organization_description ? r.organization_description.slice(0, 220) : null, openPostings: r.open_postings,
});

async function listOrganizations(q = {}) {
  const pg = parsePagination(q, { defaultLimit: 12, maxLimit: 50 });
  const where = [`(u.role = 'employer' OR EXISTS (SELECT 1 FROM employer_applications ea WHERE ea.user_id=u.id AND ea.status='approved'))`, `u.account_status = 'active'`];
  const params = [];
  const term = String(q.q || '').trim().slice(0, 100);
  if (term) { params.push(likePattern(term)); where.push(`ep.organization_name ILIKE $${params.length}`); }
  // Organizations with nothing to show are hidden unless the visitor is searching by name.
  if (q.hasOpenings === 'true') where.push(`${OPEN_COUNT} > 0`);
  const from = 'FROM users u JOIN employer_profiles ep ON ep.user_id = u.id';
  const total = Number((await query(`SELECT COUNT(*) ${from} WHERE ${where.join(' AND ')}`, params)).rows[0].count);
  const { rows } = await query(
    `SELECT u.id, ep.organization_name, ep.organization_logo, ep.organization_address, ep.organization_description, ${OPEN_COUNT} AS open_postings
       ${from} WHERE ${where.join(' AND ')} ORDER BY open_postings DESC, LOWER(ep.organization_name) ASC, u.id ASC LIMIT ${pg.limit} OFFSET ${pg.offset}`,
    params
  );
  return { organizations: rows.map(summary), pagination: pageMeta(pg, total) };
}

async function getOrganization(rawId) {
  if (!/^\d{1,18}$/.test(String(rawId))) throw new HttpError(404, 'Organization not found.', 'NOT_FOUND');
  const { rows } = await query(
    `SELECT u.id, ep.organization_name, ep.organization_logo, ep.organization_address, ep.organization_description, ep.contact_person, ${OPEN_COUNT} AS open_postings
       FROM users u JOIN employer_profiles ep ON ep.user_id = u.id WHERE u.id = $1 AND (u.role = 'employer' OR EXISTS (SELECT 1 FROM employer_applications ea WHERE ea.user_id=u.id AND ea.status='approved')) AND u.account_status = 'active'`,
    [rawId]
  );
  const r = rows[0];
  if (!r) throw new HttpError(404, 'Organization not found.', 'NOT_FOUND');
  const open = await query(
    `SELECT ${CARD_COLUMNS} ${FROM} WHERE j.employer_id = $1 AND ${VISIBLE} AND ${IS_OPEN} ORDER BY j.deadline ASC, j.id ASC LIMIT 50`, [r.id]
  );
  return {
    organization: { ...summary(r), description: r.organization_description, contactPerson: r.contact_person },
    openings: open.rows.map(cardShape),
  };
}

module.exports = { listOrganizations, getOrganization };

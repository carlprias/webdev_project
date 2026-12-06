/* Phase 11: employer and administrator analytics, and CSV exports. Employer numbers are checked exactly against seeded data. */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { pool } = require('../config/db');
const { toCsv, cell } = require('../utils/csv');
const { startServer, seedUser, query } = require('./helpers');

const stamp = Date.now();
const email = (n) => `p11${n}${stamp}@test.example`;
let srv; const ids = {}; const job = {}; const jar = {};

async function addJob(employerId, key, o = {}) {
  return (await query(
    `INSERT INTO job_postings (employer_id,title,opportunity_type,description,responsibilities,qualifications,educational_requirements,required_skills,
       employment_type,work_location,opening_date,deadline,posting_status)
     VALUES ($1,$2,'internship','d','r','q','e',$3,'internship','CDO', CURRENT_DATE - 20, CURRENT_DATE + 30, $4) RETURNING id`,
    [employerId, `P11 ${stamp} ${key}`, o.skills || ['JavaScript'], o.status || 'open']
  )).rows[0].id;
}
let refN = 0;
/** Inserts an application directly, with its submission history entry (and optionally a decision by the employer `hoursLater` after it). */
async function addApp(studentId, jobId, { status = 'pending', daysAgo = 1, decidedBy = null, hoursLater = null } = {}) {
  const ref = `CIJ-P11-${stamp}-${refN += 1}`;
  const a = (await query(
    `INSERT INTO applications (student_id,job_posting_id,application_reference,resume_path,application_status,applied_at)
     VALUES ($1,$2,$3,'resumes/none.pdf',$4, NOW() - ($5 || ' days')::interval) RETURNING id, applied_at`, [studentId, jobId, ref, status, String(daysAgo)])).rows[0];
  await query(`INSERT INTO application_status_history (application_id,previous_status,new_status,changed_by,changed_at) VALUES ($1,NULL,'pending',$2,$3)`, [a.id, studentId, a.applied_at]);
  if (decidedBy) await query(`INSERT INTO application_status_history (application_id,previous_status,new_status,changed_by,changed_at) VALUES ($1,'pending',$2,$3,$4::timestamptz + ($5 || ' hours')::interval)`, [a.id, status, decidedBy, a.applied_at, String(hoursLater)]);
  return a.id;
}

before(async () => {
  srv = await startServer(4111);
  ids.emp = await seedUser(email('emp'), 'employer', { org: `P11 ${stamp} Org` });
  ids.emp2 = await seedUser(email('emp2'), 'employer', { org: `P11 ${stamp} Other` });
  ids.adm = await seedUser(email('adm'), 'admin');
  ids.stu = await seedUser(email('stu'), 'student');
  // Student names are chosen to test CSV formula protection and quoting.
  ids.s1 = await seedUser(email('s1'), 'student', { first: '=HYPERLINK("http://evil")', last: 'Santos, Jr.' });
  ids.s2 = await seedUser(email('s2'), 'student', { first: 'Bea', last: 'Cruz' });
  ids.s3 = await seedUser(email('s3'), 'student', { first: 'Carl', last: 'Reyes' });
  ids.s4 = await seedUser(email('s4'), 'student', { first: 'Dina', last: 'Lopez' });
  await query(`UPDATE student_profiles SET skills = $2 WHERE user_id = $1`, [ids.s1, ['JavaScript', 'SQL']]);
  await query(`UPDATE student_profiles SET skills = $2 WHERE user_id = $1`, [ids.s2, ['javascript', 'Design']]);
  await query(`UPDATE student_profiles SET skills = $2 WHERE user_id = $1`, [ids.s3, ['SQL']]);

  job.a = await addJob(ids.emp, 'Alpha');
  job.b = await addJob(ids.emp, 'Beta', { skills: ['SQL'] });
  job.draft = await addJob(ids.emp, 'Draft', { status: 'draft' });
  job.other = await addJob(ids.emp2, 'Other employer');
  // Alpha: 1 accepted (decided after 10h), 1 shortlisted (after 30h), 1 pending.  Beta: 1 rejected (after 20h).  Other employer: 1 pending.
  await addApp(ids.s1, job.a, { status: 'accepted', daysAgo: 2, decidedBy: ids.emp, hoursLater: 10 });
  await addApp(ids.s2, job.a, { status: 'shortlisted', daysAgo: 3, decidedBy: ids.emp, hoursLater: 30 });
  await addApp(ids.s3, job.a, { status: 'pending', daysAgo: 1 });
  await addApp(ids.s1, job.b, { status: 'rejected', daysAgo: 5, decidedBy: ids.emp, hoursLater: 20 });
  await addApp(ids.s4, job.other, { status: 'pending', daysAgo: 1 });
  // Two saves of Alpha, an old application outside a 7-day window.
  await query('INSERT INTO saved_jobs (student_id, job_posting_id) VALUES ($1,$3),($2,$3)', [ids.s2, ids.s3, job.a]);
  await addApp(ids.s4, job.b, { status: 'pending', daysAgo: 60 });

  jar.emp = await srv.loginAs(email('emp'));
  jar.emp2 = await srv.loginAs(email('emp2'));
  jar.adm = await srv.loginAs(email('adm'));
  jar.stu = await srv.loginAs(email('stu'));
});

after(async () => {
  srv.stop();
  await query('DELETE FROM job_postings WHERE employer_id IN ($1,$2)', [ids.emp, ids.emp2]);
  await query('DELETE FROM users WHERE email LIKE $1', [`p11%${stamp}@test.example`]);
  await pool.end();
});

const get = (path, who) => srv.api(path, { method: 'GET', cookies: jar[who] });

// ---------------------------------------------------------------- csv helper
test('CSV writer quotes, escapes and neutralises spreadsheet formulas', () => {
  assert.equal(cell('plain'), 'plain');
  assert.equal(cell('a,b'), '"a,b"');
  assert.equal(cell('say "hi"'), '"say ""hi"""');
  assert.equal(cell('line\nbreak'), '"line\nbreak"');
  for (const f of ['=1+1', '+SUM(A1)', '-2', '@cmd', '\t=x']) assert.ok(cell(f).replace(/^"/, '').startsWith("'"), `${JSON.stringify(f)} must be prefixed`);
  assert.equal(cell(null), ''); assert.equal(cell(undefined), '');
  assert.equal(cell(new Date('2026-01-02T03:04:05Z')), '2026-01-02T03:04:05.000Z');
  assert.equal(toCsv(['A', 'B'], [[1, 'x']]), '\uFEFFA,B\r\n1,x\r\n');
});

// ---------------------------------------------------------------- access control
test('analytics endpoints are restricted by role', async () => {
  for (const [path, allowed] of [['/employer/analytics', 'emp'], ['/employer/reports/applicants.csv', 'emp'], ['/admin/analytics', 'adm'], ['/admin/reports/users.csv', 'adm']]) {
    assert.equal((await srv.api(path, { method: 'GET' })).status, 401, `${path} anonymous`);
    for (const who of ['stu', 'emp', 'adm'].filter((w) => w !== allowed)) assert.equal((await get(path, who)).status, 403, `${path} as ${who}`);
    assert.equal((await get(path, allowed)).status, 200, `${path} as ${allowed}`);
  }
});

test('the period must be one of the supported values', async () => {
  for (const d of ['0', '5', '400', 'abc', '-30', '30.5']) {
    assert.equal((await get(`/employer/analytics?days=${d}`, 'emp')).status, 400, `employer days=${d}`);
    assert.equal((await get(`/admin/analytics?days=${d}`, 'adm')).status, 400, `admin days=${d}`);
  }
  for (const d of [7, 30, 90, 365]) assert.equal((await get(`/employer/analytics?days=${d}`, 'emp')).json.period.days, d);
  assert.equal((await get('/employer/analytics', 'emp')).json.period.days, 30, 'default is 30 days');
});

// ---------------------------------------------------------------- employer analytics
test('employer analytics: exact totals, rates and decision time for the last 30 days', async () => {
  const r = await get('/employer/analytics?days=30', 'emp');
  const t = r.json.totals;
  // The 60-day-old application is outside the window. Other employers' applications are never counted.
  assert.deepEqual({ total: t.total, pending: t.pending, shortlisted: t.shortlisted, accepted: t.accepted, rejected: t.rejected, decided: t.decided }, { total: 4, pending: 1, shortlisted: 1, accepted: 1, rejected: 1, decided: 3 });
  assert.equal(t.acceptanceRate, 25); assert.equal(t.shortlistRate, 50);
  assert.equal(r.json.averageDecisionHours, 20, '(10 + 30 + 20) / 3 hours');
  const wide = (await get('/employer/analytics?days=90', 'emp')).json.totals;
  assert.equal(wide.total, 5); assert.equal(wide.pending, 2, 'the older application counts in a longer window');
  assert.equal((await get('/employer/analytics?days=7', 'emp')).json.totals.total, 4, 'all four recent applications fall inside 7 days');
  const empty = (await get('/employer/analytics?days=30', 'emp2')).json;
  assert.equal(empty.totals.total, 1); assert.equal(empty.averageDecisionHours, null, 'no decisions yet gives null, not 0');
});

test('employer analytics: daily series is complete and sums to the total', async () => {
  const r = (await get('/employer/analytics?days=30', 'emp')).json;
  assert.equal(r.applicationsPerDay.length, 30);
  assert.equal(r.applicationsPerDay.reduce((a, d) => a + d.count, 0), r.totals.total);
  const dates = r.applicationsPerDay.map((d) => d.date);
  assert.deepEqual(dates, [...dates].sort()); assert.equal(new Set(dates).size, 30);
  assert.ok(dates.every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)));
  assert.equal((await get('/employer/analytics?days=7', 'emp')).json.applicationsPerDay.length, 7);
  assert.equal((await get('/employer/analytics?days=365', 'emp')).json.applicationsPerDay.length, 365);
});

test('employer analytics: per-posting performance excludes drafts and other employers, and counts saves', async () => {
  const r = (await get('/employer/analytics?days=30', 'emp')).json;
  const titles = r.postings.map((p) => p.title);
  assert.ok(!titles.includes(`P11 ${stamp} Draft`) && !titles.includes(`P11 ${stamp} Other employer`));
  const a = r.postings.find((p) => p.title === `P11 ${stamp} Alpha`);
  assert.deepEqual({ applicants: a.applicants, pending: a.pending, shortlisted: a.shortlisted, accepted: a.accepted, rejected: a.rejected, saves: a.saves, status: a.status }, { applicants: 3, pending: 1, shortlisted: 1, accepted: 1, rejected: 0, saves: 2, status: 'open' });
  assert.equal(a.acceptanceRate, 33.3);
  const b = r.postings.find((p) => p.title === `P11 ${stamp} Beta`);
  assert.equal(b.applicants, 2, 'per-posting figures are all-time'); assert.equal(b.rejected, 1);
  assert.equal(r.postings[0].title, `P11 ${stamp} Alpha`, 'busiest posting first');
  await query(`UPDATE job_postings SET removed_at = NOW() WHERE id = $1`, [job.b]);
  assert.equal((await get('/employer/analytics', 'emp')).json.postings.find((p) => p.title === `P11 ${stamp} Beta`).status, 'removed');
  await query(`UPDATE job_postings SET removed_at = NULL WHERE id = $1`, [job.b]);
});

test('employer analytics: applicant skills are counted case-insensitively and identify nobody', async () => {
  const r = (await get('/employer/analytics?days=30', 'emp')).json;
  const skill = (n) => r.topApplicantSkills.find((s) => s.skill === n)?.applicants;
  assert.equal(skill('javascript'), 2, 'JavaScript and javascript are the same skill');
  assert.equal(skill('sql'), 2); assert.equal(skill('design'), 1);
  const text = JSON.stringify(r);
  for (const leak of ['Santos', 'Cruz', 'Reyes', '@test.example', 'HYPERLINK']) assert.ok(!text.includes(leak), `analytics must not contain ${leak}`);
});

// ---------------------------------------------------------------- employer CSV
test('employer applicants CSV: own applicants only, recruitment fields only, formulas neutralised', async () => {
  const r = await get('/employer/reports/applicants.csv', 'emp');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /^text\/csv/);
  assert.match(r.headers.get('content-disposition'), /attachment; filename="applicants\.csv"/);
  assert.match(r.headers.get('cache-control'), /no-store/);
  const text = r.buf.toString('utf8');
  const lines = text.replace(/^\uFEFF/, '').trim().split('\r\n');
  assert.equal(lines[0], 'Reference,First name,Last name,Email,Contact number,Posting,Applied,Status,Last updated');
  assert.equal(lines.length - 1, 5, 'five applications to this employer, including the older one');
  assert.ok(!text.includes(`P11 ${stamp} Other employer`), 'never includes another employer\'s applicants');
  assert.ok(text.includes(`'=HYPERLINK`), 'a name starting with = is prefixed with an apostrophe');
  assert.ok(!/(^|,)"?=HYPERLINK/m.test(text), 'no cell may start with =');
  assert.ok(text.includes('"Santos, Jr."'), 'commas are quoted');
  for (const forbidden of [/age/i.test('Age') && 'Age', 'Sex', 'Gender', 'Address', 'City', 'Testville', '1 Test St']) assert.ok(!text.split('\r\n')[0].includes(forbidden) && !text.includes('Testville') && !text.includes('1 Test St'), `no ${forbidden}`);

  const only = (await get('/employer/reports/applicants.csv?status=accepted', 'emp')).buf.toString('utf8').trim().split('\r\n');
  assert.equal(only.length, 2); assert.match(only[1], /,accepted,/);
  const byJob = (await get(`/employer/reports/applicants.csv?jobId=${job.b}`, 'emp')).buf.toString('utf8').trim().split('\r\n');
  assert.equal(byJob.length, 3);
  const other = (await get(`/employer/reports/applicants.csv?jobId=${job.other}`, 'emp')).buf.toString('utf8').trim().split('\r\n');
  assert.equal(other.length, 1, 'filtering by someone else\'s posting yields only the header');
  const today = new Date().toISOString().slice(0, 10);
  const ranged = (await get(`/employer/reports/applicants.csv?from=${today}&to=${today}`, 'emp')).buf.toString('utf8').trim().split('\r\n');
  assert.equal(ranged.length, 1, 'nothing was applied today');
  for (const bad of ['status=weird', 'jobId=abc', 'from=yesterday', 'to=2026-13-45']) assert.equal((await get(`/employer/reports/applicants.csv?${bad}`, 'emp')).status, 400, bad);
  const log = (await query(`SELECT COUNT(*)::int n FROM activity_logs WHERE user_id = $1 AND action = 'REPORT_EXPORTED'`, [ids.emp])).rows[0].n;
  assert.ok(log >= 4, 'exports are written to the activity log');
});

// ---------------------------------------------------------------- admin analytics
test('admin analytics: structure, series length and consistency', async () => {
  const r = (await get('/admin/analytics?days=30', 'adm')).json;
  for (const k of ['period', 'totals', 'averageDecisionHours', 'newUsersPerDay', 'applicationsPerDay', 'postingsPerDay', 'postingsByCategory', 'postingsByEmploymentType', 'topEmployers', 'skillsInDemand', 'studentSkills']) assert.ok(k in r, k);
  for (const s of ['newUsersPerDay', 'applicationsPerDay', 'postingsPerDay']) assert.equal(r[s].length, 30);
  assert.equal(r.totals.newApplications, r.applicationsPerDay.reduce((a, d) => a + d.count, 0));
  assert.equal(r.totals.newUsers, r.newUsersPerDay.reduce((a, d) => a + d.count, 0));
  assert.equal(r.totals.newPostings, r.postingsPerDay.reduce((a, d) => a + d.count, 0));
  const apps = r.totals.applications;
  assert.equal(apps.total, apps.pending + apps.shortlisted + apps.accepted + apps.rejected);
  assert.ok(apps.total >= 4 && apps.accepted >= 1, 'includes at least the seeded applications');
  assert.equal(r.postingsByCategory.job + r.postingsByCategory.internship, r.totals.newPostings, 'drafts are excluded from both');
});

test('admin analytics: an employer\'s own line is exact, and demand/supply skills are reported', async () => {
  const r = (await get('/admin/analytics?days=30', 'adm')).json;
  const org = r.topEmployers.find((e) => e.id === String(ids.emp) || e.id === ids.emp);
  if (org) { // present when it ranks within the top ten on a busy shared database
    assert.equal(org.name, `P11 ${stamp} Org`); assert.equal(org.applicants, 4); assert.equal(org.postings, 2);
    assert.equal(org.responseRate, 75); assert.equal(org.accepted, 1);
  }
  const mine = (await query(
    `SELECT COUNT(a.id)::int n FROM applications a JOIN job_postings j ON j.id = a.job_posting_id WHERE j.employer_id = $1 AND a.applied_at >= CURRENT_DATE - 29`, [ids.emp])).rows[0].n;
  assert.equal(mine, 4);
  assert.ok(r.topEmployers.every((e, i, a) => i === 0 || a[i - 1].applicants >= e.applicants), 'sorted by applicants');
  assert.ok(r.skillsInDemand.length <= 10 && r.studentSkills.length <= 10);
  assert.ok(r.skillsInDemand.every((s) => s.skill === s.skill.toLowerCase()));
  assert.ok(r.studentSkills.find((s) => s.skill === 'javascript').students >= 2);
  assert.ok(!JSON.stringify(r).match(/@test\.example/), 'no email addresses in analytics');
});

// ---------------------------------------------------------------- admin CSV
test('admin CSV reports: all four types download with the right headers and no secrets', async () => {
  const expected = {
    users: 'ID,First name,Last name,Email,Role,Status,Email verified,Organization,Joined,Last sign-in',
    postings: 'ID,Title,Organization,Category,Employment type,Location,Status,Opening date,Deadline,Applicants,Created,Removed',
    applications: 'Reference,Applicant,Applicant email,Posting,Organization,Applied,Status,Last updated',
    activity: 'When,User,Role,Action,Details,IP address',
  };
  for (const [type, header] of Object.entries(expected)) {
    const r = await get(`/admin/reports/${type}.csv`, 'adm');
    assert.equal(r.status, 200, type);
    assert.match(r.headers.get('content-type'), /^text\/csv/);
    assert.match(r.headers.get('content-disposition'), new RegExp(`filename="${type}\\.csv"`));
    const text = r.buf.toString('utf8');
    assert.equal(text.replace(/^\uFEFF/, '').split('\r\n')[0], header, type);
    assert.ok(!/\$2[aby]\$/.test(text), `${type} must not contain a password hash`);
    assert.ok(!/otp|reset_token|jwt/i.test(header));
  }
  const users = (await get('/admin/reports/users.csv', 'adm')).buf.toString('utf8');
  assert.ok(users.includes(email('emp')) && users.includes(`P11 ${stamp} Org`));
  assert.ok(users.includes(`'=HYPERLINK`), 'formula-looking names are neutralised in every report');
  const posts = (await get('/admin/reports/postings.csv', 'adm')).buf.toString('utf8');
  assert.ok(posts.includes(`P11 ${stamp} Alpha`) && posts.includes(`P11 ${stamp} Draft`));
  const apps = (await get('/admin/reports/applications.csv', 'adm')).buf.toString('utf8');
  assert.ok(apps.includes(`CIJ-P11-${stamp}-1,`));
});

test('admin CSV reports: date ranges, unknown types and bad input', async () => {
  const today = new Date().toISOString().slice(0, 10);
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const inRange = (await get(`/admin/reports/users.csv?from=${today}&to=${today}`, 'adm')).buf.toString('utf8');
  assert.ok(inRange.includes(email('emp')), 'users created today are included in a today..today range');
  const future = (await get(`/admin/reports/users.csv?from=${tomorrow}`, 'adm')).buf.toString('utf8').trim().split('\r\n');
  assert.equal(future.length, 1, 'a future range returns only the header');
  assert.equal((await get('/admin/reports/passwords.csv', 'adm')).status, 404);
  assert.equal((await get('/admin/reports/users.csv?from=nonsense', 'adm')).status, 400);
  assert.equal((await get('/admin/reports/users.csv?to=2026-02-31', 'adm')).status, 400);
  assert.equal((await get('/admin/reports/users.csv?from=2026-01-01%27%3BDROP%20TABLE%20users', 'adm')).status, 400);
  const log = (await query(`SELECT description FROM activity_logs WHERE user_id = $1 AND action = 'REPORT_EXPORTED' ORDER BY id DESC LIMIT 1`, [ids.adm])).rows[0];
  assert.match(log.description, /users report/);
});

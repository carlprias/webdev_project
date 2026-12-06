/* Phase 4: public job discovery, filters, sorting, pagination, details, student dashboard, recommendations. */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { pool } = require('../config/db');
const { scoreJob, recommend } = require('../services/recommendationService');
const { startServer, seedUser, query } = require('./helpers');

const stamp = Date.now();
const M = `Zq${stamp}`;
const email = (n) => `p4${n}${stamp}@test.example`;
let srv; const ids = {}; const job = {}; const jar = {};

async function addJob(employerId, key, o = {}) {
  const d = {
    title: `${M} ${key}`, type: 'job', employment: 'full_time', arrangement: 'on_site', location: 'Cagayan de Oro',
    skills: [], status: 'open', openOffset: 0, deadlineOffset: 10, createdAgo: '1 hour', description: `${key} description`, ...o,
  };
  const { rows } = await query(
    `INSERT INTO job_postings (employer_id,title,opportunity_type,description,responsibilities,qualifications,educational_requirements,
       required_skills,required_documents,employment_type,work_location,work_arrangement,salary_or_allowance,opening_date,deadline,posting_status,created_at)
     VALUES ($1,$2,$3,$4,'Do things','Be nice','Any course',$5,ARRAY['Resume','Cover letter'],$6,$7,$8,'PHP 500/day',
       CURRENT_DATE + $9::int, CURRENT_DATE + $10::int, $11, NOW() - $12::interval) RETURNING id`,
    [employerId, d.title, d.type, d.description, d.skills, d.employment, d.location, d.arrangement, d.openOffset, d.deadlineOffset, d.status, d.createdAgo]
  );
  return rows[0].id;
}
const list = (qs = '', cookies = '') => srv.api(`/jobs?q=${encodeURIComponent(M)}${qs ? `&${qs}` : ''}`, { method: 'GET', cookies });
const titles = (r) => r.json.jobs.map((j) => j.title.replace(`${M} `, ''));

before(async () => {
  srv = await startServer(4102);
  ids.a = await seedUser(email('a'), 'employer', { org: `${M} Alpha Co` });
  ids.b = await seedUser(email('b'), 'employer', { org: `${M} Beta Lab` });
  ids.c = await seedUser(email('c'), 'employer', { org: `${M} Gamma` });
  ids.s1 = await seedUser(email('s1'), 'student');
  ids.s2 = await seedUser(email('s2'), 'student');
  ids.emp = ids.a;

  job.web = await addJob(ids.a, 'Web Developer Intern', { type: 'internship', employment: 'internship', arrangement: 'hybrid', skills: ['React', 'SQL'], deadlineOffset: 10, createdAgo: '1 hour' });
  job.data = await addJob(ids.a, 'Data Analyst', { arrangement: 'remote', skills: ['SQL', 'Excel'], deadlineOffset: 3, createdAgo: '2 hours' });
  job.lib = await addJob(ids.b, 'Library Assistant', { employment: 'part_time', location: 'Manila', skills: ['Customer Service'], deadlineOffset: 30, createdAgo: '10 days' });
  job.mkt = await addJob(ids.b, 'Marketing Intern', { type: 'internship', employment: 'internship', location: 'Davao', skills: ['Canva'], deadlineOffset: 20, createdAgo: '40 days' });
  job.temp = await addJob(ids.b, 'Temp Event Staff', { employment: 'temporary', deadlineOffset: 7, createdAgo: '3 hours' });
  job.closed = await addJob(ids.b, 'Closed Role', { status: 'closed' });
  job.expired = await addJob(ids.b, 'Expired Role', { openOffset: -30, deadlineOffset: -2 });
  job.draft = await addJob(ids.b, 'Draft Role', { status: 'draft' });
  job.scheduled = await addJob(ids.b, 'Scheduled Role', { openOffset: 5, deadlineOffset: 20 });
  job.hidden = await addJob(ids.c, 'Hidden Role');
  await query(`UPDATE users SET account_status = 'deactivated' WHERE id = $1`, [ids.c]);

  const year = new Date().getFullYear();
  await query(
    `UPDATE student_profiles SET skills = $2, educational_background = $3::jsonb WHERE user_id = $1`,
    [ids.s1, ['React', 'sql'], JSON.stringify([{ institution: 'CU', degree: 'BS', fieldOfStudy: 'Information Technology', startYear: year - 2, endYear: year + 1 }])]
  );
  jar.s1 = await srv.loginAs(email('s1'));
  jar.s2 = await srv.loginAs(email('s2'));
  jar.emp = await srv.loginAs(email('a'));
});

after(async () => {
  srv.stop();
  await query('DELETE FROM job_postings WHERE employer_id IN ($1,$2,$3)', [ids.a, ids.b, ids.c]);
  await query('DELETE FROM users WHERE email LIKE $1', [`p4%${stamp}@test.example`]);
  await pool.end();
});

test('visibility: anonymous sees only open, published, scheduled-in, active-employer postings', async () => {
  const r = await list();
  assert.equal(r.status, 200);
  assert.deepEqual(titles(r).sort(), ['Data Analyst', 'Library Assistant', 'Marketing Intern', 'Temp Event Staff', 'Web Developer Intern']);
  assert.ok(r.json.jobs.every((j) => j.status === 'open'));
  const closed = await list('status=closed');
  assert.deepEqual(titles(closed).sort(), ['Closed Role', 'Expired Role']);
  assert.ok(closed.json.jobs.every((j) => j.status === 'closed'));
  const all = await list('status=all');
  assert.equal(all.json.pagination.total, 7, 'draft, scheduled and inactive-employer postings never appear');
});

test('card payload has every field a listing card needs and nothing private', async () => {
  const j = (await list('type=internship&company=alpha')).json.jobs[0];
  for (const k of ['id', 'title', 'opportunityType', 'employmentType', 'workArrangement', 'workLocation', 'shortDescription', 'postedAt', 'deadline', 'status', 'organization']) assert.ok(j[k] !== undefined, `missing ${k}`);
  assert.equal(j.organization.name, `${M} Alpha Co`);
  assert.equal(j.organization.hasLogo, false);
  assert.match(j.deadline, /^\d{4}-\d{2}-\d{2}$/, 'deadline is a plain date string');
  assert.equal(JSON.stringify(j).includes('email'), false);
});

test('category, employment type, work arrangement, location and company filters', async () => {
  assert.deepEqual(titles(await list('type=internship')).sort(), ['Marketing Intern', 'Web Developer Intern']);
  assert.deepEqual(titles(await list('type=job')).sort(), ['Data Analyst', 'Library Assistant', 'Temp Event Staff']);
  assert.deepEqual(titles(await list('employmentType=full_time,part_time')).sort(), ['Data Analyst', 'Library Assistant']);
  assert.deepEqual(titles(await list('employmentType=temporary')), ['Temp Event Staff']);
  assert.deepEqual(titles(await list('arrangement=remote')), ['Data Analyst']);
  assert.deepEqual(titles(await list('arrangement=hybrid,remote')).sort(), ['Data Analyst', 'Web Developer Intern']);
  assert.deepEqual(titles(await list('location=manila')), ['Library Assistant']);
  assert.deepEqual(titles(await list('company=beta')).sort(), ['Library Assistant', 'Marketing Intern', 'Temp Event Staff']);
});

test('skills and keyword search across title, company, skills, description and location', async () => {
  assert.deepEqual(titles(await list('skills=sql')).sort(), ['Data Analyst', 'Web Developer Intern']);
  assert.deepEqual(titles(await list('skills=canva,excel')).sort(), ['Data Analyst', 'Marketing Intern']);
  const q = async (words) => titles(await srv.api(`/jobs?q=${encodeURIComponent(`${M} ${words}`)}`, { method: 'GET' })).sort();
  assert.deepEqual(await q('developer'), ['Web Developer Intern']);
  assert.deepEqual(await q('sql'), ['Data Analyst', 'Web Developer Intern']);
  assert.deepEqual(await q('beta'), ['Library Assistant', 'Marketing Intern', 'Temp Event Staff']);
  assert.deepEqual(await q('customer'), ['Library Assistant']);
  assert.deepEqual(await q('davao'), ['Marketing Intern']);
  assert.deepEqual(await q('sql excel'), ['Data Analyst'], 'all words must match');
  assert.deepEqual(await q('nonexistentword'), []);
});

test('date filters: recently posted and deadline approaching', async () => {
  assert.deepEqual(titles(await list('postedWithin=1')).sort(), ['Data Analyst', 'Temp Event Staff', 'Web Developer Intern']);
  assert.deepEqual(titles(await list('postedWithin=30')).sort(), ['Data Analyst', 'Library Assistant', 'Temp Event Staff', 'Web Developer Intern']);
  assert.deepEqual(titles(await list('deadlineWithin=7')).sort(), ['Data Analyst', 'Temp Event Staff']);
});

test('sorting: most recent, oldest, deadline approaching, alphabetical', async () => {
  assert.deepEqual(titles(await list('sort=recent')), ['Web Developer Intern', 'Data Analyst', 'Temp Event Staff', 'Library Assistant', 'Marketing Intern']);
  assert.deepEqual(titles(await list('sort=oldest')), ['Marketing Intern', 'Library Assistant', 'Temp Event Staff', 'Data Analyst', 'Web Developer Intern']);
  assert.deepEqual(titles(await list('sort=deadline')), ['Data Analyst', 'Temp Event Staff', 'Web Developer Intern', 'Marketing Intern', 'Library Assistant']);
  assert.deepEqual(titles(await list('sort=alphabetical')), ['Data Analyst', 'Library Assistant', 'Marketing Intern', 'Temp Event Staff', 'Web Developer Intern']);
});

test('pagination returns correct pages and totals', async () => {
  const p3 = await list('limit=2&page=3&sort=alphabetical');
  assert.equal(p3.json.jobs.length, 1);
  assert.deepEqual(p3.json.pagination, { page: 3, limit: 2, total: 5, totalPages: 3 });
  const p1 = await list('limit=2&page=1&sort=alphabetical');
  assert.deepEqual(titles(p1), ['Data Analyst', 'Library Assistant']);
  assert.equal((await list('limit=500')).json.pagination.limit, 50, 'limit is capped');
});

test('bad parameters are rejected; wildcards and SQL are treated as plain text', async () => {
  for (const bad of ['sort=bogus', 'type=bogus', 'employmentType=full_time,bogus', 'arrangement=moon', 'postedWithin=abc', 'deadlineWithin=0', 'status=weird']) {
    assert.equal((await list(bad)).status, 400, bad);
  }
  const wild = await srv.api(`/jobs?q=${encodeURIComponent(`${M} %`)}`, { method: 'GET' });
  assert.equal(wild.json.jobs.length, 0);
  const sqli = await srv.api(`/jobs?q=${encodeURIComponent("'; DROP TABLE job_postings; --")}`, { method: 'GET' });
  assert.equal(sqli.status, 200);
  assert.ok((await query('SELECT 1 FROM job_postings LIMIT 1')).rowCount >= 1, 'table still exists');
});

test('details: complete for visible postings, 404 for hidden or invalid ones', async () => {
  const d = (await srv.api(`/jobs/${job.web}`, { method: 'GET' })).json.job;
  assert.equal(d.title, `${M} Web Developer Intern`);
  assert.equal(d.organization.name, `${M} Alpha Co`);
  for (const k of ['description', 'responsibilities', 'qualifications', 'educationalRequirements', 'requiredSkills', 'requiredDocuments', 'salaryOrAllowance', 'workLocation', 'employmentType', 'workArrangement', 'deadline', 'postedAt', 'status']) assert.ok(d[k] !== undefined && d[k] !== null, `missing ${k}`);
  assert.deepEqual(d.requiredDocuments, ['Resume', 'Cover letter']);
  assert.equal(d.application, null);
  assert.equal((await srv.api(`/jobs/${job.closed}`, { method: 'GET' })).json.job.status, 'closed', 'closed postings can be viewed');
  for (const hidden of [job.draft, job.scheduled, job.hidden, 'abc', '99999999999', '1;DROP']) {
    assert.equal((await srv.api(`/jobs/${hidden}`, { method: 'GET' })).status, 404, `${hidden}`);
  }
});

test('details show a student their own application and nobody else\'s', async () => {
  await query(`INSERT INTO applications (student_id, job_posting_id, application_reference, resume_path, application_status) VALUES ($1,$2,$3,'resumes/x.pdf','shortlisted')`, [ids.s1, job.web, `T-${stamp}-W`]);
  const mine = (await srv.api(`/jobs/${job.web}`, { method: 'GET', cookies: jar.s1 })).json.job;
  assert.equal(mine.application.status, 'shortlisted');
  assert.equal(mine.application.reference, `T-${stamp}-W`);
  assert.equal((await srv.api(`/jobs/${job.web}`, { method: 'GET', cookies: jar.s2 })).json.job.application, null);
  assert.equal((await srv.api(`/jobs/${job.web}`, { method: 'GET' })).json.job.application, null);
  await query('DELETE FROM applications WHERE student_id = $1', [ids.s1]);
});

test('student dashboard: statistics, recent, deadlines and transparent recommendations', async () => {
  const add = (j, status, ref) => query(`INSERT INTO applications (student_id, job_posting_id, application_reference, resume_path, application_status) VALUES ($1,$2,$3,'resumes/x.pdf',$4)`, [ids.s1, j, `T-${stamp}-${ref}`, status]);
  await add(job.data, 'pending', 'D'); await add(job.lib, 'pending', 'L'); await add(job.mkt, 'shortlisted', 'M'); await add(job.temp, 'accepted', 'T'); await add(job.closed, 'rejected', 'C');

  const r = await srv.api('/students/dashboard', { method: 'GET', cookies: jar.s1 });
  assert.equal(r.status, 200);
  const { stats, recentlyPosted, recommended, upcomingDeadlines, profileHints } = r.json;
  assert.deepEqual({ t: stats.totalApplications, p: stats.pending, s: stats.shortlisted, a: stats.accepted, r: stats.rejected }, { t: 5, p: 2, s: 1, a: 1, r: 1 });
  assert.ok(stats.openInternships >= 2 && stats.openJobs >= 3);
  assert.ok(recentlyPosted.length > 0 && recentlyPosted.length <= 6);
  assert.ok(recentlyPosted.every((j) => j.status === 'open'));

  assert.equal(recommended[0].title, `${M} Web Developer Intern`, 'best skill + study + internship match first');
  assert.ok(recommended[0].matchReasons.some((x) => x.startsWith('Matches your skills: React, sql')));
  assert.ok(recommended[0].matchScore >= 7);
  assert.ok(!recommended.some((j) => [job.data, job.lib, job.mkt, job.temp].includes(j.id)), 'already-applied postings are not recommended');

  const mine = upcomingDeadlines.filter((j) => j.title.startsWith(M));
  assert.deepEqual(mine.map((j) => j.title.replace(`${M} `, '')), ['Data Analyst', 'Temp Event Staff', 'Web Developer Intern']);
  assert.equal(mine[0].applied, true);
  assert.equal(mine[2].applied, false);
  assert.deepEqual(profileHints, { skillCount: 2, hasEducation: true, hasResume: false });
});

test('a student with an empty profile gets no recommendations (never unrelated filler)', async () => {
  const r = (await srv.api('/students/dashboard', { method: 'GET', cookies: jar.s2 })).json;
  assert.deepEqual(r.recommended, []);
  assert.equal(r.stats.totalApplications, 0);
  assert.equal(r.profileHints.skillCount, 0);
});

test('dashboard is student-only', async () => {
  assert.equal((await srv.api('/students/dashboard', { method: 'GET', cookies: jar.emp })).status, 403);
  assert.equal((await srv.api('/students/dashboard', { method: 'GET' })).status, 401);
});

test('scoreJob rules (unit)', () => {
  const job0 = { id: 1, title: 'Backend Developer', opportunityType: 'job', requiredSkills: ['Node.js', 'SQL', 'Docker'], description: 'Build APIs with JavaScript', qualifications: '', responsibilities: '', educationalRequirements: 'BS Computer Science', deadline: '2030-01-01' };
  const none = scoreJob({ skills: [], educationalBackground: [] }, job0);
  assert.deepEqual(none, { score: 0, reasons: [] });

  const s = scoreJob({ skills: ['node.js', 'SQL', 'sql', 'Python'], educationalBackground: [] }, job0);
  assert.equal(s.score, 6, '2 distinct matched skills x 3, duplicates ignored');
  assert.deepEqual(s.reasons, ['Matches your skills: node.js, SQL']);

  const word = scoreJob({ skills: ['Java'], educationalBackground: [] }, job0);
  assert.equal(word.score, 0, '"Java" must not match "JavaScript"');
  assert.equal(scoreJob({ skills: ['JavaScript'], educationalBackground: [] }, job0).score, 1, 'whole-word mention counts +1');

  const many = scoreJob({ skills: ['a1', 'b1', 'c1', 'd1', 'e1', 'f1', 'g1'], educationalBackground: [] }, { ...job0, requiredSkills: ['a1', 'b1', 'c1', 'd1', 'e1', 'f1', 'g1'] });
  assert.equal(many.score, 15, 'skill matches are capped at 5');

  const edu = scoreJob({ skills: [], educationalBackground: [{ degree: 'Bachelor of Science', fieldOfStudy: 'Computer Science', endYear: 2020 }] }, job0);
  assert.equal(edu.score, 2);
  assert.deepEqual(edu.reasons, ['Related to your studies: computer']);
  assert.equal(scoreJob({ skills: [], educationalBackground: [{ degree: 'Bachelor of Science', fieldOfStudy: '', endYear: 2020 }] }, job0).score, 0, 'generic degree words are ignored');

  const intern = { ...job0, opportunityType: 'internship' };
  const now = new Date('2026-06-01');
  assert.equal(scoreJob({ skills: [], educationalBackground: [{ fieldOfStudy: 'Art', endYear: 2027 }] }, intern, now).score, 1);
  assert.equal(scoreJob({ skills: [], educationalBackground: [{ fieldOfStudy: 'Art', endYear: null }] }, intern, now).score, 1);
  assert.equal(scoreJob({ skills: [], educationalBackground: [{ fieldOfStudy: 'Art', endYear: 2020 }] }, intern, now).score, 0);
  assert.equal(scoreJob({ skills: [], educationalBackground: [{ fieldOfStudy: 'Art', endYear: 2027 }] }, job0, now).score, 0, 'category rule is internship-only');

  const ranked = recommend({ skills: ['sql'], educationalBackground: [] }, [
    { ...job0, id: 1, requiredSkills: ['SQL'], deadline: '2030-02-01' },
    { ...job0, id: 2, requiredSkills: ['SQL'], deadline: '2030-01-01' },
    { ...job0, id: 3, requiredSkills: ['Go'], deadline: '2029-01-01', description: 'none' },
  ]);
  assert.deepEqual(ranked.map((r) => r.job.id), [2, 1], 'ties break by nearest deadline; zero scores dropped');
});

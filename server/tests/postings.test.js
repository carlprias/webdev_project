/* Posting management for employers, ownership isolation, status rules, dashboard and auto-close. */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { pool } = require('../config/db');
const { startServer, seedUser, query } = require('./helpers');

const stamp = Date.now();
const email = (n) => `p5${n}${stamp}@test.example`;
let srv; const ids = {}; const jar = {};

const isoDay = (offset) => {
  const d = new Date(); d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const valid = (o = {}) => ({
  title: `P5 ${stamp} Web Intern`, opportunityType: 'internship', employmentType: 'internship', workArrangement: 'hybrid', workLocation: 'Main Campus',
  description: 'Build things.\nLearn lots.', responsibilities: 'Write code', qualifications: 'Knows JS', educationalRequirements: 'BS IT',
  requiredSkills: ['JavaScript', 'SQL'], requiredDocuments: ['Resume', 'Cover letter'], salaryFrom: 5000, salaryTo: 5000, availablePositions: 2,
  internshipDuration: '3 months', openingDate: isoDay(0), deadline: isoDay(14), ...o,
});
const post = (body, who = 'a') => srv.api('/jobs', { cookies: jar[who], body });
const patchStatus = (id, body, who = 'a') => srv.api(`/jobs/${id}/status`, { method: 'PATCH', cookies: jar[who], body });

before(async () => {
  srv = await startServer(4103);
  ids.a = await seedUser(email('a'), 'employer', { org: `P5 ${stamp} Alpha` });
  ids.b = await seedUser(email('b'), 'employer', { org: `P5 ${stamp} Beta` });
  ids.adm = await seedUser(email('adm'), 'admin');
  ids.s = await seedUser(email('s'), 'student', { first: 'Stu', last: 'Dent' });
  for (const [k, e] of [['a', 'a'], ['b', 'b'], ['adm', 'adm'], ['s', 's']]) jar[k] = await srv.loginAs(email(e));
});

after(async () => {
  srv.stop();
  await query('DELETE FROM job_postings WHERE employer_id IN ($1,$2)', [ids.a, ids.b]);
  await query('DELETE FROM users WHERE email LIKE $1', [`p5%${stamp}@test.example`]);
  await query(`DELETE FROM activity_logs WHERE description LIKE $1`, [`%P5 ${stamp}%`]);
  await pool.end();
});

test('only employers can create; students and anonymous are refused', async () => {
  assert.equal((await post(valid(), 's')).status, 403);
  assert.equal((await post(valid(), 'adm')).status, 403);
  assert.equal((await srv.api('/jobs', { body: valid() })).status, 401);
});

test('draft needs only a title and category; publishing requires every mandatory field and lists what is missing', async () => {
  const draft = await post({ title: `P5 ${stamp} Draft`, opportunityType: 'job' });
  assert.equal(draft.status, 201);
  assert.equal(draft.json.posting.postingStatus, 'draft');
  assert.equal(draft.json.posting.displayStatus, 'draft');
  assert.equal((await srv.api(`/jobs/${draft.json.posting.id}`, { method: 'GET' })).status, 404, 'drafts are never public');

  const bad = await post({ title: `P5 ${stamp} Bad`, opportunityType: 'job', publish: true });
  assert.equal(bad.status, 400);
  for (const f of ['description', 'responsibilities', 'qualifications', 'educationalRequirements', 'employmentType', 'workLocation', 'deadline', 'requiredSkills']) {
    assert.ok(bad.json.errors[f], `expected error for ${f}`);
  }
  assert.equal((await query(`SELECT 1 FROM job_postings WHERE title = $1`, [`P5 ${stamp} Bad`])).rowCount, 0, 'nothing saved on failure');
  assert.equal((await post({ opportunityType: 'job' })).status, 400, 'title required even for drafts');
  assert.equal((await post({ title: 'x', opportunityType: 'gig' })).status, 400);
});

test('field validation: category/employment match, dates, positions, lengths, enums', async () => {
  const err = async (o, field) => { const r = await post(valid({ publish: true, ...o })); assert.equal(r.status, 400, field); assert.ok(r.json.errors[field], `${field}: ${JSON.stringify(r.json.errors)}`); };
  await err({ employmentType: 'full_time' }, 'employmentType');
  await err({ opportunityType: 'job', employmentType: 'internship' }, 'employmentType');
  await err({ employmentType: 'bogus' }, 'employmentType');
  await err({ workArrangement: 'moon' }, 'workArrangement');
  await err({ deadline: isoDay(-1) }, 'deadline');
  await err({ openingDate: isoDay(5), deadline: isoDay(2) }, 'deadline');
  await err({ deadline: '2026-02-31' }, 'deadline');
  await err({ openingDate: 'tomorrow' }, 'openingDate');
  await err({ availablePositions: 0 }, 'availablePositions');
  await err({ availablePositions: 1.5 }, 'availablePositions');
  await err({ salaryFrom: 5000, salaryTo: null }, 'salaryTo');
  await err({ salaryFrom: 10000, salaryTo: 5000 }, 'salaryTo');
  await err({ salaryFrom: -1, salaryTo: 5000 }, 'salaryFrom');
  await err({ salaryOrAllowance: 'Negotiable' }, 'salaryOrAllowance');
  await err({ requiredSkills: 'SQL' }, 'requiredSkills');
  await err({ title: 'x'.repeat(201) }, 'title');
  await err({ description: 'x'.repeat(10001) }, 'description');
});

test('publish: stored cleaned, appears in public search immediately, audit logged', async () => {
  const r = await post(valid({ publish: true, description: '<b>Build</b> things.\n\n\n\nLearn <script>x</script>lots.', requiredSkills: ['SQL', 'sql', ' Git ', ''] }));
  assert.equal(r.status, 201);
  const p = r.json.posting;
  ids.open = p.id;
  assert.equal(p.postingStatus, 'open');
  assert.equal(p.displayStatus, 'open');
  assert.equal(p.description, 'Build things.\n\nLearn xlots.', 'tags stripped, line breaks kept, blank lines collapsed');
  assert.deepEqual(p.requiredSkills, ['SQL', 'Git']);
  const pub = await srv.api(`/jobs?q=${encodeURIComponent(`P5 ${stamp} Web`)}`, { method: 'GET' });
  assert.ok(pub.json.jobs.some((j) => j.id === p.id), 'visible to students');
  const log = await query(`SELECT 1 FROM activity_logs WHERE action = 'POSTING_CREATED' AND user_id = $1 AND description LIKE $2`, [ids.a, `%#${p.id}%`]);
  assert.equal(log.rowCount, 1);
});

test('draft lifecycle: edit, publish through PUT or status endpoint, cannot close a draft', async () => {
  const d = (await post({ title: `P5 ${stamp} Lifecycle`, opportunityType: 'job' })).json.posting;
  const edited = await srv.api(`/jobs/${d.id}`, { method: 'PUT', cookies: jar.a, body: { title: `P5 ${stamp} Lifecycle`, description: 'Half done' } });
  assert.equal(edited.status, 200);
  assert.equal(edited.json.posting.postingStatus, 'draft', 'saving does not publish');

  assert.equal((await patchStatus(d.id, { status: 'open' })).status, 400, 'incomplete draft cannot be published');
  assert.equal((await patchStatus(d.id, { status: 'closed' })).status, 409);
  assert.equal((await patchStatus(d.id, { status: 'draft' })).status, 400);

  const full = valid({ title: `P5 ${stamp} Lifecycle`, opportunityType: 'job', employmentType: 'part_time' });
  await srv.api(`/jobs/${d.id}`, { method: 'PUT', cookies: jar.a, body: full });
  const pub = await patchStatus(d.id, { status: 'open' });
  assert.equal(pub.status, 200);
  assert.equal(pub.json.posting.postingStatus, 'open');
  ids.life = d.id;

  const d2 = (await post({ title: `P5 ${stamp} Direct`, opportunityType: 'internship' })).json.posting;
  const viaPut = await srv.api(`/jobs/${d2.id}`, { method: 'PUT', cookies: jar.a, body: { ...valid({ title: `P5 ${stamp} Direct` }), publish: true } });
  assert.equal(viaPut.json.posting.postingStatus, 'open');
});

test('close and reopen: reopening needs a future deadline, otherwise a new one is required', async () => {
  const closed = await patchStatus(ids.open, { status: 'closed' });
  assert.equal(closed.json.posting.postingStatus, 'closed');
  assert.equal(closed.json.posting.displayStatus, 'closed');
  const hidden = await srv.api(`/jobs?q=${encodeURIComponent(`P5 ${stamp} Web`)}`, { method: 'GET' });
  assert.equal(hidden.json.jobs.length, 0, 'closed postings leave the default browse list');
  assert.equal((await srv.api(`/jobs?q=${encodeURIComponent(`P5 ${stamp} Web`)}&status=closed`, { method: 'GET' })).json.jobs[0].status, 'closed');

  const again = await patchStatus(ids.open, { status: 'open' });
  assert.equal(again.json.posting.postingStatus, 'open', 'deadline still in the future, so reopen works');

  await patchStatus(ids.open, { status: 'closed' });
  await query('UPDATE job_postings SET opening_date = CURRENT_DATE - 20, deadline = CURRENT_DATE - 2 WHERE id = $1', [ids.open]);
  const stale = await patchStatus(ids.open, { status: 'open' });
  assert.equal(stale.status, 409); assert.equal(stale.json.code, 'DEADLINE_PASSED');
  assert.equal((await patchStatus(ids.open, { status: 'open', deadline: isoDay(-1) })).status, 400, 'new deadline must not be in the past');
  const fixed = await patchStatus(ids.open, { status: 'open', deadline: isoDay(7) });
  assert.equal(fixed.status, 200);
  assert.equal(fixed.json.posting.deadline, isoDay(7));
  assert.equal((await patchStatus(ids.open, { status: 'maybe' })).status, 400);
});

test('editing a published posting keeps it complete and valid', async () => {
  const ok = await srv.api(`/jobs/${ids.open}`, { method: 'PUT', cookies: jar.a, body: valid({ salaryFrom: 6000, salaryTo: 10000, deadline: isoDay(9) }) });
  assert.equal(ok.status, 200);
  assert.equal(ok.json.posting.salaryOrAllowance, 'PHP 6,000 - PHP 10,000');
  const strip = await srv.api(`/jobs/${ids.open}`, { method: 'PUT', cookies: jar.a, body: valid({ qualifications: '' }) });
  assert.equal(strip.status, 400, 'a published posting cannot lose required fields');
  const past = await srv.api(`/jobs/${ids.open}`, { method: 'PUT', cookies: jar.a, body: valid({ deadline: isoDay(-1) }) });
  assert.equal(past.status, 400);
  const pub = (await srv.api(`/jobs/${ids.open}`, { method: 'GET' })).json.job;
  assert.equal(pub.salaryOrAllowance, 'PHP 6,000 - PHP 10,000', 'students see the edit');
});

test('ownership: another employer sees nothing; a student cannot manage; an admin can oversee', async () => {
  for (const [method, path, body] of [
    ['GET', `/employer/jobs/${ids.open}`], ['PUT', `/jobs/${ids.open}`, valid()], ['PATCH', `/jobs/${ids.open}/status`, { status: 'closed' }], ['DELETE', `/jobs/${ids.open}`],
  ]) {
    const r = await srv.api(path, { method, cookies: jar.b, body });
    assert.equal(r.status, 404, `${method} ${path} by another employer`);
  }
  assert.equal((await query('SELECT posting_status FROM job_postings WHERE id=$1', [ids.open])).rows[0].posting_status, 'open', 'untouched');
  for (const [method, path] of [['PUT', `/jobs/${ids.open}`], ['PATCH', `/jobs/${ids.open}/status`], ['DELETE', `/jobs/${ids.open}`], ['GET', '/employer/jobs'], ['GET', '/employer/dashboard']]) {
    assert.equal((await srv.api(path, { method, cookies: jar.s, body: method === 'GET' ? undefined : {} })).status, 403, `student ${method} ${path}`);
  }
  const mine = await srv.api('/employer/jobs?limit=50', { method: 'GET', cookies: jar.b });
  assert.equal(mine.json.postings.length, 0, 'employer B lists only their own');

  const adminEdit = await srv.api(`/jobs/${ids.open}`, { method: 'PUT', cookies: jar.adm, body: valid({ salaryFrom: 7000, salaryTo: 9000 }) });
  assert.equal(adminEdit.status, 200);
  assert.equal(adminEdit.json.posting.salaryOrAllowance, 'PHP 7,000 - PHP 9,000');
  const adminClose = await srv.api(`/jobs/${ids.open}/status`, { method: 'PATCH', cookies: jar.adm, body: { status: 'closed' } });
  assert.equal(adminClose.json.posting.postingStatus, 'closed');
  await patchStatus(ids.open, { status: 'open' });
  const logged = await query(`SELECT 1 FROM activity_logs WHERE user_id = $1 AND action = 'POSTING_UPDATED'`, [ids.adm]);
  assert.equal(logged.rowCount, 1, 'admin actions are attributed to the admin');
});

test('employer listing: filters, search, pagination and applicant counts', async () => {
  const c = (await post(valid({ title: `P5 ${stamp} Closed One`, publish: true }))).json.posting;
  await patchStatus(c.id, { status: 'closed' });
  const sched = (await post(valid({ title: `P5 ${stamp} Scheduled`, publish: true, openingDate: isoDay(5), deadline: isoDay(20) }))).json.posting;
  assert.equal(sched.displayStatus, 'scheduled');
  await query(`INSERT INTO applications (student_id, job_posting_id, application_reference, resume_path, application_status) VALUES ($1,$2,$3,'resumes/x.pdf','pending')`, [ids.s, ids.open, `P5-${stamp}-1`]);

  const all = await srv.api('/employer/jobs?limit=50', { method: 'GET', cookies: jar.a });
  assert.ok(all.json.postings.length >= 6);
  const open = all.json.postings.find((p) => p.id === ids.open);
  assert.equal(open.applicantCount, 1); assert.equal(open.pendingCount, 1);

  const st = async (s) => (await srv.api(`/employer/jobs?status=${s}&limit=50`, { method: 'GET', cookies: jar.a })).json.postings.map((p) => p.title);
  assert.ok((await st('draft')).includes(`P5 ${stamp} Draft`));
  assert.ok((await st('closed')).includes(`P5 ${stamp} Closed One`));
  assert.ok((await st('scheduled')).includes(`P5 ${stamp} Scheduled`));
  assert.ok(!(await st('open')).includes(`P5 ${stamp} Closed One`));
  const search = await srv.api(`/employer/jobs?search=${encodeURIComponent('Closed One')}`, { method: 'GET', cookies: jar.a });
  assert.equal(search.json.postings.length, 1);
  const typed = await srv.api('/employer/jobs?type=job&limit=50', { method: 'GET', cookies: jar.a });
  assert.ok(typed.json.postings.every((p) => p.opportunityType === 'job'));
  const page = await srv.api('/employer/jobs?limit=2&page=2', { method: 'GET', cookies: jar.a });
  assert.equal(page.json.pagination.page, 2); assert.equal(page.json.postings.length, 2);
  assert.equal((await srv.api('/employer/jobs?status=bogus', { method: 'GET', cookies: jar.a })).status, 400);
  const one = await srv.api(`/employer/jobs/${ids.open}`, { method: 'GET', cookies: jar.a });
  assert.equal(one.json.posting.requiredDocuments.length, 2);
  ids.sched = sched.id;
});

test('delete: allowed without applications, refused with them; category locked once applications exist', async () => {
  const withApp = await srv.api(`/jobs/${ids.open}`, { method: 'DELETE', cookies: jar.a });
  assert.equal(withApp.status, 409); assert.equal(withApp.json.code, 'HAS_APPLICATIONS');
  assert.equal((await query('SELECT 1 FROM job_postings WHERE id=$1', [ids.open])).rowCount, 1);
  const locked = await srv.api(`/jobs/${ids.open}`, { method: 'PUT', cookies: jar.a, body: valid({ opportunityType: 'job', employmentType: 'full_time' }) });
  assert.equal(locked.status, 409);
  assert.equal((await query('SELECT opportunity_type FROM job_postings WHERE id=$1', [ids.open])).rows[0].opportunity_type, 'internship');

  const del = await srv.api(`/jobs/${ids.sched}`, { method: 'DELETE', cookies: jar.a });
  assert.equal(del.status, 200);
  assert.equal((await query('SELECT 1 FROM job_postings WHERE id=$1', [ids.sched])).rowCount, 0);
  assert.equal((await srv.api(`/jobs/${ids.sched}`, { method: 'DELETE', cookies: jar.a })).status, 404);
  assert.equal((await srv.api('/jobs/abc', { method: 'DELETE', cookies: jar.a })).status, 404);
  const log = await query(`SELECT 1 FROM activity_logs WHERE action='POSTING_DELETED' AND description LIKE $1`, [`%#${ids.sched}%`]);
  assert.equal(log.rowCount, 1);
});

test('employer dashboard: posting and application statistics are exact and scoped to the employer', async () => {
  // One application per student per posting, so spread the statuses over different postings.
  const extra = async (t) => (await post(valid({ title: `P5 ${stamp} ${t}`, publish: true }))).json.posting.id;
  const ins = (jobId, st, ref) => query(`INSERT INTO applications (student_id, job_posting_id, application_reference, resume_path, application_status) VALUES ($1,$2,$3,'resumes/x.pdf',$4)`, [ids.s, jobId, `P5-${stamp}-${ref}`, st]);
  await ins(ids.life, 'shortlisted', 'S'); await ins(await extra('Dash A'), 'accepted', 'A'); await ins(await extra('Dash R'), 'rejected', 'R');
  const r = await srv.api('/employer/dashboard', { method: 'GET', cookies: jar.a });
  assert.equal(r.status, 200);
  const { stats, recentApplications } = r.json;
  const counts = (await query(`SELECT opportunity_type, COUNT(*)::int n FROM job_postings WHERE employer_id=$1 GROUP BY 1`, [ids.a])).rows;
  assert.equal(stats.totalJobPostings, counts.find((c) => c.opportunity_type === 'job')?.n || 0);
  assert.equal(stats.totalInternshipPostings, counts.find((c) => c.opportunity_type === 'internship')?.n || 0);
  assert.equal(stats.totalApplications, 4);
  assert.deepEqual({ p: stats.pending, s: stats.shortlisted, a: stats.accepted, r: stats.rejected }, { p: 1, s: 1, a: 1, r: 1 });
  assert.ok(stats.activePostings >= 3 && stats.closedPostings >= 1 && stats.draftPostings >= 1);
  assert.equal(stats.activePostings + stats.closedPostings + stats.draftPostings, stats.totalJobPostings + stats.totalInternshipPostings);
  assert.equal(recentApplications.length, 4);
  assert.equal(recentApplications[0].studentName, 'Stu Dent');
  assert.ok(recentApplications[0].reference.startsWith('P5-'));

  const other = (await srv.api('/employer/dashboard', { method: 'GET', cookies: jar.b })).json;
  assert.deepEqual([other.stats.totalApplications, other.stats.totalJobPostings, other.stats.totalInternshipPostings, other.recentApplications.length], [0, 0, 0, 0]);
});

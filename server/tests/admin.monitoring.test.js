/* Phase 9: admin dashboard, postings oversight and soft removal, application monitoring, status changes, activity log. */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { pool } = require('../config/db');
const { startServer, seedUser, query } = require('./helpers');

const stamp = Date.now();
const M = `P9 ${stamp}`;
const email = (n) => `p9${n}${stamp}@test.example`;
let srv; const ids = {}; const job = {}; const app = {}; const jar = {};

const isoDay = (o) => { const d = new Date(); d.setDate(d.getDate() + o); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
async function addJob(employerId, key, o = {}) {
  const d = { type: 'job', status: 'open', openOffset: -5, deadlineOffset: 20, ...o };
  return (await query(
    `INSERT INTO job_postings (employer_id,title,opportunity_type,description,responsibilities,qualifications,educational_requirements,required_skills,employment_type,work_location,opening_date,deadline,posting_status)
     VALUES ($1,$2,$3,'Full description','duties','quals','any course',ARRAY['Filing'],$4,'CDO', CURRENT_DATE + $5::int, CURRENT_DATE + $6::int, $7) RETURNING id`,
    [employerId, `${M} ${key}`, d.type, d.type === 'internship' ? 'internship' : 'full_time', d.openOffset, d.deadlineOffset, d.status])).rows[0].id;
}
async function addApp(studentId, jobId, ref, status = 'pending') {
  const id = (await query(`INSERT INTO applications (student_id, job_posting_id, application_reference, resume_path, application_status) VALUES ($1,$2,$3,'applications/none.pdf',$4) RETURNING id`, [studentId, jobId, `P9-${stamp}-${ref}`, status])).rows[0].id;
  await query(`INSERT INTO application_status_history (application_id, previous_status, new_status, changed_by, remarks) VALUES ($1,NULL,'pending',$2,'Application submitted')`, [id, studentId]);
  return id;
}
const get = (p, who) => srv.api(p, { method: 'GET', cookies: who ? jar[who] : '' });
const send = (method, p, who, body) => srv.api(p, { method, cookies: who ? jar[who] : '', body });
const titles = (r) => r.json.postings.map((x) => x.title.replace(`${M} `, ''));
const mailTo = (to) => [...srv.getLog().matchAll(new RegExp(`To: ${to.replace(/\./g, '\\.')}\\n\\s+([^\\n]+)`, 'g'))].map((m) => m[1]);

before(async () => {
  srv = await startServer(4108);
  ids.adm = await seedUser(email('adm'), 'admin', { first: 'Ada', last: 'Min' });
  ids.e1 = await seedUser(email('e1'), 'employer', { first: 'Eli', org: `${M} Alpha` });
  ids.e2 = await seedUser(email('e2'), 'employer', { first: 'Eve', org: `${M} Beta` });
  ids.s1 = await seedUser(email('s1'), 'student', { first: 'Sam', last: 'One' });
  ids.s2 = await seedUser(email('s2'), 'student', { first: 'Tess', last: 'Two' });
  job.p1 = await addJob(ids.e1, 'Soon Intern', { type: 'internship', deadlineOffset: 3 });
  job.p2 = await addJob(ids.e1, 'Later Job', { deadlineOffset: 20 });
  job.p3 = await addJob(ids.e2, 'Closed Job', { status: 'closed' });
  job.p4 = await addJob(ids.e2, 'Draft Job', { status: 'draft' });
  job.p5 = await addJob(ids.e2, 'Scheduled Job', { openOffset: 5, deadlineOffset: 30 });
  job.p6 = await addJob(ids.e2, 'Inappropriate Intern', { type: 'internship', deadlineOffset: 40 });
  app.a1 = await addApp(ids.s1, job.p1, 'A1');
  app.a2 = await addApp(ids.s2, job.p1, 'A2', 'shortlisted');
  app.a3 = await addApp(ids.s1, job.p2, 'A3');
  app.a4 = await addApp(ids.s2, job.p6, 'A4');
  for (const k of ['adm', 'e1', 'e2', 's1', 's2']) jar[k] = await srv.loginAs(email(k));
});

after(async () => {
  srv.stop();
  await query('DELETE FROM job_postings WHERE employer_id IN ($1,$2)', [ids.e1, ids.e2]);
  await query('DELETE FROM users WHERE email LIKE $1', [`p9%${stamp}@test.example`]);
  await pool.end();
});

test('every admin endpoint is closed to students, employers and anonymous visitors', async () => {
  const calls = [['GET', '/admin/dashboard'], ['GET', '/admin/jobs'], ['GET', `/admin/jobs/${job.p1}`], ['POST', `/admin/jobs/${job.p1}/remove`], ['POST', `/admin/jobs/${job.p1}/restore`],
    ['GET', '/admin/applications'], ['GET', '/admin/status-changes'], ['GET', '/admin/activity-logs'], ['GET', '/admin/settings'], ['PUT', '/admin/settings'],
    ['POST', '/admin/maintenance/close-expired'], ['POST', '/admin/maintenance/send-reminders']];
  for (const [m, p] of calls) {
    const body = m === 'GET' ? undefined : {};
    assert.equal((await send(m, p, 's1', body)).status, 403, `student ${m} ${p}`);
    assert.equal((await send(m, p, 'e1', body)).status, 403, `employer ${m} ${p}`);
    assert.equal((await send(m, p, null, body)).status, 401, `anonymous ${m} ${p}`);
  }
  assert.equal((await srv.api('/settings/public', { method: 'GET' })).status, 200, 'the public settings endpoint stays public');
});

test('dashboard: every required statistic, internally consistent, plus recent activity', async () => {
  const r = await get('/admin/dashboard', 'adm');
  assert.equal(r.status, 200);
  const { users, postings, applications, lastSevenDays, topPostings, recentActivity } = r.json;
  assert.equal(users.students + users.employers + users.admins, users.total, 'role counts add up to total users');
  assert.ok(users.students >= 2 && users.employers >= 2 && users.admins >= 1);
  assert.equal(postings.jobs + postings.internships, postings.total);
  assert.equal(postings.open + postings.closed + postings.drafts + postings.scheduled, postings.total, 'every posting is in exactly one state');
  assert.ok(postings.open >= 2 && postings.closed >= 1 && postings.drafts >= 1 && postings.scheduled >= 1);
  assert.equal(applications.pending + applications.shortlisted + applications.accepted + applications.rejected, applications.total);
  assert.ok(applications.total >= 4 && applications.shortlisted >= 1);
  for (const k of ['newUsers', 'newApplications', 'newPostings']) assert.ok(lastSevenDays[k] >= 0, k);
  assert.ok(lastSevenDays.newUsers >= 5 && lastSevenDays.newApplications >= 4);
  assert.ok(postings.closingSoon >= 1, 'the posting due in 3 days counts as closing soon');
  assert.ok(topPostings.length <= 5);
  assert.deepEqual(topPostings.map((t) => t.applicants), [...topPostings.map((t) => t.applicants)].sort((a, b) => b - a), 'top postings are ordered');
  assert.ok(recentActivity.length > 0 && recentActivity.length <= 10);
  assert.ok(recentActivity.some((a) => a.action === 'LOGIN_SUCCESS' && a.user), 'recent activity includes who did what');
  const text = JSON.stringify(r.json);
  assert.equal(text.includes('password'), false);
});

test('postings oversight: every posting including drafts, with filters, sorting and pagination', async () => {
  const q = (qs) => get(`/admin/jobs?q=${encodeURIComponent(M)}&limit=50${qs ? `&${qs}` : ''}`, 'adm');
  const all = await q('');
  assert.equal(all.status, 200);
  assert.deepEqual(titles(all).sort(), ['Closed Job', 'Draft Job', 'Inappropriate Intern', 'Later Job', 'Scheduled Job', 'Soon Intern']);
  const soon = all.json.postings.find((x) => x.title.endsWith('Soon Intern'));
  for (const k of ['id', 'title', 'opportunityType', 'displayStatus', 'deadline', 'daysLeft', 'organization', 'applicantCount', 'pendingCount', 'createdAt']) assert.ok(soon[k] !== undefined, k);
  assert.equal(soon.applicantCount, 2); assert.equal(soon.pendingCount, 1); assert.equal(soon.daysLeft, 3);
  assert.equal(soon.organization.name, `${M} Alpha`);

  assert.deepEqual(titles(await q('type=internship')).sort(), ['Inappropriate Intern', 'Soon Intern']);
  assert.deepEqual(titles(await q('status=draft')), ['Draft Job']);
  assert.deepEqual(titles(await q('status=scheduled')), ['Scheduled Job']);
  assert.deepEqual(titles(await q('status=closed')), ['Closed Job']);
  assert.deepEqual(titles(await q('status=open')).sort(), ['Inappropriate Intern', 'Later Job', 'Soon Intern']);
  assert.deepEqual(titles(await q(`company=${encodeURIComponent(`${M} Alpha`)}`)).sort(), ['Later Job', 'Soon Intern']);
  assert.deepEqual(titles(await q(`employerId=${ids.e2}`)).length, 4);
  assert.deepEqual(titles(await q('deadlineWithin=7')), ['Soon Intern'], 'deadline monitoring');
  assert.deepEqual(titles(await q('deadlineWithin=25')).sort(), ['Later Job', 'Soon Intern']);
  assert.deepEqual(titles(await get(`/admin/jobs?q=${encodeURIComponent(`${M} Later`)}`, 'adm')), ['Later Job']);
  assert.deepEqual(titles(await q('status=open&sort=deadline')), ['Soon Intern', 'Later Job', 'Inappropriate Intern']);
  assert.equal(titles(await q('status=open&sort=applicants'))[0], 'Soon Intern');
  assert.deepEqual(titles(await q('sort=title')).slice(0, 2), ['Closed Job', 'Draft Job']);
  const page = await get(`/admin/jobs?q=${encodeURIComponent(M)}&limit=4&page=2`, 'adm');
  assert.equal(page.json.postings.length, 2); assert.deepEqual(page.json.pagination, { page: 2, limit: 4, total: 6, totalPages: 2 });
  for (const bad of ['type=x', 'status=x', 'sort=x', 'deadlineWithin=0', 'employerId=abc']) assert.equal((await q(bad)).status, 400, bad);
  assert.equal((await q("company=%25")).json.postings.length, 0, 'wildcards are literal');
});

test('posting details for administrators include everything, even drafts', async () => {
  const d = (await get(`/admin/jobs/${job.p4}`, 'adm')).json.posting;
  assert.equal(d.displayStatus, 'draft');
  for (const k of ['description', 'responsibilities', 'qualifications', 'educationalRequirements', 'requiredSkills', 'workLocation', 'organization', 'removal']) assert.ok(d[k] !== undefined, k);
  assert.equal(d.organization.contactEmail, email('e2'));
  assert.equal(d.removal, null);
  assert.equal((await get('/admin/jobs/abc', 'adm')).status, 404);
  assert.equal((await get('/admin/jobs/99999999', 'adm')).status, 404);
});

test('admins can edit and close any posting through the shared endpoints', async () => {
  const edit = await send('PUT', `/jobs/${job.p2}`, 'adm', {
    title: `${M} Later Job`, opportunityType: 'job', employmentType: 'full_time', workLocation: 'CDO', description: 'Edited by admin', responsibilities: 'duties', qualifications: 'quals',
    educationalRequirements: 'any course', requiredSkills: ['Filing'], openingDate: isoDay(-5), deadline: isoDay(20),
  });
  assert.equal(edit.status, 200); assert.equal(edit.json.posting.description, 'Edited by admin');
  assert.equal((await send('PATCH', `/jobs/${job.p2}/status`, 'adm', { status: 'closed' })).json.posting.postingStatus, 'closed');
  assert.equal((await send('PATCH', `/jobs/${job.p2}/status`, 'adm', { status: 'open' })).json.posting.postingStatus, 'open', 'and reopen when eligible');
});

test('removing an inappropriate posting: validated, hidden from students, locked for the employer, applications kept', async () => {
  assert.equal((await send('POST', `/admin/jobs/${job.p6}/remove`, 'adm', { reason: 'no' })).status, 400);
  assert.equal((await send('POST', `/admin/jobs/${job.p6}/remove`, 'adm', {})).status, 400);
  assert.equal((await send('POST', `/admin/jobs/${job.p6}/remove`, 'adm', { reason: 'x'.repeat(501) })).status, 400);
  assert.equal((await send('POST', '/admin/jobs/99999999/remove', 'adm', { reason: 'valid reason' })).status, 404);
  assert.equal((await get(`/jobs/${job.p6}`)).status, 200, 'visible before removal');

  const r = await send('POST', `/admin/jobs/${job.p6}/remove`, 'adm', { reason: 'Misleading pay information' });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.posting.displayStatus, 'removed');
  assert.equal(r.json.posting.postingStatus, 'closed');
  assert.equal(r.json.posting.removal.reason, 'Misleading pay information');
  assert.equal(r.json.posting.removal.removedBy, 'Ada Min');

  assert.equal((await get(`/jobs/${job.p6}`)).status, 404, 'gone from public pages');
  assert.equal((await get(`/jobs/${job.p6}`, 's1')).status, 404);
  const browse = await srv.api(`/jobs?q=${encodeURIComponent(M)}&status=all&limit=50`, { method: 'GET' });
  assert.ok(!browse.json.jobs.some((j) => j.title.endsWith('Inappropriate Intern')), 'absent from browsing, even with status=all');
  const apply = new FormData(); apply.append('jobPostingId', String(job.p6)); apply.append('resumeSource', 'upload'); apply.append('resume', new Blob([Buffer.from('%PDF-1.4\n%%EOF')]), 'cv.pdf');
  assert.equal((await srv.api('/applications', { cookies: jar.s1, form: apply })).status, 404, 'no new applications');

  const own = (await get('/employer/jobs?limit=50', 'e2')).json.postings.find((p) => p.title.endsWith('Inappropriate Intern'));
  assert.equal(own.displayStatus, 'removed'); assert.equal(own.removalReason, 'Misleading pay information');
  assert.equal((await get(`/employer/jobs/${job.p6}`, 'e2')).json.posting.removedAt !== null, true);
  assert.equal((await get('/employer/jobs?status=removed', 'e2')).json.postings.length, 1);

  const full = { title: `${M} x`, opportunityType: 'internship', employmentType: 'internship', workLocation: 'CDO', description: 'd', responsibilities: 'r', qualifications: 'q', educationalRequirements: 'e', requiredSkills: ['a'], openingDate: isoDay(-1), deadline: isoDay(9) };
  for (const [m, p, b] of [['PUT', `/jobs/${job.p6}`, full], ['PATCH', `/jobs/${job.p6}/status`, { status: 'open' }], ['DELETE', `/jobs/${job.p6}`]]) {
    const x = await send(m, p, 'e2', b);
    assert.equal(x.status, 409, `employer ${m}`); assert.equal(x.json.code, 'POSTING_REMOVED');
  }
  assert.equal((await send('PATCH', `/jobs/${job.p6}/status`, 'adm', { status: 'open' })).status, 409, 'even an admin must restore first');
  assert.equal((await send('DELETE', `/jobs/${job.p6}`, 'adm')).json.code, 'HAS_APPLICATIONS', 'hard delete still protects applications');

  assert.equal((await get(`/students/applications/${app.a4}`, 's2')).status, 200, 'the student still has their application record');
  assert.equal((await get(`/applications/${app.a4}`, 'e2')).status, 200, 'the employer can still see applicants');
  assert.equal((await send('PATCH', `/applications/${app.a4}/status`, 'e2', { status: 'rejected' })).status, 200, 'and still decide them');

  assert.equal((await send('POST', `/admin/jobs/${job.p6}/remove`, 'adm', { reason: 'Again please' })).json.code, 'ALREADY_REMOVED');
});

test('removal tells the employer (in the system and by email) and is audited; dashboard counts it', async () => {
  const n = (await query(`SELECT * FROM notifications WHERE user_id=$1 AND notification_type='posting_removed'`, [ids.e2])).rows;
  assert.equal(n.length, 1);
  assert.match(n[0].message, /Misleading pay information/);
  assert.equal(n[0].related_job_posting_id, String(job.p6));
  assert.deepEqual(mailTo(email('e2')).filter((m) => m.startsWith('Posting removed')), ['Posting removed']);
  assert.equal((await query(`SELECT 1 FROM activity_logs WHERE action='POSTING_REMOVED' AND user_id=$1 AND description LIKE $2`, [ids.adm, `%#${job.p6}%`])).rowCount, 1);
  const d = (await get('/admin/dashboard', 'adm')).json.postings;
  assert.ok(d.removed >= 1 && d.closed >= d.removed);
});

test('a draft can be removed without breaking its draft state; restore brings postings back', async () => {
  const r = await send('POST', `/admin/jobs/${job.p4}/remove`, 'adm', { reason: 'Spam content in draft' });
  assert.equal(r.status, 200);
  assert.equal((await query('SELECT posting_status FROM job_postings WHERE id=$1', [job.p4])).rows[0].posting_status, 'draft');
  assert.equal((await send('POST', `/admin/jobs/${job.p4}/restore`, 'adm')).json.posting.displayStatus, 'draft');

  assert.equal((await send('POST', `/admin/jobs/${job.p3}/restore`, 'adm')).json.code, 'NOT_REMOVED');
  assert.equal((await send('POST', '/admin/jobs/99999999/restore', 'adm')).status, 404);
  const restored = await send('POST', `/admin/jobs/${job.p6}/restore`, 'adm');
  assert.equal(restored.status, 200);
  assert.equal(restored.json.posting.displayStatus, 'closed', 'restored postings stay closed until reopened');
  assert.equal(restored.json.posting.removal, null);
  assert.equal((await get(`/jobs/${job.p6}`)).json.job.status, 'closed', 'visible again, but closed');
  assert.equal((await query(`SELECT COUNT(*)::int n FROM notifications WHERE user_id=$1 AND notification_type='posting_restored' AND related_job_posting_id=$2`, [ids.e2, job.p6])).rows[0].n, 1);
  const reopen = await send('PATCH', `/jobs/${job.p6}/status`, 'e2', { status: 'open' });
  assert.equal(reopen.status, 200, 'the employer can reopen after the restore');
});

test('application monitoring: all applications with filters by status, opportunity, student and search', async () => {
  const q = (qs) => get(`/admin/applications?limit=50&${qs}`, 'adm');
  const mine = (r) => r.json.applications.filter((a) => a.reference.startsWith(`P9-${stamp}`)).map((a) => a.reference.slice(-2)).sort();
  assert.deepEqual(mine(await q(`q=${encodeURIComponent(`P9-${stamp}`)}`)), ['A1', 'A2', 'A3', 'A4']);
  assert.deepEqual(mine(await q(`status=shortlisted&q=${encodeURIComponent(`P9-${stamp}`)}`)), ['A2']);
  assert.deepEqual(mine(await q(`jobId=${job.p1}`)), ['A1', 'A2']);
  assert.deepEqual(mine(await q(`studentId=${ids.s1}`)), ['A1', 'A3']);
  assert.deepEqual(mine(await q(`q=${encodeURIComponent('Tess Two')}`)), ['A2', 'A4']);
  const one = (await q(`jobId=${job.p1}&sort=oldest`)).json;
  assert.equal(one.counts.all, 2); assert.equal(one.counts.shortlisted, 1);
  assert.equal(one.applications[0].applicant.name, 'Sam One');
  assert.ok(one.applications[0].resubmissionAllowed === false);
  assert.equal((await q('studentId=abc')).status, 400);
  assert.equal((await q('status=bad')).status, 400);
  const detail = (await get(`/applications/${app.a2}`, 'adm')).json.application;
  assert.equal(detail.applicant.email, email('s2'));
  assert.deepEqual(detail.history.map((h) => h.newStatus), ['pending']);
});

test('status-change feed: every transition with who, when, from, to and remarks', async () => {
  assert.equal((await send('PATCH', `/applications/${app.a1}/status`, 'e1', { status: 'shortlisted', remarks: 'Great portfolio' })).status, 200);
  assert.equal((await send('PATCH', `/applications/${app.a1}/status`, 'e1', { status: 'accepted' })).status, 200);
  const q = (qs) => get(`/admin/status-changes?limit=50&q=${encodeURIComponent(`P9-${stamp}-A1`)}${qs ? `&${qs}` : ''}`, 'adm');
  const all = (await q('')).json.changes;
  assert.deepEqual(all.map((c) => c.newStatus), ['accepted', 'shortlisted', 'pending'], 'newest first');
  const sl = all[1];
  assert.equal(sl.previousStatus, 'pending'); assert.equal(sl.remarks, 'Great portfolio');
  assert.equal(sl.actor.name, 'Eli employer'); assert.equal(sl.actor.role, 'employer');
  assert.equal(sl.application.reference, `P9-${stamp}-A1`); assert.equal(sl.job.title, `${M} Soon Intern`);
  assert.equal(sl.job.organizationName, `${M} Alpha`); assert.equal(sl.student, 'Sam One');
  assert.ok(new Date(sl.changedAt).getTime() > Date.now() - 60000);
  assert.deepEqual((await q('kind=decisions')).json.changes.map((c) => c.newStatus), ['accepted', 'shortlisted'], 'decisions only');
  assert.deepEqual((await q('kind=submissions')).json.changes.map((c) => c.newStatus), ['pending']);
  assert.deepEqual((await q('status=accepted')).json.changes.length, 1);
  assert.equal((await get(`/admin/status-changes?limit=1&page=2&q=${encodeURIComponent(`P9-${stamp}-A1`)}`, 'adm')).json.changes.length, 1);
  assert.equal((await q('status=bad')).status, 400); assert.equal((await q('kind=bad')).status, 400);
});

test('activity log: newest first, searchable, filterable by action, user and date, with pagination', async () => {
  const day = isoDay(0);
  const q = (qs) => get(`/admin/activity-logs?${qs}`, 'adm');
  const all = await q('limit=100');
  assert.equal(all.status, 200);
  const times = all.json.logs.map((l) => new Date(l.createdAt).getTime());
  assert.deepEqual([...times].sort((a, b) => b - a), times, 'newest first');
  assert.ok(all.json.actions.includes('POSTING_REMOVED') && all.json.actions.includes('LOGIN_SUCCESS'), 'action filter choices');

  const removed = (await q('action=POSTING_REMOVED&limit=100')).json.logs.filter((l) => l.description.includes(`#${job.p6}`));
  assert.equal(removed.length, 1);
  assert.deepEqual([removed[0].user.name, removed[0].user.role, removed[0].user.email], ['Ada Min', 'admin', email('adm')]);
  assert.match(removed[0].description, /Misleading pay information/);
  assert.ok(removed[0].ipAddress, 'ip address recorded');

  assert.ok((await q(`userId=${ids.e1}&limit=100`)).json.logs.every((l) => l.user.id === String(ids.e1)));
  assert.ok((await q(`q=${encodeURIComponent(email('e1'))}&limit=100`)).json.logs.length >= 1, 'search by user email');
  assert.ok((await q(`q=${encodeURIComponent('Misleading pay')}`)).json.logs.length >= 1, 'search by description');
  assert.ok((await q(`from=${day}&to=${day}&limit=100`)).json.logs.length >= 1, 'today');
  assert.equal((await q('from=2000-01-01&to=2000-01-02')).json.logs.length, 0, 'far past');
  assert.equal((await q('from=yesterday')).status, 400); assert.equal((await q('userId=abc')).status, 400);
  const p = await q('limit=5&page=2');
  assert.equal(p.json.logs.length, 5); assert.equal(p.json.pagination.page, 2);
  assert.equal((await q('limit=999')).json.pagination.limit, 100);
  assert.equal((await q('q=%25')).json.logs.length, 0, 'wildcards are literal');
});

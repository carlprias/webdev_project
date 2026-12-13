/* Application tracking for students, applicant management for employers, status changes and history. */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { pool } = require('../config/db');
const { startServer, seedUser, query } = require('./helpers');

const stamp = Date.now();
const email = (n) => `p7${n}${stamp}@test.example`;
let srv; const ids = {}; const job = {}; const app = {}; const jar = {};

async function addJob(employerId, key, status = 'open') {
  return (await query(
    `INSERT INTO job_postings (employer_id,title,opportunity_type,description,employment_type,work_location,opening_date,deadline,posting_status)
     VALUES ($1,$2,'internship','d','internship','CDO', CURRENT_DATE - 30, CURRENT_DATE + 10, $3) RETURNING id`, [employerId, `P7 ${stamp} ${key}`, status])).rows[0].id;
}
/** Inserts an application with its first history entry, like the real submission does. */
async function addApp(studentId, jobId, ref, { status = 'pending', daysAgo = 1 } = {}) {
  const id = (await query(
    `INSERT INTO applications (student_id, job_posting_id, application_reference, cover_letter, resume_path, application_status, applied_at)
     VALUES ($1,$2,$3,'My cover letter','applications/none.pdf','pending', NOW() - ($4 || ' days')::interval) RETURNING id`, [studentId, jobId, `P7-${stamp}-${ref}`, String(daysAgo)])).rows[0].id;
  await query(`INSERT INTO application_status_history (application_id, previous_status, new_status, changed_by, remarks, changed_at) VALUES ($1,NULL,'pending',$2,'Application submitted', NOW() - ($3 || ' days')::interval)`, [id, studentId, String(daysAgo)]);
  if (status !== 'pending') {
    await query(`UPDATE applications SET application_status = $2 WHERE id = $1`, [id, status]);
    await query(`INSERT INTO application_status_history (application_id, previous_status, new_status, changed_by, remarks, changed_at) VALUES ($1,'pending',$2,$3,'Strong profile', NOW() - INTERVAL '2 hours')`, [id, status, ids.a]);
  }
  return id;
}
const get = (p, who) => srv.api(p, { method: 'GET', cookies: who ? jar[who] : '' });
const patch = (id, body, who) => srv.api(`/applications/${id}/status`, { method: 'PATCH', cookies: who ? jar[who] : '', body });

before(async () => {
  srv = await startServer(4105);
  ids.a = await seedUser(email('a'), 'employer', { org: `P7 ${stamp} Alpha` });
  ids.b = await seedUser(email('b'), 'employer', { org: `P7 ${stamp} Beta` });
  ids.adm = await seedUser(email('adm'), 'admin');
  for (const n of ['s1', 's2', 's3']) ids[n] = await seedUser(email(n), 'student', { first: `Fn${n}`, last: `Stud${n}` });
  await query(`UPDATE student_profiles SET skills=$2, educational_background=$3::jsonb, work_experience=$4::jsonb, certifications=$5::jsonb WHERE user_id=$1`,
    [ids.s1, ['SQL', 'React'], JSON.stringify([{ institution: 'CU', degree: 'BS', fieldOfStudy: 'IT', startYear: 2022, endYear: 2026 }]),
      JSON.stringify([{ company: 'Campus IT', position: 'Assistant' }]), JSON.stringify([{ name: 'DB Basics', issuer: 'Coursera' }])]);

  job.a1 = await addJob(ids.a, 'Open A'); job.a2 = await addJob(ids.a, 'Closed A', 'closed'); job.b1 = await addJob(ids.b, 'Open B');
  app.a1 = await addApp(ids.s1, job.a1, 'A1');
  app.a2 = await addApp(ids.s2, job.a1, 'A2', { daysAgo: 3 });
  app.a3 = await addApp(ids.s3, job.a1, 'A3', { status: 'shortlisted', daysAgo: 5 });
  app.a4 = await addApp(ids.s1, job.a2, 'A4', { daysAgo: 7 });
  app.a5 = await addApp(ids.s2, job.b1, 'B5', { daysAgo: 2 });
  app.a6 = await addApp(ids.s1, job.b1, 'B6', { daysAgo: 4 });
  await query(`INSERT INTO application_documents (application_id, document_name, document_path, document_type) VALUES ($1,'endorsement.pdf','applications/none2.pdf','School endorsement letter')`, [app.a1]);

  for (const k of ['a', 'b', 'adm', 's1', 's2', 's3']) jar[k] = await srv.loginAs(email(k));
});

after(async () => {
  srv.stop();
  await query('DELETE FROM job_postings WHERE employer_id IN ($1,$2)', [ids.a, ids.b]);
  await query('DELETE FROM users WHERE email LIKE $1', [`p7%${stamp}@test.example`]);
  await pool.end();
});

test('student: sees only their own applications with the fields needed for tracking', async () => {
  const r = await get('/students/applications', 's1');
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.applications.map((a) => a.reference).sort(), [`P7-${stamp}-A1`, `P7-${stamp}-A4`, `P7-${stamp}-B6`]);
  const a = r.json.applications.find((x) => x.id === String(app.a1) || x.id === app.a1);
  for (const k of ['id', 'reference', 'status', 'appliedAt', 'lastStatusUpdate', 'job', 'organization']) assert.ok(a[k] !== undefined, k);
  assert.equal(a.job.title, `P7 ${stamp} Open A`);
  assert.equal(a.organization.name, `P7 ${stamp} Alpha`);
  assert.equal(a.applicant, undefined, 'no applicant block for students');
  assert.deepEqual(r.json.counts, { all: 3, pending: 3, shortlisted: 0, accepted: 0, rejected: 0 });
  const other = await get('/students/applications', 's3');
  assert.deepEqual(other.json.applications.map((x) => x.reference), [`P7-${stamp}-A3`]);
  assert.equal(other.json.applications[0].status, 'shortlisted');
  assert.ok(new Date(other.json.applications[0].lastStatusUpdate) > new Date(other.json.applications[0].appliedAt), 'last update comes from the latest history entry');
});

test('student: filters, search, sorting and pagination', async () => {
  const q = async (qs) => (await get(`/students/applications?${qs}`, 's1')).json;
  assert.deepEqual((await q('q=Closed')).applications.map((a) => a.reference), [`P7-${stamp}-A4`]);
  assert.deepEqual((await q(`q=P7-${stamp}-B6`)).applications.map((a) => a.reference), [`P7-${stamp}-B6`]);
  assert.equal((await q('q=Beta')).applications.length, 1, 'company search');
  assert.equal((await q('status=shortlisted')).applications.length, 0);
  assert.deepEqual((await q('sort=oldest')).applications.map((a) => a.reference), [`P7-${stamp}-A4`, `P7-${stamp}-B6`, `P7-${stamp}-A1`]);
  assert.deepEqual((await q('sort=recent')).applications.map((a) => a.reference), [`P7-${stamp}-A1`, `P7-${stamp}-B6`, `P7-${stamp}-A4`]);
  const page = await q('limit=2&page=2');
  assert.equal(page.applications.length, 1); assert.deepEqual(page.pagination, { page: 2, limit: 2, total: 3, totalPages: 2 });
  assert.equal((await get('/students/applications?status=bogus', 's1')).status, 400);
  assert.equal((await get('/students/applications?sort=name', 's1')).status, 400);
  const wild = await q('q=%25');
  assert.equal(wild.applications.length, 0, 'wildcards are literal');
});

test('student: details with documents and a timeline built from the recorded history only', async () => {
  const r = await get(`/students/applications/${app.a3}`, 's3');
  assert.equal(r.status, 200);
  const a = r.json.application;
  assert.equal(a.status, 'shortlisted');
  assert.deepEqual(a.history.map((h) => [h.previousStatus, h.newStatus]), [[null, 'pending'], ['pending', 'shortlisted']], 'only statuses that actually happened');
  assert.deepEqual(a.history.map((h) => h.changedBy.name), ['You', `P7 ${stamp} Alpha`], 'students see the organization, not a person');
  assert.equal(a.history[1].remarks, 'Strong profile');
  assert.equal(JSON.stringify(r.json).includes(email('a')), false, 'employer email never exposed');
  assert.equal(a.applicantProfile, undefined);
  const withDocs = (await get(`/students/applications/${app.a1}`, 's1')).json.application;
  assert.deepEqual(withDocs.documents.map((d) => d.type), ['School endorsement letter']);
  assert.equal(withDocs.hasResume, true);
  assert.equal(withDocs.coverLetter, 'My cover letter');
  assert.equal(withDocs.resubmissionAllowed, false);
  assert.equal((await get(`/students/applications/${app.a1}`, 's2')).status, 404, 'another student cannot open it');
  assert.equal((await get('/students/applications/abc', 's1')).status, 404);
  assert.equal((await get(`/students/applications/${app.a1}`, 'a')).status, 404, 'employers only see their own outgoing applications here');
});

test('employer: sees only applicants to their own postings, with search, filters, counts and sorting', async () => {
  const r = await get('/applications?limit=50', 'a');
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.applications.map((a) => a.reference).sort(), [1, 2, 3, 4].map((n) => `P7-${stamp}-A${n}`));
  assert.ok(!JSON.stringify(r.json).includes(`B5`), "Beta's applicants never leak");
  const first = r.json.applications[0];
  assert.deepEqual(Object.keys(first.applicant).sort(), ['contactNumber', 'email', 'id', 'name']);
  assert.equal(first.resubmissionAllowed, undefined, 'resubmission control is not an employer concern');
  assert.deepEqual(r.json.counts, { all: 4, pending: 3, shortlisted: 1, accepted: 0, rejected: 0 });

  const q = async (qs) => (await get(`/applications?${qs}`, 'a')).json;
  assert.equal((await q(`jobId=${job.a1}`)).applications.length, 3);
  assert.equal((await q(`jobId=${job.b1}`)).applications.length, 0, "another employer's posting yields nothing");
  assert.deepEqual((await q('status=shortlisted')).applications.map((a) => a.reference), [`P7-${stamp}-A3`]);
  assert.equal((await q(`q=Fns2`)).applications.length, 1, 'search by first name');
  assert.equal((await q(`q=Studs1`)).applications.length, 2, 'search by last name');
  assert.equal((await q(`q=${email('s3')}`)).applications.length, 1, 'search by email');
  assert.equal((await q(`q=P7-${stamp}-A2`)).applications.length, 1, 'search by reference');
  assert.deepEqual((await q(`jobId=${job.a1}&sort=name`)).applications.map((a) => a.applicant.name), [`Fns1 Studs1`, `Fns2 Studs2`, `Fns3 Studs3`]);
  assert.deepEqual((await q(`jobId=${job.a1}&sort=oldest`)).applications.map((a) => a.reference), [`P7-${stamp}-A3`, `P7-${stamp}-A2`, `P7-${stamp}-A1`]);
  const counts = (await q('q=Studs1')).counts;
  assert.equal(counts.all, 2, 'tab counts follow the search but not the status filter');
});

test('employer: per-posting applicant list requires ownership', async () => {
  const mine = await get(`/employer/jobs/${job.a1}/applications`, 'a');
  assert.equal(mine.status, 200);
  assert.equal(mine.json.applications.length, 3);
  assert.equal((await get(`/employer/jobs/${job.a1}/applications`, 'b')).status, 404);
  assert.equal((await get(`/employer/jobs/${job.a1}/applications`, 's1')).status, 403);
  assert.equal((await get('/employer/jobs/abc/applications', 'a')).status, 404);
  assert.equal((await get(`/employer/jobs/${job.a1}/applications?status=shortlisted`, 'a')).json.applications.length, 1);
});

test('employer: applicant details share recruitment information only', async () => {
  const r = await get(`/applications/${app.a1}`, 'a');
  assert.equal(r.status, 200);
  const a = r.json.application;
  assert.equal(a.applicant.name, 'Fns1 Studs1');
  assert.equal(a.applicant.email, email('s1'));
  assert.equal(a.applicant.contactNumber, '09171234567');
  assert.deepEqual(a.applicantProfile.skills, ['SQL', 'React']);
  assert.equal(a.applicantProfile.educationalBackground[0].institution, 'CU');
  assert.equal(a.applicantProfile.workExperience[0].position, 'Assistant');
  assert.equal(a.applicantProfile.certifications[0].name, 'DB Basics');
  const text = JSON.stringify(r.json);
  for (const secret of ['"age"', '"sex"', '"address"', '"city"', 'password', '1 Test St', 'Testville']) assert.equal(text.includes(secret), false, `employer must not see ${secret}`);
  assert.equal(a.documents.length, 1);
  assert.equal(a.history[0].changedBy.name, 'Fns1 Studs1', 'employers see who acted');
  assert.equal((await get(`/applications/${app.a1}`, 'b')).status, 404);
  assert.equal((await get(`/applications/${app.a1}`, 's2')).status, 404);
  assert.equal((await get(`/applications/${app.a1}`)).status, 401);
});

test('status change: updates the application, records history, notifies the student and is audited', async () => {
  const interviewScheduledAt = new Date(Date.now() + 86400000).toISOString();
  const r = await patch(app.a1, { status: 'shortlisted', remarks: 'Looks <b>good</b>', interviewScheduledAt }, 'a');
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.application.status, 'shortlisted');
  assert.equal((await query('SELECT application_status FROM applications WHERE id=$1', [app.a1])).rows[0].application_status, 'shortlisted');

  const h = (await query('SELECT previous_status, new_status, changed_by, remarks, changed_at, interview_scheduled_at FROM application_status_history WHERE application_id=$1 ORDER BY id DESC LIMIT 1', [app.a1])).rows[0];
  assert.deepEqual([h.previous_status, h.new_status, h.changed_by, h.remarks], ['pending', 'shortlisted', String(ids.a), 'Looks good']);
  assert.equal(new Date(h.interview_scheduled_at).toISOString(), interviewScheduledAt);
  assert.ok(Date.now() - new Date(h.changed_at).getTime() < 60000, 'timestamp recorded');

  const n = (await query(`SELECT * FROM notifications WHERE user_id=$1 AND related_application_id=$2`, [ids.s1, app.a1])).rows;
  assert.equal(n.length, 1);
  assert.equal(n[0].notification_type, 'application_status');
  assert.equal(n[0].title, 'Application shortlisted');
  assert.match(n[0].message, new RegExp(`P7 ${stamp} Open A at P7 ${stamp} Alpha has been shortlisted`));
  assert.match(n[0].message, /An interview has been scheduled/);
  assert.match(n[0].message, /Employer remarks: Looks good/);
  assert.equal(n[0].is_read, false);
  assert.equal(n[0].related_job_posting_id, String(job.a1));
  assert.equal((await query(`SELECT 1 FROM activity_logs WHERE action='APPLICATION_STATUS_CHANGED' AND user_id=$1 AND description LIKE $2`, [ids.a, `%P7-${stamp}-A1%`])).rowCount, 1);

  const mine = (await get('/students/applications', 's1')).json.applications.find((x) => x.reference === `P7-${stamp}-A1`);
  assert.equal(mine.status, 'shortlisted');
  assert.ok(new Date(mine.lastStatusUpdate) > new Date(mine.appliedAt));
  const tl = (await get(`/students/applications/${app.a1}`, 's1')).json.application.history;
  assert.deepEqual(tl.map((x) => x.newStatus), ['pending', 'shortlisted']);
  assert.equal(tl[1].remarks, 'Looks good');
  assert.equal(tl[1].interviewScheduledAt, interviewScheduledAt);
});

test('status changes preserve history without moving back to pending', async () => {
  for (const [s, remarks] of [['accepted', undefined], ['rejected', 'Position filled'], ['shortlisted', '']]) {
    const interviewScheduledAt = s === 'shortlisted' ? new Date(Date.now() + 172800000).toISOString() : undefined;
    assert.equal((await patch(app.a1, { status: s, remarks, interviewScheduledAt }, 'a')).status, 200, s);
  }
  const hist = (await get(`/applications/${app.a1}/history`, 'a')).json.history;
  assert.deepEqual(hist.map((x) => x.newStatus), ['pending', 'shortlisted', 'accepted', 'rejected', 'shortlisted']);
  hist.slice(1).forEach((x, i) => assert.equal(x.previousStatus, hist[i].newStatus, `entry ${i + 1} continues from the previous one`));
  assert.equal(hist.at(-1).remarks, null, 'empty remarks are stored as none');
  assert.equal((await query(`SELECT COUNT(*)::int n FROM notifications WHERE user_id=$1 AND related_application_id=$2`, [ids.s1, app.a1])).rows[0].n, 4, 'one notification per change');
  const pending = await patch(app.a1, { status: 'pending' }, 'a');
  assert.equal(pending.status, 400);
  assert.equal(pending.json.code, 'INVALID_STATUS_TRANSITION');
  assert.equal((await query('SELECT application_status FROM applications WHERE id=$1', [app.a1])).rows[0].application_status, 'shortlisted');
  assert.equal((await query('SELECT COUNT(*)::int n FROM application_status_history WHERE application_id=$1', [app.a1])).rows[0].n, hist.length);
  assert.equal((await query('SELECT COUNT(*)::int n FROM notifications WHERE related_application_id=$1', [app.a1])).rows[0].n, 4);
});

test('invalid status changes are rejected and change nothing', async () => {
  const before = (await query('SELECT COUNT(*)::int n FROM application_status_history WHERE application_id=$1', [app.a2])).rows[0].n;
  assert.equal((await patch(app.a2, { status: 'pending' }, 'a')).status, 400, 'already pending');
  assert.equal((await patch(app.a2, { status: 'hired' }, 'a')).status, 400);
  assert.equal((await patch(app.a2, {}, 'a')).status, 400);
  assert.equal((await patch(app.a2, { status: 'rejected', remarks: 'x'.repeat(1001) }, 'a')).status, 400);
  assert.equal((await patch(app.a2, { status: 'shortlisted' }, 'a')).status, 400, 'shortlisting requires an interview time');
  assert.equal((await patch(app.a2, { status: 'shortlisted', interviewScheduledAt: 'not-a-date' }, 'a')).status, 400);
  assert.equal((await patch(app.a2, { status: 'shortlisted', interviewScheduledAt: new Date(Date.now() - 86400000).toISOString() }, 'a')).status, 400);
  assert.equal((await patch(app.a2, { status: 'rejected', interviewScheduledAt: new Date(Date.now() + 86400000).toISOString() }, 'a')).status, 400, 'only a shortlist can include an interview time');
  const historyBefore = (await query('SELECT COUNT(*)::int n FROM application_status_history WHERE application_id=$1', [app.a3])).rows[0].n;
  const notificationsBefore = (await query('SELECT COUNT(*)::int n FROM notifications WHERE related_application_id=$1', [app.a3])).rows[0].n;
  const cannotMoveBack = await patch(app.a3, { status: 'pending' }, 'a');
  assert.equal(cannotMoveBack.status, 400);
  assert.equal(cannotMoveBack.json.code, 'INVALID_STATUS_TRANSITION');
  assert.equal((await query('SELECT application_status s FROM applications WHERE id=$1', [app.a3])).rows[0].s, 'shortlisted');
  assert.equal((await query('SELECT COUNT(*)::int n FROM application_status_history WHERE application_id=$1', [app.a3])).rows[0].n, historyBefore);
  assert.equal((await query('SELECT COUNT(*)::int n FROM notifications WHERE related_application_id=$1', [app.a3])).rows[0].n, notificationsBefore);
  assert.equal((await query('SELECT COUNT(*)::int n FROM application_status_history WHERE application_id=$1', [app.a2])).rows[0].n, before);
  assert.equal((await query('SELECT application_status s FROM applications WHERE id=$1', [app.a2])).rows[0].s, 'pending');
  assert.equal((await query('SELECT COUNT(*)::int n FROM notifications WHERE related_application_id=$1', [app.a2])).rows[0].n, 0);
  assert.equal((await patch('abc', { status: 'rejected' }, 'a')).status, 404);
});

test('only the owning employer may decide: students, other employers, admins and anonymous may not', async () => {
  assert.equal((await patch(app.a2, { status: 'accepted' }, 's2')).status, 403, 'a student cannot change their own status');
  assert.equal((await patch(app.a2, { status: 'accepted' }, 'b')).status, 404, "another employer cannot touch it");
  assert.equal((await patch(app.a2, { status: 'accepted' }, 'adm')).status, 403, 'administrators monitor but do not decide');
  assert.equal((await patch(app.a2, { status: 'accepted' })).status, 401);
  assert.equal((await query('SELECT application_status s FROM applications WHERE id=$1', [app.a2])).rows[0].s, 'pending', 'untouched by all of the above');
});

test('applicants to a closed posting can still be decided', async () => {
  assert.equal((await patch(app.a4, { status: 'rejected', remarks: 'Posting closed' }, 'a')).status, 200);
});

test('concurrent updates are serialized: no lost history, no duplicate notification', async () => {
  const [x, y] = await Promise.all([patch(app.a2, { status: 'accepted' }, 'a'), patch(app.a2, { status: 'rejected' }, 'a')]);
  assert.deepEqual([x.status, y.status], [200, 200]);
  const hist = (await query('SELECT previous_status p, new_status n FROM application_status_history WHERE application_id=$1 ORDER BY id', [app.a2])).rows;
  assert.equal(hist.length, 3);
  hist.slice(1).forEach((e, i) => assert.equal(e.p, hist[i].n, 'each change starts from the status the previous one ended with'));
  assert.equal((await query('SELECT application_status s FROM applications WHERE id=$1', [app.a2])).rows[0].s, hist.at(-1).n);
  assert.equal((await query('SELECT COUNT(*)::int n FROM notifications WHERE related_application_id=$1', [app.a2])).rows[0].n, 2);

  const same = await Promise.all([patch(app.a6, { status: 'accepted' }, 'b'), patch(app.a6, { status: 'accepted' }, 'b')]);
  assert.deepEqual(same.map((r) => r.status).sort(), [200, 400], 'the second identical change is refused');
  assert.equal((await query('SELECT COUNT(*)::int n FROM application_status_history WHERE application_id=$1', [app.a6])).rows[0].n, 2);
  assert.equal((await query('SELECT COUNT(*)::int n FROM notifications WHERE related_application_id=$1', [app.a6])).rows[0].n, 1);
});

test('history endpoint follows the same access rules', async () => {
  const stu = (await get(`/applications/${app.a3}/history`, 's3')).json.history;
  assert.deepEqual(stu.map((h) => h.changedBy.name), ['You', `P7 ${stamp} Alpha`]);
  const emp = (await get(`/applications/${app.a3}/history`, 'a')).json.history;
  assert.equal(emp[0].changedBy.name, 'Fns3 Studs3');
  assert.equal((await get(`/applications/${app.a3}/history`, 'adm')).status, 200);
  assert.equal((await get(`/applications/${app.a3}/history`, 's1')).status, 404);
  assert.equal((await get(`/applications/${app.a3}/history`, 'b')).status, 404);
  assert.equal((await get(`/applications/${app.a3}/history`)).status, 401);
});

test('administrators can monitor every application but cannot see decisions made for them', async () => {
  const all = await get('/applications?limit=50', 'adm');
  assert.equal(all.status, 200);
  assert.ok(all.json.applications.length >= 6);
  assert.equal((await get(`/applications?studentId=${ids.s1}&limit=50`, 'adm')).json.applications.length, 3);
  assert.equal((await get(`/applications?jobId=${job.b1}`, 'adm')).json.applications.length, 2);
  assert.equal((await get(`/applications?q=Fns3`, 'adm')).json.applications.length, 1);
  const d = (await get(`/applications/${app.a5}`, 'adm')).json.application;
  assert.equal(d.applicant.name, 'Fns2 Studs2');
  assert.equal(d.resubmissionAllowed, false);
  assert.equal((await get('/applications?studentId=abc', 'adm')).status, 400);
  const asEmployer = await get(`/applications?studentId=${ids.s1}&limit=50`, 'a');
  assert.equal(asEmployer.json.applications.length, 4, 'the admin-only studentId filter is ignored for employers');
  assert.ok(asEmployer.json.applications.every((a) => /-A\d$/.test(a.reference)), "employers stay scoped to their own postings and never see Beta's applicants");
});

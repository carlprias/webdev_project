/* Application submission, document storage, duplicate/closed rules, resubmission, and file access control. */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pool } = require('../config/db');
const config = require('../config/env');
const { startServer, seedUser, pdfBlob, pngBlob, formWith, query } = require('./helpers');

const stamp = Date.now();
const email = (n) => `p6${n}${stamp}@test.example`;
const APP_DIR = path.join(config.uploadDir, 'applications');
const appFileCount = () => fs.readdirSync(APP_DIR).length;
let srv; const ids = {}; const job = {}; const jar = {}; const permanentlyDeletedFiles = [];

async function addJob(employerId, key, o = {}) {
  const d = { status: 'open', openOffset: 0, deadlineOffset: 10, docs: [], ...o };
  return (await query(
    `INSERT INTO job_postings (employer_id,title,opportunity_type,description,responsibilities,qualifications,educational_requirements,required_skills,
       required_documents,employment_type,work_location,opening_date,deadline,posting_status)
     VALUES ($1,$2,'internship','d','r','q','e',ARRAY['JS'],$3,'internship','CDO', CURRENT_DATE + $4::int, CURRENT_DATE + $5::int, $6) RETURNING id`,
    [employerId, `P6 ${stamp} ${key}`, d.docs, d.openOffset, d.deadlineOffset, d.status]
  )).rows[0].id;
}

/** Builds and sends the multipart application form. */
function apply(who, jobId, o = {}) {
  const f = new FormData();
  f.append('jobPostingId', String(jobId));
  f.append('resumeSource', o.resumeSource || 'profile');
  f.append('selfieConsent', o.selfieConsent === undefined ? 'true' : String(o.selfieConsent));
  f.append('selfie', o.selfieBlob || pngBlob(), o.selfieName || 'applicant.png');
  if (o.coverLetter !== undefined) f.append('coverLetter', o.coverLetter);
  if (o.additionalInformation !== undefined) f.append('additionalInformation', o.additionalInformation);
  if (o.resumeSource === 'upload') f.append('resume', o.resumeBlob || pdfBlob('uploaded resume'), o.resumeName || 'my-resume.pdf');
  for (const d of o.docs || []) { f.append('documentLabels', d.label); f.append('documents', d.blob || pdfBlob(d.label), d.name || `${d.label}.pdf`); }
  for (const [k, v] of Object.entries(o.extra || {})) f.append(k, v);
  return srv.api('/applications', { cookies: jar[who], form: f });
}

before(async () => {
  srv = await startServer(4104);
  ids.emp = await seedUser(email('emp'), 'employer', { org: `P6 ${stamp} Org` });
  ids.emp2 = await seedUser(email('emp2'), 'employer', { org: `P6 ${stamp} Other Org` });
  ids.gone = await seedUser(email('gone'), 'employer', { org: `P6 ${stamp} Gone` });
  ids.adm = await seedUser(email('adm'), 'admin');
  ids.approved = await seedUser(email('approved'), 'student', { last: 'Approved' });
  for (const n of ['s1', 's2', 's3', 's4', 's5']) ids[n] = await seedUser(email(n), 'student', { last: `Stud${n}` });

  job.main = await addJob(ids.emp, 'Main', { docs: ['Resume', 'Cover letter', 'School endorsement letter'] });
  job.plain = await addJob(ids.emp, 'Plain');
  job.closed = await addJob(ids.emp, 'Closed', { status: 'closed' });
  job.expired = await addJob(ids.emp, 'Expired', { openOffset: -30, deadlineOffset: -1 });
  job.draft = await addJob(ids.emp, 'Draft', { status: 'draft' });
  job.scheduled = await addJob(ids.emp, 'Scheduled', { openOffset: 5, deadlineOffset: 20 });
  job.hidden = await addJob(ids.gone, 'Hidden');
  await query(`UPDATE users SET account_status = 'deactivated' WHERE id = $1`, [ids.gone]);
  job.race = await addJob(ids.emp, 'Race');

  for (const k of ['s1', 's2', 's3', 's4', 's5']) jar[k] = await srv.loginAs(email(k));
  jar.emp = await srv.loginAs(email('emp'));
  jar.emp2 = await srv.loginAs(email('emp2'));
  jar.adm = await srv.loginAs(email('adm'));
  jar.approved = await srv.loginAs(email('approved'));
  // s1 has a resume on the profile (uploaded through the real endpoint)
  assert.equal((await srv.api('/students/resume', { cookies: jar.s1, form: formWith(pdfBlob('profile resume'), 'cv.pdf') })).status, 201);
});

after(async () => {
  srv.stop();
  const paths = (await query(
    `SELECT a.resume_path p FROM applications a JOIN users u ON u.id = a.student_id WHERE u.email LIKE $1
     UNION ALL SELECT d.document_path FROM application_documents d JOIN applications a ON a.id = d.application_id JOIN users u ON u.id = a.student_id WHERE u.email LIKE $1
     UNION ALL SELECT resume_path FROM student_profiles sp JOIN users u ON u.id = sp.user_id WHERE u.email LIKE $1`, [`p6%${stamp}@test.example`])).rows;
  for (const r of paths) if (r.p) fs.rmSync(path.join(config.uploadDir, r.p), { force: true });
  for (const storedPath of permanentlyDeletedFiles) fs.rmSync(path.join(config.uploadDir, storedPath), { force: true });
  await query('DELETE FROM job_postings WHERE employer_id IN ($1,$2,$3)', [ids.emp, ids.emp2, ids.gone]);
  await query('DELETE FROM users WHERE email LIKE $1', [`p6%${stamp}@test.example`]);
  await pool.end();
});

test('employer accounts cannot submit applications to their own postings', async () => {
  const r = await apply('emp', job.main);
  assert.equal(r.status, 403);
});

test('admin approval makes a student employer-only and employer can apply elsewhere', async () => {
  const { rows } = await query(
    `INSERT INTO employer_applications
      (user_id, organization_name, contact_person, business_email, business_phone, organization_address, industry, organization_description)
     VALUES ($1,'Approved Applicant Org','Approved Applicant',$2,'09171234567','1 Test St','Technology','Test organization')
     RETURNING id`,
    [ids.approved, email('business')]
  );
  const review = await srv.api(`/admin/employer-applications/${rows[0].id}`, {
    method: 'PATCH', cookies: jar.adm, body: { decision: 'approved' },
  });
  assert.equal(review.status, 200, JSON.stringify(review.json));

  const currentUser = await srv.api('/auth/me', { method: 'GET', cookies: jar.approved });
  assert.equal(currentUser.json.user.role, 'employer');
  assert.deepEqual(currentUser.json.user.roles, ['employer']);
  assert.equal((await srv.api('/students/profile', { method: 'GET', cookies: jar.approved })).status, 200);

  const application = await apply('approved', job.plain, { resumeSource: 'upload' });
  assert.equal(application.status, 201, JSON.stringify(application.json));
  assert.equal(String((await query('SELECT student_id FROM applications WHERE id=$1', [application.json.application.id])).rows[0].student_id), String(ids.approved));

  const myApplications = await srv.api('/students/applications', { method: 'GET', cookies: jar.approved });
  assert.equal(myApplications.status, 200);
  assert.ok(myApplications.json.applications.some((item) => String(item.id) === String(application.json.application.id)));
  assert.equal(myApplications.json.applications.find((item) => String(item.id) === String(application.json.application.id)).applicant, undefined);
  assert.equal((await srv.api(`/students/applications/${application.json.application.id}`, { method: 'GET', cookies: jar.approved })).status, 200);
  assert.equal((await srv.api(`/applications/${application.json.application.id}/resume`, { method: 'GET', cookies: jar.approved })).status, 200);
  const selfieId = application.json.application.documents[0].id;
  assert.equal((await srv.api(`/applications/${application.json.application.id}/documents/${selfieId}`, { method: 'GET', cookies: jar.approved })).status, 200);
  assert.equal((await srv.api('/students/documents', { method: 'GET', cookies: jar.approved })).status, 200);
  assert.equal((await srv.api(`/students/saved/${job.plain}`, { method: 'PUT', cookies: jar.approved })).status, 200);
  assert.ok((await srv.api('/students/saved', { method: 'GET', cookies: jar.approved })).json.jobs.some((item) => String(item.id) === String(job.plain)));
  const browsedJobs = await srv.api('/jobs?status=all', { method: 'GET', cookies: jar.approved });
  assert.equal(browsedJobs.json.jobs.find((item) => String(item.id) === String(job.plain)).saved, true);
});

test('admin can permanently delete a posting and its applications and uploaded files', async () => {
  job.adminDelete = await addJob(ids.emp, 'Permanent delete');
  await srv.api(`/students/saved/${job.adminDelete}`, { method: 'PUT', cookies: jar.approved });
  const submitted = await apply('approved', job.adminDelete, {
    resumeSource: 'upload',
    docs: [{ label: 'Portfolio', name: 'portfolio.pdf' }],
  });
  assert.equal(submitted.status, 201, JSON.stringify(submitted.json));
  const applicationId = submitted.json.application.id;
  const storedPaths = [
    (await query('SELECT resume_path FROM applications WHERE id = $1', [applicationId])).rows[0].resume_path,
    ...(await query('SELECT document_path FROM application_documents WHERE application_id = $1', [applicationId])).rows.map((row) => row.document_path),
  ];
  permanentlyDeletedFiles.push(...storedPaths);
  assert.ok(storedPaths.every((storedPath) => fs.existsSync(path.join(config.uploadDir, storedPath))));

  const deleted = await srv.api(`/admin/jobs/${job.adminDelete}`, { method: 'DELETE', cookies: jar.adm });
  assert.equal(deleted.status, 200, JSON.stringify(deleted.json));
  assert.equal(deleted.json.message, 'Posting permanently deleted.');
  assert.equal((await query('SELECT id FROM job_postings WHERE id = $1', [job.adminDelete])).rowCount, 0);
  assert.equal((await query('SELECT id FROM applications WHERE id = $1', [applicationId])).rowCount, 0);
  assert.equal((await query('SELECT id FROM application_documents WHERE application_id = $1', [applicationId])).rowCount, 0);
  assert.equal((await query('SELECT 1 FROM saved_jobs WHERE student_id = $1 AND job_posting_id = $2', [ids.approved, job.adminDelete])).rowCount, 0);
  assert.ok(storedPaths.every((storedPath) => !fs.existsSync(path.join(config.uploadDir, storedPath))));
});

test('submitting with the profile resume: reference, pending status, stored documents, history and audit', async () => {
  const before = appFileCount();
  const r = await apply('s1', job.main, {
    coverLetter: 'Dear team,\nI would love to join.', additionalInformation: 'Available weekdays.',
    docs: [{ label: 'School endorsement letter', name: 'endorsement.pdf' }, { label: 'Other', blob: pngBlob(), name: 'id.png' }],
  });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  const a = r.json.application;
  assert.match(a.reference, /^CIJ-\d{4}-[A-HJ-NP-Z2-9]{6}$/);
  assert.equal(a.status, 'pending');
  assert.equal(a.job.title, `P6 ${stamp} Main`);
  assert.deepEqual(a.documents.map((d) => [d.name, d.type]), [['endorsement.pdf', 'School endorsement letter'], ['id.png', 'Other'], ['applicant.png', 'Applicant selfie']]);
  assert.equal(JSON.stringify(r.json).includes('applications/'), false, 'no storage paths in the response');
  ids.appMain = a.id; ids.refMain = a.reference;

  const row = (await query('SELECT * FROM applications WHERE id = $1', [a.id])).rows[0];
  assert.equal(row.student_id, String(ids.s1));
  assert.equal(row.job_posting_id, String(job.main));
  assert.equal(row.application_status, 'pending');
  assert.equal(row.cover_letter, 'Dear team,\nI would love to join.');
  assert.ok(row.applied_at);
  const profileResume = (await query('SELECT resume_path FROM student_profiles WHERE user_id=$1', [ids.s1])).rows[0].resume_path;
  assert.match(row.resume_path, /^applications\//);
  assert.notEqual(row.resume_path, profileResume, 'the application keeps its own copy of the resume');
  assert.equal(appFileCount() - before, 4, 'resume copy + 2 documents + selfie are on disk');
  for (const p of [row.resume_path, ...(await query('SELECT document_path FROM application_documents WHERE application_id=$1', [a.id])).rows.map((x) => x.document_path)]) {
    assert.ok(fs.existsSync(path.join(config.uploadDir, p)), p);
  }
  assert.ok(fs.existsSync(path.join(config.uploadDir, profileResume)), 'profile resume untouched');

  const hist = (await query('SELECT previous_status, new_status, changed_by, remarks FROM application_status_history WHERE application_id=$1', [a.id])).rows;
  assert.deepEqual(hist, [{ previous_status: null, new_status: 'pending', changed_by: String(ids.s1), remarks: 'Application submitted' }]);
  assert.equal((await query(`SELECT 1 FROM activity_logs WHERE action='APPLICATION_SUBMITTED' AND user_id=$1 AND description LIKE $2`, [ids.s1, `%${a.reference}%`])).rowCount, 1);
});

test('submitting with a newly uploaded resume', async () => {
  const r = await apply('s2', job.plain, { resumeSource: 'upload', resumeName: 'fresh.pdf' });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  const row = (await query('SELECT resume_path FROM applications WHERE id=$1', [r.json.application.id])).rows[0];
  assert.match(row.resume_path, /^applications\/.+\.pdf$/);
  assert.equal(fs.readFileSync(path.join(config.uploadDir, row.resume_path)).toString().includes('uploaded resume'), true);
});

test('required items are enforced and nothing is saved or left on disk when validation fails', async () => {
  const filesBefore = appFileCount();
  const err = async (o, check, jobId = job.main) => { const r = await apply('s3', jobId, o); assert.equal(r.status, 400, JSON.stringify(r.json)); check(r.json); };

  const missingSelfie = await srv.api('/applications', {
    cookies: jar.s3,
    form: (() => { const f = new FormData(); f.append('jobPostingId', String(job.plain)); f.append('resumeSource', 'upload'); f.append('resume', pdfBlob('resume'), 'resume.pdf'); f.append('selfieConsent', 'true'); return f; })(),
  });
  assert.equal(missingSelfie.status, 400);
  assert.ok(missingSelfie.json.errors.selfie);

  await err({}, (j) => assert.ok(j.errors.resume), job.plain);                                    // profile has no resume
  await err({ resumeSource: 'upload', coverLetter: 'hi' }, (j) => assert.match(j.errors.documents, /School endorsement letter/));
  await err({ resumeSource: 'upload' }, (j) => assert.match(j.errors.documents, /Cover letter.*School endorsement letter/));
  await err({ resumeSource: 'upload', coverLetter: 'hi', docs: [{ label: 'Wrong label' }] }, (j) => assert.match(j.errors.documents, /School endorsement letter/));
  await err({ resumeSource: 'bogus' }, (j) => assert.ok(j.errors.resume), job.plain);
  await err({ resumeSource: 'upload', coverLetter: 'x'.repeat(5001) }, (j) => assert.ok(j.errors.coverLetter), job.plain);
  await err({ resumeSource: 'upload', additionalInformation: 'x'.repeat(2001) }, (j) => assert.ok(j.errors.additionalInformation), job.plain);
  await err({ resumeSource: 'upload', extra: { documentLabels: 'stray label' } }, (j) => assert.ok(j.errors.documents), job.plain);

  const exe = await apply('s3', job.plain, { resumeSource: 'upload', docs: [{ label: 'Other', blob: new Blob([Buffer.from('MZ..')]), name: 'virus.exe' }] });
  assert.equal(exe.status, 400); assert.equal(exe.json.code, 'FILE_TYPE');
  const fake = await apply('s3', job.plain, { resumeSource: 'upload', docs: [{ label: 'Other', blob: new Blob([Buffer.from('not really a pdf')]), name: 'fake.pdf' }] });
  assert.equal(fake.status, 400); assert.equal(fake.json.code, 'FILE_CONTENT');
  const big = await apply('s3', job.plain, { resumeSource: 'upload', docs: [{ label: 'Other', blob: pdfBlob('x'.repeat(5.5 * 1024 * 1024)), name: 'big.pdf' }] });
  assert.equal(big.status, 400); assert.equal(big.json.code, 'FILE_TOO_LARGE');
  const many = await apply('s3', job.plain, { resumeSource: 'upload', docs: Array.from({ length: 9 }, (_, i) => ({ label: `D${i}` })) });
  assert.equal(many.status, 400); assert.equal(many.json.code, 'TOO_MANY_FILES');
  const stray = await apply('s3', job.plain, { resumeSource: 'upload', extra: {} });
  assert.equal(stray.status, 201, 'sanity: a valid request from this student still works'); // consumes s3's only application to job.plain

  assert.equal((await query('SELECT COUNT(*)::int n FROM applications WHERE student_id=$1', [ids.s3])).rows[0].n, 1, 'only the valid one was saved');
  assert.equal(appFileCount() - filesBefore, 1, 'only the valid application left a file (its resume)');
  assert.equal((await apply('s3', 'abc', { resumeSource: 'upload' })).status, 400);
});

test('duplicate applications are refused and leave no files behind', async () => {
  const before = appFileCount();
  const r = await apply('s1', job.main, { resumeSource: 'upload', coverLetter: 'again', docs: [{ label: 'School endorsement letter' }] });
  assert.equal(r.status, 409); assert.equal(r.json.code, 'DUPLICATE_APPLICATION');
  assert.equal(r.json.errors.reference, ids.refMain);
  assert.equal((await query('SELECT COUNT(*)::int n FROM applications WHERE student_id=$1 AND job_posting_id=$2', [ids.s1, job.main])).rows[0].n, 1);
  assert.equal(appFileCount(), before, 'files from the rejected attempt were removed');
});

test('three simultaneous submissions from one student produce exactly one application', async () => {
  const before = appFileCount();
  const results = await Promise.all([1, 2, 3].map(() => apply('s4', job.race, { resumeSource: 'upload' })));
  const codes = results.map((r) => r.status).sort();
  assert.deepEqual(codes, [201, 409, 409]);
  assert.equal((await query('SELECT COUNT(*)::int n FROM applications WHERE student_id=$1 AND job_posting_id=$2', [ids.s4, job.race])).rows[0].n, 1);
  assert.equal(appFileCount() - before, 1, 'only the winning request kept its file');
});

test('closed, expired, draft, scheduled, hidden and missing postings cannot receive applications', async () => {
  for (const [name, id, status, code] of [['closed', job.closed, 409, 'POSTING_CLOSED'], ['expired', job.expired, 409, 'POSTING_CLOSED'],
    ['draft', job.draft, 404, 'NOT_FOUND'], ['scheduled', job.scheduled, 404, 'NOT_FOUND'], ['inactive employer', job.hidden, 404, 'NOT_FOUND'], ['missing', 99999999, 404, 'NOT_FOUND']]) {
    const before = appFileCount();
    const r = await apply('s5', id, { resumeSource: 'upload' });
    assert.equal(r.status, status, name); assert.equal(r.json.code, code, name);
    assert.equal(appFileCount(), before, `${name}: no file kept`);
  }
  assert.equal((await query('SELECT COUNT(*)::int n FROM applications WHERE student_id=$1', [ids.s5])).rows[0].n, 0);
});

test('only students can apply', async () => {
  assert.equal((await apply('emp', job.plain, { resumeSource: 'upload' })).status, 403);
  assert.equal((await apply('adm', job.plain, { resumeSource: 'upload' })).status, 403);
  const f = new FormData(); f.append('jobPostingId', String(job.plain));
  assert.equal((await srv.api('/applications', { form: f })).status, 401);
});

test('job details tell the student about their application', async () => {
  const mine = (await srv.api(`/jobs/${job.main}`, { method: 'GET', cookies: jar.s1 })).json.job.application;
  assert.equal(mine.reference, ids.refMain);
  assert.equal(mine.status, 'pending');
  assert.equal(mine.resubmissionAllowed, false);
  assert.equal((await srv.api(`/jobs/${job.main}`, { method: 'GET', cookies: jar.s5 })).json.job.application, null);
});

test('file access: the student, the posting\'s employer and admins only', async () => {
  const docId = (await query('SELECT id FROM application_documents WHERE application_id=$1 ORDER BY id LIMIT 1', [ids.appMain])).rows[0].id;
  const get = (p, who) => srv.api(p, { method: 'GET', cookies: who ? jar[who] : '' });

  for (const who of ['s1', 'emp', 'adm']) {
    const r = await get(`/applications/${ids.appMain}/resume`, who);
    assert.equal(r.status, 200, `${who} resume`);
    assert.equal(r.headers.get('content-type'), 'application/pdf');
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    assert.match(r.headers.get('content-disposition'), /attachment/);
    assert.ok(r.buf.toString('latin1').startsWith('%PDF'));
    assert.equal((await get(`/applications/${ids.appMain}/documents/${docId}`, who)).status, 200, `${who} document`);
  }
  for (const who of ['s2', 's3', 'emp2']) {
    assert.equal((await get(`/applications/${ids.appMain}/resume`, who)).status, 404, `${who} resume`);
    assert.equal((await get(`/applications/${ids.appMain}/documents/${docId}`, who)).status, 404, `${who} document`);
  }
  assert.equal((await get(`/applications/${ids.appMain}/resume`)).status, 401);
  assert.equal((await get(`/applications/${ids.appMain}/documents/99999999`, 's1')).status, 404);
  assert.equal((await get(`/applications/${ids.appMain}/documents/abc`, 's1')).status, 404);
  const other = (await query('SELECT id FROM applications WHERE student_id=$1', [ids.s2])).rows[0].id;
  assert.equal((await get(`/applications/${other}/documents/${docId}`, 's2')).status, 404, 'a document id from a different application is not reachable');
  assert.equal((await get('/applications/abc/resume', 's1')).status, 404);
  assert.ok((await query(`SELECT 1 FROM activity_logs WHERE action='DOCUMENT_DOWNLOADED' AND user_id=$1`, [ids.emp])).rowCount >= 1, 'employer downloads are audited');
});

test('resubmission needs an administrator\'s permission, then refreshes the same application', async () => {
  const toggle = (who, body, id = ids.appMain) => srv.api(`/applications/${id}/resubmission`, { method: 'PATCH', cookies: jar[who], body });
  assert.equal((await toggle('s1', { allowed: true })).status, 403, 'students cannot grant themselves');
  assert.equal((await toggle('emp', { allowed: true })).status, 403);
  assert.equal((await toggle('adm', { allowed: 'yes' })).status, 400);
  assert.equal((await toggle('adm', { allowed: true }, 99999999)).status, 404);

  await query(`UPDATE applications SET application_status = 'rejected' WHERE id = $1`, [ids.appMain]);
  const oldFiles = [(await query('SELECT resume_path p FROM applications WHERE id=$1', [ids.appMain])).rows[0].p,
    ...(await query('SELECT document_path p FROM application_documents WHERE application_id=$1', [ids.appMain])).rows.map((r) => r.p)];

  assert.equal((await toggle('adm', { allowed: true })).status, 200);
  assert.equal((await srv.api(`/jobs/${job.main}`, { method: 'GET', cookies: jar.s1 })).json.job.application.resubmissionAllowed, true);

  const r = await apply('s1', job.main, { resumeSource: 'upload', coverLetter: 'Updated letter', docs: [{ label: 'School endorsement letter', name: 'new-endorsement.pdf' }] });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  assert.equal(r.json.application.resubmitted, true);
  assert.equal(r.json.application.reference, ids.refMain, 'same reference');
  assert.equal(r.json.application.id, ids.appMain);
  assert.deepEqual(r.json.application.documents.map((d) => d.name), ['new-endorsement.pdf']);

  const row = (await query('SELECT application_status, resubmission_allowed, cover_letter FROM applications WHERE id=$1', [ids.appMain])).rows[0];
  assert.deepEqual(row, { application_status: 'pending', resubmission_allowed: false, cover_letter: 'Updated letter' });
  const hist = (await query('SELECT previous_status, new_status, remarks FROM application_status_history WHERE application_id=$1 ORDER BY id', [ids.appMain])).rows;
  assert.deepEqual(hist.map((h) => [h.previous_status, h.new_status, h.remarks]), [[null, 'pending', 'Application submitted'], ['rejected', 'pending', 'Application resubmitted']]);
  for (const p of oldFiles) assert.equal(fs.existsSync(path.join(config.uploadDir, p)), false, `old file removed: ${p}`);
  assert.equal((await query('SELECT COUNT(*)::int n FROM applications WHERE student_id=$1 AND job_posting_id=$2', [ids.s1, job.main])).rows[0].n, 1);

  const again = await apply('s1', job.main, { resumeSource: 'upload', coverLetter: 'third', docs: [{ label: 'School endorsement letter' }] });
  assert.equal(again.status, 409, 'permission is single-use');
  assert.equal((await query(`SELECT 1 FROM activity_logs WHERE action='RESUBMISSION_CHANGED' AND user_id=$1`, [ids.adm])).rowCount, 1);
});

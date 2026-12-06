/* Phase 10: saved opportunities, the student document library (and attaching it to applications), public organization pages. */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pool } = require('../config/db');
const config = require('../config/env');
const { startServer, seedUser, pdfBlob, pngBlob, formWith, query } = require('./helpers');

const stamp = Date.now();
const email = (n) => `p10${n}${stamp}@test.example`;
const DOC_DIR = path.join(config.uploadDir, 'documents');
const APP_DIR = path.join(config.uploadDir, 'applications');
const count = (d) => fs.readdirSync(d).length;
let srv; const ids = {}; const job = {}; const jar = {};

async function addJob(employerId, key, o = {}) {
  const d = { status: 'open', openOffset: 0, deadlineOffset: 10, docs: [], type: 'internship', ...o };
  return (await query(
    `INSERT INTO job_postings (employer_id,title,opportunity_type,description,responsibilities,qualifications,educational_requirements,required_skills,
       required_documents,employment_type,work_location,opening_date,deadline,posting_status)
     VALUES ($1,$2,$7,'d','r','q','e',ARRAY['JS'],$3,$8,'CDO', CURRENT_DATE + $4::int, CURRENT_DATE + $5::int, $6) RETURNING id`,
    [employerId, `P10 ${stamp} ${key}`, d.docs, d.openOffset, d.deadlineOffset, d.status, d.type, d.type === 'job' ? 'full_time' : 'internship']
  )).rows[0].id;
}

before(async () => {
  srv = await startServer(4110);
  ids.emp = await seedUser(email('emp'), 'employer', { org: `P10 ${stamp} Org` });
  ids.idle = await seedUser(email('idle'), 'employer', { org: `P10 ${stamp} Idle Org` });
  ids.gone = await seedUser(email('gone'), 'employer', { org: `P10 ${stamp} Gone Org` });
  ids.adm = await seedUser(email('adm'), 'admin');
  for (const n of ['s1', 's2', 's3']) ids[n] = await seedUser(email(n), 'student', { last: `Stud${n}` });

  job.open = await addJob(ids.emp, 'Open');
  job.open2 = await addJob(ids.emp, 'Open Two', { type: 'job' });
  job.closed = await addJob(ids.emp, 'Closed', { status: 'closed' });
  job.draft = await addJob(ids.emp, 'Draft', { status: 'draft' });
  job.scheduled = await addJob(ids.emp, 'Scheduled', { openOffset: 5, deadlineOffset: 20 });
  job.docs = await addJob(ids.emp, 'Needs docs', { docs: ['Resume', 'School endorsement letter'] });
  job.hidden = await addJob(ids.gone, 'Hidden');
  await query(`UPDATE users SET account_status = 'deactivated' WHERE id = $1`, [ids.gone]);

  for (const k of ['s1', 's2', 's3']) jar[k] = await srv.loginAs(email(k));
  jar.emp = await srv.loginAs(email('emp'));
  jar.adm = await srv.loginAs(email('adm'));
  assert.equal((await srv.api('/students/resume', { cookies: jar.s1, form: formWith(pdfBlob('profile resume'), 'cv.pdf') })).status, 201);
});

after(async () => {
  srv.stop();
  const paths = (await query(
    `SELECT a.resume_path p FROM applications a JOIN users u ON u.id = a.student_id WHERE u.email LIKE $1
     UNION ALL SELECT d.document_path FROM application_documents d JOIN applications a ON a.id = d.application_id JOIN users u ON u.id = a.student_id WHERE u.email LIKE $1
     UNION ALL SELECT document_path FROM student_documents sd JOIN users u ON u.id = sd.student_id WHERE u.email LIKE $1
     UNION ALL SELECT resume_path FROM student_profiles sp JOIN users u ON u.id = sp.user_id WHERE u.email LIKE $1`, [`p10%${stamp}@test.example`])).rows;
  for (const r of paths) if (r.p) fs.rmSync(path.join(config.uploadDir, r.p), { force: true });
  await query('DELETE FROM job_postings WHERE employer_id IN ($1,$2,$3)', [ids.emp, ids.idle, ids.gone]);
  await query('DELETE FROM users WHERE email LIKE $1', [`p10%${stamp}@test.example`]);
  await pool.end();
});

// ---------------------------------------------------------------- saved opportunities
test('saved opportunities: only students may use them, and anonymous visitors get 401', async () => {
  assert.equal((await srv.api('/students/saved', { method: 'GET' })).status, 401);
  assert.equal((await srv.api(`/students/saved/${job.open}`, { method: 'PUT' })).status, 401);
  for (const who of ['emp', 'adm']) {
    assert.equal((await srv.api('/students/saved', { method: 'GET', cookies: jar[who] })).status, 403);
    assert.equal((await srv.api(`/students/saved/${job.open}`, { method: 'PUT', cookies: jar[who] })).status, 403);
    assert.equal((await srv.api(`/students/saved/${job.open}`, { method: 'DELETE', cookies: jar[who] })).status, 403);
  }
});

test('saving is idempotent, unsaving is idempotent, and the count is exact', async () => {
  const a = await srv.api(`/students/saved/${job.open}`, { method: 'PUT', cookies: jar.s1 });
  assert.equal(a.status, 200); assert.equal(a.json.saved, true); assert.equal(a.json.savedCount, 1);
  const b = await srv.api(`/students/saved/${job.open}`, { method: 'PUT', cookies: jar.s1 });
  assert.equal(b.json.savedCount, 1, 'saving twice must not create a second row');
  assert.equal((await query('SELECT COUNT(*)::int n FROM saved_jobs WHERE student_id = $1', [ids.s1])).rows[0].n, 1);
  await srv.api(`/students/saved/${job.open2}`, { method: 'PUT', cookies: jar.s1 });
  const del = await srv.api(`/students/saved/${job.open2}`, { method: 'DELETE', cookies: jar.s1 });
  assert.equal(del.json.saved, false); assert.equal(del.json.savedCount, 1);
  const again = await srv.api(`/students/saved/${job.open2}`, { method: 'DELETE', cookies: jar.s1 });
  assert.equal(again.status, 200); assert.equal(again.json.savedCount, 1);
});

test('only postings the public can see may be saved', async () => {
  for (const id of [job.draft, job.scheduled, job.hidden, '999999999', 'abc', '1;DROP TABLE users']) {
    const r = await srv.api(`/students/saved/${encodeURIComponent(id)}`, { method: 'PUT', cookies: jar.s1 });
    assert.equal(r.status, 404, `saving ${id} must be refused`);
  }
  assert.equal((await query('SELECT COUNT(*)::int n FROM saved_jobs WHERE student_id = $1', [ids.s1])).rows[0].n, 1);
});

test('the saved list is private per student, newest first, filterable and paginated', async () => {
  // A posting closed after saving stays in the list so the student sees what happened.
  await srv.api(`/students/saved/${job.docs}`, { method: 'PUT', cookies: jar.s2 });
  await srv.api(`/students/saved/${job.open}`, { method: 'PUT', cookies: jar.s2 });
  await query(`UPDATE job_postings SET posting_status = 'closed' WHERE id = $1`, [job.docs]);

  const all = await srv.api('/students/saved', { method: 'GET', cookies: jar.s2 });
  assert.equal(all.status, 200);
  assert.deepEqual(all.json.jobs.map((j) => String(j.id)), [String(job.open), String(job.docs)], 'newest save first');
  assert.ok(all.json.jobs.every((j) => j.saved === true && j.savedAt));
  const open = await srv.api('/students/saved?status=open', { method: 'GET', cookies: jar.s2 });
  assert.deepEqual(open.json.jobs.map((j) => String(j.id)), [String(job.open)]);
  const closed = await srv.api('/students/saved?status=closed', { method: 'GET', cookies: jar.s2 });
  assert.deepEqual(closed.json.jobs.map((j) => String(j.id)), [String(job.docs)]);
  const paged = await srv.api('/students/saved?limit=1&page=2', { method: 'GET', cookies: jar.s2 });
  assert.equal(paged.json.jobs.length, 1); assert.equal(paged.json.pagination.total, 2); assert.equal(paged.json.pagination.totalPages, 2);
  assert.equal((await srv.api('/students/saved?status=weird', { method: 'GET', cookies: jar.s2 })).status, 400);
  // Student 3 sees nothing of student 1 or 2.
  assert.equal((await srv.api('/students/saved', { method: 'GET', cookies: jar.s3 })).json.jobs.length, 0);
});

test('a posting that is removed or whose employer is deactivated disappears from the saved list', async () => {
  await srv.api(`/students/saved/${job.open2}`, { method: 'PUT', cookies: jar.s3 });
  assert.equal((await srv.api('/students/saved', { method: 'GET', cookies: jar.s3 })).json.jobs.length, 1);
  await query(`UPDATE job_postings SET removed_at = NOW() WHERE id = $1`, [job.open2]);
  const r = await srv.api('/students/saved', { method: 'GET', cookies: jar.s3 });
  assert.equal(r.json.jobs.length, 0);
  assert.equal(r.json.pagination.total, 0);
  await query(`UPDATE job_postings SET removed_at = NULL WHERE id = $1`, [job.open2]);
  assert.equal((await srv.api('/students/saved', { method: 'GET', cookies: jar.s3 })).json.jobs.length, 1, 'restoring brings it back');
  await srv.api(`/students/saved/${job.open2}`, { method: 'DELETE', cookies: jar.s3 });
});

test('the saved flag is sent to students only, in listings, details and the dashboard', async () => {
  const anon = await srv.api(`/jobs?q=${encodeURIComponent(`P10 ${stamp}`)}`, { method: 'GET' });
  assert.ok(anon.json.jobs.length >= 1);
  assert.ok(anon.json.jobs.every((j) => !('saved' in j)), 'visitors get no saved flag');
  assert.equal('saved' in (await srv.api(`/jobs/${job.open}`, { method: 'GET' })).json.job, false);
  assert.equal('saved' in (await srv.api(`/jobs?q=${encodeURIComponent(`P10 ${stamp}`)}`, { method: 'GET', cookies: jar.emp })).json.jobs[0], false);

  const mine = await srv.api(`/jobs?q=${encodeURIComponent(`P10 ${stamp} Open`)}&limit=50`, { method: 'GET', cookies: jar.s1 });
  assert.equal(mine.json.jobs.find((j) => String(j.id) === String(job.open)).saved, true);
  assert.equal(mine.json.jobs.find((j) => String(j.id) === String(job.open2)).saved, false);
  assert.equal((await srv.api(`/jobs/${job.open}`, { method: 'GET', cookies: jar.s1 })).json.job.saved, true);
  assert.equal((await srv.api(`/jobs/${job.open2}`, { method: 'GET', cookies: jar.s1 })).json.job.saved, false);
  assert.equal((await srv.api(`/jobs/${job.open}`, { method: 'GET', cookies: jar.s3 })).json.job.saved, false, 'another student has not saved it');

  const dash = (await srv.api('/students/dashboard', { method: 'GET', cookies: jar.s1 })).json;
  assert.equal(dash.stats.savedJobs, 1);
  assert.ok([...dash.recentlyPosted, ...dash.upcomingDeadlines, ...dash.recommended].every((j) => typeof j.saved === 'boolean'));
});

test('a student can save at most 200 opportunities', async () => {
  const s = await seedUser(email('cap'), 'student');
  const cookies = await srv.loginAs(email('cap'));
  await query(
    `INSERT INTO job_postings (employer_id,title,opportunity_type,description,employment_type,work_location,deadline,posting_status)
     SELECT $1, 'P10 cap ' || g, 'job', 'd', 'full_time', 'CDO', CURRENT_DATE + 10, 'open' FROM generate_series(1,201) g`, [ids.emp]);
  const rows = (await query(`SELECT id FROM job_postings WHERE employer_id = $1 AND title LIKE 'P10 cap %' ORDER BY id`, [ids.emp])).rows;
  await query('INSERT INTO saved_jobs (student_id, job_posting_id) SELECT $1, id FROM job_postings WHERE employer_id = $2 AND title LIKE \'P10 cap %\' ORDER BY id LIMIT 200', [s, ids.emp]);
  const over = await srv.api(`/students/saved/${rows[200].id}`, { method: 'PUT', cookies });
  assert.equal(over.status, 409); assert.equal(over.json.code, 'SAVED_LIMIT');
  // Already-saved postings can still be "saved" again without error, and unsaving frees a slot.
  assert.equal((await srv.api(`/students/saved/${rows[0].id}`, { method: 'PUT', cookies })).status, 200);
  await srv.api(`/students/saved/${rows[0].id}`, { method: 'DELETE', cookies });
  assert.equal((await srv.api(`/students/saved/${rows[200].id}`, { method: 'PUT', cookies })).status, 200);
});

// ---------------------------------------------------------------- document library
test('document library: students only', async () => {
  assert.equal((await srv.api('/students/documents', { method: 'GET' })).status, 401);
  for (const who of ['emp', 'adm']) {
    assert.equal((await srv.api('/students/documents', { method: 'GET', cookies: jar[who] })).status, 403);
    const f = formWith(pdfBlob('x'), 'x.pdf'); f.append('label', 'Nope');
    assert.equal((await srv.api('/students/documents', { cookies: jar[who], form: f })).status, 403);
  }
});

test('adding, listing, downloading and deleting a library document', async () => {
  const before = count(DOC_DIR);
  const f = formWith(pdfBlob('endorsement body'), 'letter.pdf'); f.append('label', '  School <b>endorsement</b> letter ');
  const add = await srv.api('/students/documents', { cookies: jar.s1, form: f });
  assert.equal(add.status, 201);
  assert.equal(add.json.document.label, 'School endorsement letter', 'label is cleaned of markup and whitespace');
  assert.equal(add.json.document.name, 'letter.pdf');
  assert.equal(count(DOC_DIR), before + 1);
  ids.doc = add.json.document.id;

  const list = await srv.api('/students/documents', { method: 'GET', cookies: jar.s1 });
  assert.equal(list.json.documents.length, 1); assert.equal(list.json.limit, 20);
  assert.ok(!JSON.stringify(list.json).includes('documents/'), 'the stored path is never exposed');

  const dl = await srv.api(`/students/documents/${ids.doc}/download`, { method: 'GET', cookies: jar.s1 });
  assert.equal(dl.status, 200);
  assert.match(dl.buf.toString('latin1'), /endorsement body/);
  assert.equal(dl.headers.get('x-content-type-options'), 'nosniff');
  assert.match(dl.headers.get('cache-control'), /no-store/);

  // Nobody else can read or delete it, and the answer is the same as for a document that does not exist.
  for (const who of ['s2', 's3']) {
    assert.equal((await srv.api(`/students/documents/${ids.doc}/download`, { method: 'GET', cookies: jar[who] })).status, 404);
    assert.equal((await srv.api(`/students/documents/${ids.doc}`, { method: 'DELETE', cookies: jar[who] })).status, 404);
  }
  assert.equal((await srv.api(`/students/documents/${ids.doc}/download`, { method: 'GET', cookies: jar.emp })).status, 403);
  assert.equal((await srv.api('/students/documents/abc/download', { method: 'GET', cookies: jar.s1 })).status, 404);
  assert.equal((await srv.api('/students/documents/999999999', { method: 'DELETE', cookies: jar.s1 })).status, 404);

  const del = await srv.api(`/students/documents/${ids.doc}`, { method: 'DELETE', cookies: jar.s1 });
  assert.equal(del.status, 200);
  assert.equal(count(DOC_DIR), before, 'the file is removed from disk');
  assert.equal((await srv.api('/students/documents', { method: 'GET', cookies: jar.s1 })).json.documents.length, 0);
  const log = (await query(`SELECT action FROM activity_logs WHERE user_id = $1 AND action LIKE 'LIBRARY_DOCUMENT_%'`, [ids.s1])).rows.map((r) => r.action).sort();
  assert.deepEqual(log, ['LIBRARY_DOCUMENT_ADDED', 'LIBRARY_DOCUMENT_DELETED']);
});

test('invalid library uploads are rejected and leave no file behind', async () => {
  const before = count(DOC_DIR);
  const noLabel = formWith(pdfBlob('a'), 'a.pdf');
  const r1 = await srv.api('/students/documents', { cookies: jar.s1, form: noLabel });
  assert.equal(r1.status, 400); assert.equal(r1.json.code, 'VALIDATION_ERROR'); assert.ok(r1.json.errors.label);

  const shortLabel = formWith(pdfBlob('a'), 'a.pdf'); shortLabel.append('label', 'x');
  assert.equal((await srv.api('/students/documents', { cookies: jar.s1, form: shortLabel })).status, 400);
  const longLabel = formWith(pdfBlob('a'), 'a.pdf'); longLabel.append('label', 'y'.repeat(101));
  assert.equal((await srv.api('/students/documents', { cookies: jar.s1, form: longLabel })).status, 400);

  const exe = formWith(new Blob([Buffer.from('MZ')]), 'virus.exe'); exe.append('label', 'Bad');
  assert.equal((await srv.api('/students/documents', { cookies: jar.s1, form: exe })).json.code, 'FILE_TYPE');
  const fake = formWith(new Blob([Buffer.from('not really a pdf')]), 'fake.pdf'); fake.append('label', 'Fake');
  assert.equal((await srv.api('/students/documents', { cookies: jar.s1, form: fake })).json.code, 'FILE_CONTENT');
  const big = formWith(pdfBlob('x'.repeat(5 * 1024 * 1024 + 10)), 'big.pdf'); big.append('label', 'Big');
  assert.equal((await srv.api('/students/documents', { cookies: jar.s1, form: big })).json.code, 'FILE_TOO_LARGE');
  const none = new FormData(); none.append('label', 'Missing file');
  assert.equal((await srv.api('/students/documents', { cookies: jar.s1, form: none })).json.code, 'NO_FILE');
  assert.equal(count(DOC_DIR), before, 'rejected uploads must not stay on disk');
  assert.equal((await srv.api('/students/documents', { method: 'GET', cookies: jar.s1 })).json.documents.length, 0);
});

test('the library holds at most 20 documents', async () => {
  const s = await seedUser(email('full'), 'student');
  const cookies = await srv.loginAs(email('full'));
  await query(`INSERT INTO student_documents (student_id,label,original_name,document_path,size_bytes) SELECT $1,'Doc '||g,'d.pdf','documents/none-'||g||'.pdf',1 FROM generate_series(1,20) g`, [s]);
  const before = count(DOC_DIR);
  const f = formWith(pdfBlob('one more'), 'more.pdf'); f.append('label', 'One more');
  const r = await srv.api('/students/documents', { cookies, form: f });
  assert.equal(r.status, 409); assert.equal(r.json.code, 'LIBRARY_FULL');
  assert.equal(count(DOC_DIR), before, 'the refused upload is deleted');
});

// ---------------------------------------------------------------- applications using the library
async function addLibraryDoc(who, label, body = label) {
  const f = formWith(pdfBlob(body), `${label.replace(/\W+/g, '-')}.pdf`); f.append('label', label);
  const r = await srv.api('/students/documents', { cookies: jar[who], form: f });
  assert.equal(r.status, 201);
  return r.json.document.id;
}
function apply(who, jobId, o = {}) {
  const f = new FormData();
  f.append('jobPostingId', String(jobId)); f.append('resumeSource', 'profile');
  for (const d of o.docs || []) { f.append('documentLabels', d.label); f.append('documents', pdfBlob(d.label), `${d.label}.pdf`); }
  for (const id of o.library || []) f.append('libraryDocumentIds', String(id));
  return srv.api('/applications', { cookies: jar[who], form: f });
}

test('a library document satisfies a required document, is copied, and survives deletion of the original', async () => {
  const docId = await addLibraryDoc('s1', 'School endorsement letter', 'library-letter-body');
  const open = await addJob(ids.emp, 'Docs open', { docs: ['Resume', 'School endorsement letter'] });
  const miss = await apply('s1', open, {});
  assert.equal(miss.status, 400);
  assert.match(miss.json.errors.documents, /School endorsement letter/);
  const appFiles = count(APP_DIR);
  const ok = await apply('s1', open, { library: [docId] });
  assert.equal(ok.status, 201, JSON.stringify(ok.json));
  assert.equal(ok.json.application.documents.length, 1);
  assert.equal(ok.json.application.documents[0].type, 'School endorsement letter');
  assert.equal(count(APP_DIR), appFiles + 2, 'the resume copy and the library copy are both stored separately');

  const appId = ok.json.application.id; const docRow = ok.json.application.documents[0].id;
  await srv.api(`/students/documents/${docId}`, { method: 'DELETE', cookies: jar.s1 });
  const afterDelete = await srv.api(`/applications/${appId}/documents/${docRow}`, { method: 'GET', cookies: jar.emp });
  assert.equal(afterDelete.status, 200);
  assert.match(afterDelete.buf.toString('latin1'), /library-letter-body/, 'the employer still gets the submitted copy');
});

test('library documents count toward the 8-document limit and are validated', async () => {
  const open = await addJob(ids.emp, 'Docs limit');
  assert.equal((await srv.api('/students/resume', { cookies: jar.s2, form: formWith(pdfBlob('s2 resume'), 'cv.pdf') })).status, 201);
  const own = await addLibraryDoc('s2', 'Transcript of records');
  const foreign = await addLibraryDoc('s3', 'Someone elses document');
  const before = count(APP_DIR);

  const stranger = await apply('s2', open, { library: [foreign] });
  assert.equal(stranger.status, 400); assert.match(stranger.json.errors.documents, /no longer exists/);
  assert.equal((await apply('s2', open, { library: ['abc'] })).status, 400);
  assert.equal((await apply('s2', open, { library: ['999999999'] })).status, 400);
  const tooMany = await apply('s2', open, { docs: Array.from({ length: 8 }, (_, i) => ({ label: `D${i}` })), library: [own] });
  assert.equal(tooMany.status, 400); assert.match(tooMany.json.errors.documents, /at most 8/);
  assert.equal(count(APP_DIR), before, 'failed submissions leave no files, including copies from the library');
  assert.equal((await query('SELECT COUNT(*)::int n FROM applications WHERE student_id = $1', [ids.s2])).rows[0].n, 0);

  const dup = await apply('s2', open, { library: [own, own] });
  assert.equal(dup.status, 201); assert.equal(dup.json.application.documents.length, 1, 'the same id twice is attached once');
});

// ---------------------------------------------------------------- organizations
test('organization directory is public, searchable and hides inactive employers', async () => {
  const list = await srv.api(`/organizations?q=${encodeURIComponent(`P10 ${stamp}`)}`, { method: 'GET' });
  assert.equal(list.status, 200);
  const names = list.json.organizations.map((o) => o.name);
  assert.ok(names.includes(`P10 ${stamp} Org`) && names.includes(`P10 ${stamp} Idle Org`));
  assert.ok(!names.includes(`P10 ${stamp} Gone Org`), 'deactivated employers are not listed');
  const org = list.json.organizations.find((o) => o.name === `P10 ${stamp} Org`);
  assert.ok(org.openPostings >= 3);
  assert.equal(list.json.organizations.find((o) => o.name === `P10 ${stamp} Idle Org`).openPostings, 0);
  assert.ok(!JSON.stringify(list.json).match(/@test\.example|contactNumber|09171234567/), 'no contact details in the directory');

  const hiring = await srv.api(`/organizations?q=${encodeURIComponent(`P10 ${stamp}`)}&hasOpenings=true`, { method: 'GET' });
  assert.deepEqual(hiring.json.organizations.map((o) => o.name), [`P10 ${stamp} Org`]);
  const wild = await srv.api('/organizations?q=%25', { method: 'GET' });
  assert.equal(wild.json.organizations.length, 0, 'wildcards in the search are matched literally');
});

test('organization page lists only open public postings and no private contact details', async () => {
  const r = await srv.api(`/organizations/${ids.emp}`, { method: 'GET' });
  assert.equal(r.status, 200);
  assert.equal(r.json.organization.name, `P10 ${stamp} Org`);
  const titles = r.json.openings.map((j) => j.title);
  assert.ok(titles.includes(`P10 ${stamp} Open`) && titles.includes(`P10 ${stamp} Open Two`));
  for (const hidden of ['Closed', 'Draft', 'Scheduled']) assert.ok(!titles.includes(`P10 ${stamp} ${hidden}`), `${hidden} must not be listed`);
  assert.ok(!JSON.stringify(r.json).match(/@test\.example|09171234567/));
  assert.equal((await srv.api(`/organizations/${ids.idle}`, { method: 'GET' })).json.openings.length, 0);
  for (const id of [ids.gone, ids.adm, ids.s1, '999999999', 'abc']) assert.equal((await srv.api(`/organizations/${id}`, { method: 'GET' })).status, 404, `organization ${id}`);
});

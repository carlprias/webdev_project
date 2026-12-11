/* Notifications API, deadline reminders, and automatic/admin closing. */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pool } = require('../config/db');
const config = require('../config/env');
const { startServer, seedUser, pdfBlob, query } = require('./helpers');

const stamp = Date.now();
const email = (n) => `p8${n}${stamp}@test.example`;
let srv; const ids = {}; const job = {}; const jar = {};

async function addJob(employerId, key, o = {}) {
  const d = { status: 'open', type: 'job', openOffset: -5, deadlineOffset: 10, skills: ['Filing'], ...o };
  return (await query(
    `INSERT INTO job_postings (employer_id,title,opportunity_type,description,responsibilities,qualifications,educational_requirements,employment_type,work_location,required_skills,opening_date,deadline,posting_status)
     VALUES ($1,$2,$3,'plain text','tasks','quals','any course','full_time','CDO',$4, CURRENT_DATE + $5::int, CURRENT_DATE + $6::int, $7) RETURNING id`,
    [employerId, `P8 ${stamp} ${key}`, d.type, d.skills, d.openOffset, d.deadlineOffset, d.status])).rows[0].id;
}
const notes = async (userId) => (await query('SELECT * FROM notifications WHERE user_id = $1 ORDER BY id', [userId])).rows;
const get = (p, who) => srv.api(p, { method: 'GET', cookies: who ? jar[who] : '' });

function apply(server, cookies, jobId) {
  const f = new FormData();
  f.append('jobPostingId', String(jobId)); f.append('resumeSource', 'upload');
  f.append('resume', pdfBlob('resume'), 'cv.pdf');
  return server.api('/applications', { cookies, form: f });
}

before(async () => {
  srv = await startServer(4106);
  ids.emp = await seedUser(email('emp'), 'employer', { first: 'Erin', org: `P8 ${stamp} Org` });
  ids.adm = await seedUser(email('adm'), 'admin');
  ids.s1 = await seedUser(email('s1'), 'student', { first: 'Sam', last: 'One' });
  ids.s2 = await seedUser(email('s2'), 'student', { first: 'Tess', last: 'Two' });
  job.main = await addJob(ids.emp, 'Main');
  job.toClose = await addJob(ids.emp, 'ToClose');
  for (const k of ['emp', 'adm', 's1', 's2']) jar[k] = await srv.loginAs(email(k));
});

after(async () => {
  srv.stop();
  const paths = (await query(`SELECT a.resume_path p FROM applications a JOIN users u ON u.id=a.student_id WHERE u.email LIKE $1`, [`p8%${stamp}@test.example`])).rows;
  for (const r of paths) if (r.p) fs.rmSync(path.join(config.uploadDir, r.p), { force: true });
  await query('DELETE FROM job_postings WHERE employer_id IN (SELECT id FROM users WHERE email LIKE $1)', [`p8%${stamp}@test.example`]);
  await query('DELETE FROM users WHERE email LIKE $1', [`p8%${stamp}@test.example`]);
  await pool.end();
});

test('submitting an application notifies the student and the employer', async () => {
  const r = await apply(srv, jar.s1, job.main);
  assert.equal(r.status, 201, JSON.stringify(r.json));
  const { reference, id } = r.json.application;

  const [sn] = await notes(ids.s1);
  assert.equal(sn.notification_type, 'application_submitted');
  assert.equal(sn.title, 'Application submitted');
  assert.match(sn.message, new RegExp(`P8 ${stamp} Main.*${reference}`));
  assert.equal(sn.related_application_id, String(id)); assert.equal(sn.related_job_posting_id, String(job.main));
  assert.equal(sn.is_read, false);

  const [en] = await notes(ids.emp);
  assert.equal(en.notification_type, 'new_application');
  assert.match(en.message, new RegExp(`Sam One applied for P8 ${stamp} Main.*${reference}`));
  assert.equal(en.related_application_id, String(id));

  ids.app = id; ids.ref = reference;
});

test('status changes notify the student with the employer\'s remarks, and not the employer', async () => {
  const set = (status, remarks) => srv.api(`/applications/${ids.app}/status`, { method: 'PATCH', cookies: jar.emp, body: { status, remarks } });
  assert.equal((await set('shortlisted', 'Strong profile')).status, 200);
  assert.equal((await set('accepted')).status, 200);
  assert.equal((await set('rejected', 'Position filled')).status, 200);

  const mine = (await notes(ids.s1)).filter((n) => n.notification_type === 'application_status');
  assert.deepEqual(mine.map((n) => n.title), ['Application shortlisted', 'Application accepted', 'Application not selected']);
  assert.match(mine[0].message, /Employer remarks: Strong profile/);
  assert.doesNotMatch(mine[1].message, /Employer remarks/);
  assert.equal((await notes(ids.emp)).length, 1, "the employer is not notified about their own decisions (only the earlier new-application alert exists)");
});

test('an administrator allowing resubmission tells the student; revoking does not', async () => {
  const toggle = (allowed) => srv.api(`/applications/${ids.app}/resubmission`, { method: 'PATCH', cookies: jar.adm, body: { allowed } });
  assert.equal((await toggle(true)).status, 200);
  const n = (await notes(ids.s1)).filter((x) => x.notification_type === 'resubmission_allowed');
  assert.equal(n.length, 1);
  assert.match(n[0].message, new RegExp(ids.ref));
  assert.equal((await toggle(false)).status, 200);
  assert.equal((await notes(ids.s1)).filter((x) => x.notification_type === 'resubmission_allowed').length, 1, 'revoking sends nothing');
});

test('an administrator closing a posting tells its employer; the employer closing it themselves does not', async () => {
  const close = (id, who) => srv.api(`/jobs/${id}/status`, { method: 'PATCH', cookies: jar[who], body: { status: 'closed' } });
  assert.equal((await close(job.toClose, 'adm')).status, 200);
  const n = (await notes(ids.emp)).filter((x) => x.notification_type === 'posting_closed');
  assert.equal(n.length, 1);
  assert.equal(n[0].title, 'Posting closed by an administrator');
  assert.equal(n[0].related_job_posting_id, String(job.toClose));
  assert.equal((await srv.api(`/jobs/${job.toClose}/status`, { method: 'PATCH', cookies: jar.emp, body: { status: 'open' } })).status, 200);
  assert.equal((await close(job.toClose, 'emp')).status, 200);
  assert.equal((await notes(ids.emp)).filter((x) => x.notification_type === 'posting_closed').length, 1, 'own close sends nothing');
});

test('notifications API: own notifications only, newest first, unread filter, pagination and counts', async () => {
  const all = await get('/notifications?limit=50', 's1');
  assert.equal(all.status, 200);
  assert.equal(all.json.notifications.length, 5);                       // submitted + 3 status changes + resubmission
  assert.equal(all.json.unreadCount, 5);
  const first = all.json.notifications[0];
  for (const k of ['id', 'title', 'message', 'type', 'isRead', 'createdAt', 'relatedApplicationId', 'relatedApplicationReference', 'relatedJobPostingId', 'relatedJobTitle']) assert.ok(first[k] !== undefined, k);
  assert.equal(first.type, 'resubmission_allowed');
  assert.equal(first.relatedApplicationReference, ids.ref);
  assert.equal(first.relatedJobTitle, `P8 ${stamp} Main`);
  const times = all.json.notifications.map((n) => new Date(n.createdAt).getTime());
  assert.deepEqual([...times].sort((a, b) => b - a), times, 'newest first');

  assert.equal((await get('/notifications', 's2')).json.notifications.length, 0, 'other students see none of s1\'s');
  const page = await get('/notifications?limit=2&page=3', 's1');
  assert.equal(page.json.notifications.length, 1);
  assert.deepEqual(page.json.pagination, { page: 3, limit: 2, total: 5, totalPages: 3 });
  assert.equal((await get('/notifications/unread-count', 's1')).json.unreadCount, 5);
  assert.equal((await get('/notifications')).status, 401);
  assert.equal((await get('/notifications?limit=500', 's1')).json.pagination.limit, 50);
  const emp = await get('/notifications', 'emp');
  assert.ok(emp.json.notifications.some((n) => n.type === 'new_application'), 'employers have their own');
});

test('mark as read: own notifications only; idempotent; read-all affects only the caller', async () => {
  const list = (await get('/notifications?limit=50', 's1')).json.notifications;
  const id = list[0].id;
  const r = await srv.api(`/notifications/${id}/read`, { method: 'PATCH', cookies: jar.s1 });
  assert.equal(r.status, 200); assert.equal(r.json.unreadCount, 4);
  assert.equal((await srv.api(`/notifications/${id}/read`, { method: 'PATCH', cookies: jar.s1 })).json.unreadCount, 4, 'marking twice changes nothing');
  assert.equal((await srv.api(`/notifications/${id}/read`, { method: 'PATCH', cookies: jar.s2 })).status, 404, "someone else's notification does not exist for you");
  assert.equal((await srv.api(`/notifications/${id}/read`, { method: 'PATCH', cookies: jar.emp })).status, 404);
  assert.equal((await srv.api('/notifications/abc/read', { method: 'PATCH', cookies: jar.s1 })).status, 404);
  assert.equal((await srv.api('/notifications/99999999/read', { method: 'PATCH', cookies: jar.s1 })).status, 404);
  assert.equal((await srv.api(`/notifications/${id}/read`, { method: 'PATCH' })).status, 401);

  const unread = await get('/notifications?unread=true&limit=50', 's1');
  assert.equal(unread.json.notifications.length, 4);
  assert.ok(unread.json.notifications.every((n) => !n.isRead));

  const empBefore = (await get('/notifications/unread-count', 'emp')).json.unreadCount;
  const all = await srv.api('/notifications/read-all', { method: 'PATCH', cookies: jar.s1 });
  assert.equal(all.status, 200); assert.equal(all.json.updated, 4); assert.equal(all.json.unreadCount, 0);
  assert.equal((await get('/notifications/unread-count', 's1')).json.unreadCount, 0);
  assert.equal((await get('/notifications/unread-count', 'emp')).json.unreadCount, empBefore, "another user's notifications are untouched");
  assert.equal((await get('/notifications?unread=true', 's1')).json.notifications.length, 0);
  assert.equal((await srv.api('/notifications/read-all', { method: 'PATCH', cookies: jar.s1 })).json.updated, 0);
});

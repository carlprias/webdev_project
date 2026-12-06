/*
 * Tests that run the background jobs or change system-wide settings. They touch data every user shares, so they live in
 * their own folder and run after the parallel suite, one file at a time.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { pool } = require('../../config/db');
const config = require('../../config/env');
const emailService = require('../../services/emailService');
const { closeExpiredPostings } = require('../../jobs/autoCloseJob');
const { sendDeadlineReminders } = require('../../jobs/deadlineReminderJob');
const { startServer, seedUser, query } = require('../helpers');

const stamp = Date.now();
const email = (n) => `p9s${n}${stamp}@test.example`;
const SKILL = `ZQ${stamp}`;
let srv; const ids = {}; const job = {}; const jar = {};

// capture the emails the in-process jobs would send
const captured = [];
for (const fn of ['sendDeadlineReminderEmail', 'sendPostingClosedEmail']) {
  emailService[fn] = async (to, d) => { captured.push({ fn, to, d }); return true; };
}

async function addJob(employerId, key, o = {}) {
  const d = { status: 'open', openOffset: -5, deadlineOffset: 10, skills: ['Filing'], ...o };
  return (await query(
    `INSERT INTO job_postings (employer_id,title,opportunity_type,description,responsibilities,qualifications,educational_requirements,employment_type,work_location,required_skills,opening_date,deadline,posting_status)
     VALUES ($1,$2,'job','plain text','tasks','quals','any course','full_time','CDO',$3, CURRENT_DATE + $4::int, CURRENT_DATE + $5::int, $6) RETURNING id`,
    [employerId, `P9S ${stamp} ${key}`, d.skills, d.openOffset, d.deadlineOffset, d.status])).rows[0].id;
}
const notes = async (userId, type) => (await query('SELECT * FROM notifications WHERE user_id=$1 AND ($2::text IS NULL OR notification_type=$2) ORDER BY id', [userId, type || null])).rows;
const get = (p, who) => srv.api(p, { method: 'GET', cookies: who ? jar[who] : '' });
const send = (method, p, who, body) => srv.api(method === 'GET' ? p : p, { method, cookies: who ? jar[who] : '', body });
const setSettings = (body) => send('PUT', '/admin/settings', 'adm', body);

before(async () => {
  srv = await startServer(4109);
  ids.adm = await seedUser(email('adm'), 'admin', { first: 'Ada', last: 'Sys' });
  ids.eR = await seedUser(email('er'), 'employer', { first: 'Rae', org: `P9S ${stamp} Remind` });
  ids.eX = await seedUser(email('ex'), 'employer', { org: `P9S ${stamp} Inactive` });
  jar.adm = await srv.loginAs(email('adm'));
  await query(`DELETE FROM system_settings WHERE key IN ('registration_enabled','deadline_reminders_enabled')`);
});

after(async () => {
  srv.stop();
  await query(`DELETE FROM system_settings WHERE key IN ('registration_enabled','deadline_reminders_enabled')`);
  await query('DELETE FROM job_postings WHERE employer_id IN (SELECT id FROM users WHERE email LIKE $1)', [`p9s%${stamp}@test.example`]);
  await query('DELETE FROM users WHERE email LIKE $1', [`p9s%${stamp}@test.example`]);
  await pool.end();
});

test('auto-close persists "closed" for expired open postings only, and audits it', async () => {
  const mk = (title, off, status = 'open') => addJob(ids.eR, title, { openOffset: -30, deadlineOffset: off, status });
  const expired = await mk('Expired', -1); const today = await mk('Due Today', 0); const future = await mk('Future', 5);
  const draft = (await query(`INSERT INTO job_postings (employer_id,title,opportunity_type,posting_status,opening_date,deadline) VALUES ($1,$2,'job','draft',CURRENT_DATE - 30,CURRENT_DATE - 1) RETURNING id`, [ids.eR, `P9S ${stamp} OldDraft`])).rows[0].id;
  captured.length = 0;
  assert.ok((await closeExpiredPostings()) >= 1);
  const st = async (id) => (await query('SELECT posting_status FROM job_postings WHERE id=$1', [id])).rows[0].posting_status;
  assert.equal(await st(expired), 'closed');
  assert.equal(await st(today), 'open', 'a posting stays open through its deadline day');
  assert.equal(await st(future), 'open');
  assert.equal(await st(draft), 'draft', 'drafts are never auto-closed');
  assert.equal((await query(`SELECT 1 FROM activity_logs WHERE action='POSTING_AUTO_CLOSED' AND description LIKE $1`, [`%#${expired}%`])).rowCount, 1);

  // the employer is told once
  const n = (await notes(ids.eR, 'posting_closed')).filter((x) => x.related_job_posting_id === String(expired));
  assert.equal(n.length, 1);
  assert.equal(n[0].title, 'Posting closed automatically');
  const mails = captured.filter((c) => c.fn === 'sendPostingClosedEmail' && c.to === email('er') && c.d.jobId === expired);
  assert.equal(mails.length, 1); assert.equal(mails[0].d.reason, 'deadline');
  assert.equal(await closeExpiredPostings(), 0, 'idempotent');
  assert.equal((await notes(ids.eR, 'posting_closed')).filter((x) => x.related_job_posting_id === String(expired)).length, 1);
});

test('deadline reminders: only matching students who have not applied, for open postings closing within 3 days', async () => {
  for (const [k, first] of [['sa', 'Ana'], ['sb', 'Bo'], ['sc', 'Cy']]) ids[k] = await seedUser(email(k), 'student', { first });
  await query('UPDATE student_profiles SET skills = $2 WHERE user_id = $1', [ids.sa, [SKILL]]);
  await query('UPDATE student_profiles SET skills = $2 WHERE user_id = $1', [ids.sb, ['Unrelated']]);
  await query('UPDATE student_profiles SET skills = $2 WHERE user_id = $1', [ids.sc, [SKILL]]);
  const mk = (k, o) => addJob(ids.eR, k, { skills: [SKILL], ...o });
  job.r3 = await mk('R3', { deadlineOffset: 3 }); job.r1 = await mk('R1', { deadlineOffset: 1 }); job.r0 = await mk('R0', { deadlineOffset: 0 });
  job.r10 = await mk('R10', { deadlineOffset: 10 }); job.rClosed = await mk('RClosed', { deadlineOffset: 2, status: 'closed' });
  job.rSched = await mk('RSched', { openOffset: 1, deadlineOffset: 2 }); job.rDraft = await mk('RDraft', { deadlineOffset: 2, status: 'draft' });
  job.rGone = await addJob(ids.eX, 'RGone', { skills: [SKILL], deadlineOffset: 2 });
  await query(`UPDATE users SET account_status = 'deactivated' WHERE id = $1`, [ids.eX]);
  job.rRemoved = await mk('RRemoved', { deadlineOffset: 2 });
  await query(`UPDATE job_postings SET removed_at = NOW(), removal_reason = 'test' WHERE id = $1`, [job.rRemoved]);
  await query(`INSERT INTO applications (student_id, job_posting_id, application_reference, resume_path) VALUES ($1,$2,$3,'applications/none.pdf')`, [ids.sc, job.r3, `P9S-${stamp}-C3`]);

  captured.length = 0;
  await sendDeadlineReminders();
  const title = (k) => `P9S ${stamp} ${k}`;
  const aMsgs = (await notes(ids.sa, 'deadline_reminder')).map((n) => n.message);
  assert.equal(aMsgs.length, 3, JSON.stringify(aMsgs));
  assert.ok(aMsgs.some((m) => m.startsWith(title('R3')) && m.includes('closes in 3 days')));
  assert.ok(aMsgs.some((m) => m.startsWith(title('R1')) && m.includes('closes tomorrow')));
  assert.ok(aMsgs.some((m) => m.startsWith(title('R0')) && m.includes('closes today')));
  assert.equal((await notes(ids.sb, 'deadline_reminder')).length, 0, 'a student whose profile does not match is not nagged');
  const cMsgs = (await notes(ids.sc, 'deadline_reminder')).map((n) => n.message);
  assert.equal(cMsgs.length, 2, 'no reminder for the posting sC already applied to');
  assert.ok(!cMsgs.some((m) => m.startsWith(title('R3'))));
  assert.equal(captured.filter((c) => c.to === email('sa')).length, 3);
  assert.equal(captured.filter((c) => c.to === email('sc')).length, 2);
  assert.deepEqual(captured.filter((c) => c.to === email('sa')).map((c) => c.d.daysLeft).sort(), [0, 1, 3]);
});

test('each reminder is sent once; the 1-day reminder follows the 3-day one; overlapping runs never double-send', async () => {
  const count = async (id) => (await query(`SELECT COUNT(*)::int n FROM notifications WHERE user_id=$1 AND notification_type='deadline_reminder'`, [id])).rows[0].n;
  const before = await count(ids.sa);
  await sendDeadlineReminders();
  assert.equal(await count(ids.sa), before, 'running again sends nothing new');

  await query('UPDATE job_postings SET deadline = CURRENT_DATE + 1 WHERE id = $1', [job.r3]); // a day passes
  captured.length = 0;
  await sendDeadlineReminders();
  assert.equal(await count(ids.sa), before + 1, 'the closer window triggers one more reminder');
  assert.equal(captured.filter((c) => c.to === email('sa')).length, 1);
  await sendDeadlineReminders();
  assert.equal(await count(ids.sa), before + 1);
  assert.deepEqual((await query('SELECT days_before FROM deadline_reminders WHERE user_id=$1 AND job_posting_id=$2 ORDER BY 1', [ids.sa, job.r3])).rows.map((r) => r.days_before), [1, 3]);

  ids.sd = await seedUser(email('sd'), 'student', { first: 'Di' });
  await query('UPDATE student_profiles SET skills = $2 WHERE user_id = $1', [ids.sd, [SKILL]]);
  job.r2 = await addJob(ids.eR, 'R2', { skills: [SKILL], deadlineOffset: 2 });
  captured.length = 0;
  await Promise.all([sendDeadlineReminders(), sendDeadlineReminders(), sendDeadlineReminders()]);
  assert.equal((await notes(ids.sd, 'deadline_reminder')).filter((n) => n.related_job_posting_id === String(job.r2)).length, 1, 'exactly one notification');
  assert.equal(captured.filter((c) => c.to === email('sd') && c.d.jobId === job.r2).length, 1, 'exactly one email');
});

test('a removed posting never triggers reminders', async () => {
  assert.equal((await notes(ids.sa, 'deadline_reminder')).filter((n) => n.related_job_posting_id === String(job.rRemoved)).length, 0);
});

test('System Settings: editable switches plus a read-only view of the configuration, with no secrets', async () => {
  const r = await get('/admin/settings', 'adm');
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.settings, { registrationEnabled: true, deadlineRemindersEnabled: true });
  const rt = r.json.runtime;
  assert.equal(rt.otpExpiryMinutes, config.otpTtlMinutes);
  assert.equal(rt.autoCloseIntervalMinutes, 0, 'reports the running server: test servers have their schedulers switched off');
  assert.equal(rt.reminderIntervalMinutes, 0);
  assert.equal(typeof rt.emailConfigured, 'boolean');
  const text = JSON.stringify(r.json);
  for (const secret of [config.jwtSecret, config.otpPepper, config.databaseUrl, config.smtp.pass].filter(Boolean)) assert.equal(text.includes(secret), false, 'no secrets in the response');
  assert.equal((await srv.api('/settings/public', { method: 'GET' })).json.registrationEnabled, true);
});

test('settings are validated, and every real change is audited once', async () => {
  assert.equal((await setSettings({})).status, 400);
  assert.equal((await setSettings({ registrationEnabled: 'no' })).status, 400);
  assert.equal((await setSettings({ unknownSetting: true })).status, 400, 'unknown keys are not accepted');
  assert.equal((await setSettings({ deadlineRemindersEnabled: 1 })).status, 400);
  const logCount = async () => (await query(`SELECT COUNT(*)::int n FROM activity_logs WHERE action='SETTINGS_CHANGED' AND user_id=$1`, [ids.adm])).rows[0].n;
  const before = await logCount();
  assert.equal((await setSettings({ registrationEnabled: true })).status, 200);
  assert.equal(await logCount(), before, 'saving an unchanged value is not logged');
  assert.equal((await setSettings({ registrationEnabled: false })).json.settings.registrationEnabled, false);
  assert.equal(await logCount(), before + 1);
  assert.equal((await setSettings({ registrationEnabled: true })).status, 200);
});

test('closing registration blocks new sign-ups (with a clear message) but not existing users; reopening restores it', async () => {
  const body = (n) => ({ firstName: 'Zed', lastName: 'Closed', address: '1 Road', city: 'CDO', contactNumber: '09171234567', sex: 'male', gender: 'man', email: email(n), age: 20, password: 'Str0ng!Passw0rd', confirmPassword: 'Str0ng!Passw0rd' });
  await setSettings({ registrationEnabled: false });
  assert.equal((await srv.api('/settings/public', { method: 'GET' })).json.registrationEnabled, false);
  const blocked = await srv.api('/auth/register', { body: body('reg1') });
  assert.equal(blocked.status, 403); assert.equal(blocked.json.code, 'REGISTRATION_CLOSED');
  assert.match(blocked.json.message, /currently closed/);
  assert.equal((await query('SELECT 1 FROM users WHERE email=$1', [email('reg1')])).rowCount, 0, 'no account was created');
  assert.equal((await srv.loginAs(email('adm'))).length > 0, true, 'existing users can still sign in');
  await setSettings({ registrationEnabled: true });
  assert.equal((await srv.api('/auth/register', { body: body('reg2') })).status, 201, 'registration works again');
});

test('turning reminders off stops the job and the manual run; turning them on resumes it', async () => {
  ids.sE = await seedUser(email('se'), 'student', { first: 'Eli' });
  await query('UPDATE student_profiles SET skills = $2 WHERE user_id = $1', [ids.sE, [SKILL]]);
  job.rOff = await addJob(ids.eR, 'ROff', { skills: [SKILL], deadlineOffset: 2 });
  const mine = async () => (await notes(ids.sE, 'deadline_reminder')).filter((n) => n.related_job_posting_id === String(job.rOff)).length;

  await setSettings({ deadlineRemindersEnabled: false });
  assert.equal(await sendDeadlineReminders(), 0, 'the job does nothing while reminders are off');
  assert.equal(await mine(), 0);
  const manual = await send('POST', '/admin/maintenance/send-reminders', 'adm', {});
  assert.equal(manual.status, 409); assert.equal(manual.json.code, 'REMINDERS_DISABLED');

  await setSettings({ deadlineRemindersEnabled: true });
  captured.length = 0;
  assert.ok((await sendDeadlineReminders()) >= 1);
  assert.equal(await mine(), 1, 'and sends once it is back on');
});

test('maintenance actions run the jobs on demand, report counts, are audited, and show up as "last run"', async () => {
  const expired = await addJob(ids.eR, 'ManualExpired', { openOffset: -20, deadlineOffset: -1 });
  const r = await send('POST', '/admin/maintenance/close-expired', 'adm', {});
  assert.equal(r.status, 200);
  assert.ok(r.json.closed >= 1);
  assert.equal((await query('SELECT posting_status s FROM job_postings WHERE id=$1', [expired])).rows[0].s, 'closed');
  assert.equal((await send('POST', '/admin/maintenance/close-expired', 'adm', {})).json.closed, 0, 'nothing left to close');

  await query(`UPDATE student_profiles SET skills = $2 WHERE user_id = $1`, [ids.sE, [SKILL]]);
  const fresh = await addJob(ids.eR, 'ManualRemind', { skills: [SKILL], deadlineOffset: 1 });
  const rem = await send('POST', '/admin/maintenance/send-reminders', 'adm', {});
  assert.equal(rem.status, 200); assert.ok(rem.json.sent >= 1);
  assert.equal((await notes(ids.sE, 'deadline_reminder')).filter((n) => n.related_job_posting_id === String(fresh)).length, 1);

  const logs = (await query(`SELECT description FROM activity_logs WHERE action='MAINTENANCE_RUN' AND user_id=$1`, [ids.adm])).rows.map((l) => l.description);
  assert.ok(logs.some((d) => d.startsWith('Closed expired postings manually')));
  assert.ok(logs.some((d) => d.startsWith('Sent deadline reminders manually')));

  const ov = (await get('/admin/settings', 'adm')).json.lastRuns;
  assert.ok(ov.autoClose.at && ov.reminders.at, 'the settings page shows when each job last ran');
  assert.equal(ov.reminders.count >= 1, true);
});

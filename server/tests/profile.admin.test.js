/* Profiles, uploads, file access control, account settings, and admin user management. */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pool } = require('../config/db');
const config = require('../config/env');
const files = require('../services/fileService');
const { startServer, seedUser, PASSWORD, pdfBlob, pngBlob, formWith, query } = require('./helpers');

const stamp = Date.now();
const e = (n) => `p3${n}${stamp}@test.example`;
const emails = { s1: e('s1'), s2: e('s2'), emp: e('emp'), adm: e('adm'), adm2: e('adm2'), del: e('del') };
let srv; let ids = {}; let jar = {}; let accountDeleteStoredPaths = [];

before(async () => {
  srv = await startServer(4101);
  ids.s1 = await seedUser(emails.s1, 'student', { last: 'Alpha' });
  ids.s2 = await seedUser(emails.s2, 'student', { last: 'Beta' });
  ids.emp = await seedUser(emails.emp, 'employer', { org: 'Acme Campus Office' });
  ids.adm = await seedUser(emails.adm, 'admin');
  ids.adm2 = await seedUser(emails.adm2, 'admin');
  ids.del = await seedUser(emails.del, 'student');
  for (const k of ['s1', 's2', 'emp', 'adm']) jar[k] = await srv.loginAs(emails[k]);
});

after(async () => {
  srv.stop();
  const list = Object.values(emails);
  await query('DELETE FROM job_postings WHERE employer_id IN (SELECT id FROM users WHERE email LIKE $1)', [`p3%${stamp}@test.example`]);
  const files = (await query(`SELECT resume_path, profile_photo FROM student_profiles sp JOIN users u ON u.id = sp.user_id WHERE u.email LIKE $1`, [`p3%${stamp}@test.example`])).rows;
  const logos = (await query(`SELECT organization_logo FROM employer_profiles ep JOIN users u ON u.id = ep.user_id WHERE u.email LIKE $1`, [`p3%${stamp}@test.example`])).rows;
  const applicationFiles = (await query(
    `SELECT a.resume_path AS file_path FROM applications a JOIN users u ON u.id = a.student_id WHERE u.email LIKE $1
     UNION ALL SELECT d.document_path FROM application_documents d JOIN applications a ON a.id = d.application_id JOIN users u ON u.id = a.student_id WHERE u.email LIKE $1
     UNION ALL SELECT sd.document_path FROM student_documents sd JOIN users u ON u.id = sd.student_id WHERE u.email LIKE $1
     UNION ALL SELECT ea.organization_logo FROM employer_applications ea JOIN users u ON u.id = ea.user_id WHERE u.email LIKE $1`,
    [`p3%${stamp}@test.example`]
  )).rows;
  for (const p of [
    ...files.flatMap((r) => [r.resume_path, r.profile_photo]),
    ...logos.map((r) => r.organization_logo),
    ...applicationFiles.map((r) => r.file_path),
    ...accountDeleteStoredPaths,
  ]) {
    if (p) fs.rmSync(path.join(config.uploadDir, p), { force: true });
  }
  await query(`DELETE FROM users WHERE email LIKE $1`, [`p3%${stamp}@test.example`]);
  void list;
  await pool.end();
});

test('student profile: defaults, valid save with skill de-duplication, validation errors', async () => {
  const get = await srv.api('/students/profile', { method: 'GET', cookies: jar.s1 });
  assert.equal(get.status, 200);
  assert.deepEqual(get.json.profile.skills, []);

  const good = await srv.api('/students/profile', {
    method: 'PUT', cookies: jar.s1, body: {
      skills: ['JavaScript', 'javascript', ' SQL ', ''],
      educationalBackground: [{ institution: 'Campus University', degree: 'BS IT', fieldOfStudy: 'Software', startYear: 2022, endYear: 2026 }],
      workExperience: [{ company: 'Campus IT Office', position: 'Student Assistant', startDate: '2024-06-01', endDate: '', current: true, description: '<b>Helped</b> users' }],
      certifications: [{ name: 'Intro to Databases', issuer: 'Coursera', yearIssued: 2024 }],
    },
  });
  assert.equal(good.status, 200);
  assert.deepEqual(good.json.profile.skills, ['JavaScript', 'SQL']);
  assert.equal(good.json.profile.workExperience[0].description, 'Helped users', 'HTML stripped');
  assert.equal(good.json.profile.workExperience[0].endDate, null);

  const bad = await srv.api('/students/profile', {
    method: 'PUT', cookies: jar.s1, body: {
      skills: [], workExperience: [], certifications: [],
      educationalBackground: [{ institution: '', startYear: 2030, endYear: 2020 }, { institution: 'X', startYear: 2030, endYear: 2020 }],
    },
  });
  assert.equal(bad.status, 400);
  assert.ok(bad.json.errors['educationalBackground.0'] && bad.json.errors['educationalBackground.1']);

  const reread = await srv.api('/students/profile', { method: 'GET', cookies: jar.s1 });
  assert.equal(reread.json.profile.educationalBackground[0].institution, 'Campus University', 'failed save did not overwrite data');
});

test('uploads: valid resume/photo accepted; wrong type, fake content and oversize rejected', async () => {
  const ok = await srv.api('/students/resume', { cookies: jar.s1, form: formWith(pdfBlob(), 'cv.pdf') });
  assert.equal(ok.status, 201);
  assert.equal(ok.json.profile.hasResume, true);

  const exe = await srv.api('/students/resume', { cookies: jar.s1, form: formWith(new Blob([Buffer.from('MZ....')]), 'virus.exe') });
  assert.equal(exe.status, 400); assert.equal(exe.json.code, 'FILE_TYPE');

  const fake = await srv.api('/students/resume', { cookies: jar.s1, form: formWith(new Blob([Buffer.from('this is not a pdf')]), 'cv.pdf') });
  assert.equal(fake.status, 400); assert.equal(fake.json.code, 'FILE_CONTENT');

  const big = await srv.api('/students/resume', { cookies: jar.s1, form: formWith(pdfBlob('x'.repeat(5.5 * 1024 * 1024)), 'big.pdf') });
  assert.equal(big.status, 400); assert.equal(big.json.code, 'FILE_TOO_LARGE');

  const none = await srv.api('/students/resume', { cookies: jar.s1, form: new FormData() });
  assert.equal(none.status, 400);

  const photo = await srv.api('/students/photo', { cookies: jar.s1, form: formWith(pngBlob(), 'me.png') });
  assert.equal(photo.status, 201);
  assert.equal(photo.json.profile.hasPhoto, true);
  const adminUser = await srv.api(`/admin/users/${ids.s1}`, { method: 'GET', cookies: jar.adm });
  assert.equal(adminUser.json.user.hasPhoto, true);

  // replacing a resume removes the old file from disk
  const before = (await query('SELECT resume_path FROM student_profiles WHERE user_id=$1', [ids.s1])).rows[0].resume_path;
  await srv.api('/students/resume', { cookies: jar.s1, form: formWith(pdfBlob('v2'), 'cv2.pdf') });
  assert.equal(fs.existsSync(path.join(config.uploadDir, before)), false);
});

test('file access: owner and admin only; other student, employer and anonymous are refused', async () => {
  const own = await srv.api(`/files/resume/${ids.s1}`, { method: 'GET', cookies: jar.s1 });
  assert.equal(own.status, 200);
  assert.equal(own.headers.get('content-type'), 'application/pdf');
  assert.equal(own.headers.get('x-content-type-options'), 'nosniff');
  assert.match(own.headers.get('content-disposition'), /attachment/);
  assert.ok(own.buf.toString('latin1').startsWith('%PDF'));

  assert.equal((await srv.api(`/files/resume/${ids.s1}`, { method: 'GET', cookies: jar.s2 })).status, 403);
  assert.equal((await srv.api(`/files/resume/${ids.s1}`, { method: 'GET', cookies: jar.emp })).status, 403);
  assert.equal((await srv.api(`/files/resume/${ids.s1}`, { method: 'GET' })).status, 401);
  assert.equal((await srv.api(`/files/resume/${ids.s1}`, { method: 'GET', cookies: jar.adm })).status, 200);
  assert.equal((await srv.api(`/files/photo/${ids.s1}`, { method: 'GET', cookies: jar.s2 })).status, 403);
  assert.equal((await srv.api('/files/resume/..%2F..%2Fetc%2Fpasswd', { method: 'GET', cookies: jar.adm })).status, 404);
  assert.equal((await srv.api(`/files/resume/${ids.s2}`, { method: 'GET', cookies: jar.s2 })).status, 404, 'no resume uploaded');
});

test('role boundaries: students cannot use employer or admin endpoints and vice versa', async () => {
  assert.equal((await srv.api('/employer/profile', { method: 'GET', cookies: jar.s1 })).status, 403);
  assert.equal((await srv.api('/admin/users', { method: 'GET', cookies: jar.s1 })).status, 403);
  assert.equal((await srv.api('/admin/users', { method: 'GET', cookies: jar.emp })).status, 403);
  assert.equal((await srv.api('/students/profile', { method: 'GET', cookies: jar.emp })).status, 403);
  assert.equal((await srv.api('/admin/users', { method: 'GET' })).status, 401);
});

test('employer organization profile and logo', async () => {
  const get = await srv.api('/employer/profile', { method: 'GET', cookies: jar.emp });
  assert.equal(get.json.profile.organizationName, 'Acme Campus Office');
  const bad = await srv.api('/employer/profile', { method: 'PUT', cookies: jar.emp, body: { organizationName: '  ' } });
  assert.equal(bad.status, 400);
  const put = await srv.api('/employer/profile', { method: 'PUT', cookies: jar.emp, body: { organizationName: 'Acme Careers', organizationDescription: 'We hire <script>alert(1)</script>students', organizationAddress: '5 Main St', contactPerson: 'Ms. Reyes' } });
  assert.equal(put.status, 200);
  assert.equal(put.json.profile.organizationDescription, 'We hire alert(1)students');
  const logo = await srv.api('/employer/logo', { cookies: jar.emp, form: formWith(pngBlob(), 'logo.png') });
  assert.equal(logo.status, 201);
  const adminUser = await srv.api(`/admin/users/${ids.emp}`, { method: 'GET', cookies: jar.adm });
  assert.equal(adminUser.json.user.hasLogo, true);
  const adminLogo = await srv.api(`/admin/users/${ids.emp}/logo`, { method: 'GET', cookies: jar.adm });
  assert.equal(adminLogo.status, 200);
  assert.equal(adminLogo.headers.get('content-type'), 'image/png');

  const organizationLogo = (await query('SELECT organization_logo FROM employer_profiles WHERE user_id = $1', [ids.emp])).rows[0].organization_logo;
  await query(
    `INSERT INTO employer_applications
      (user_id, organization_name, contact_person, business_email, business_phone, organization_address, industry, organization_description, organization_logo, status)
     VALUES ($1, 'Pending Organization', 'Test Contact', 'pending@test.example', '09171234567', 'Test address', 'Technology', 'Test description', $2, 'pending')`,
    [ids.s1, organizationLogo]
  );
  const applicantDetail = await srv.api(`/admin/users/${ids.s1}`, { method: 'GET', cookies: jar.adm });
  assert.equal(applicantDetail.json.user.organizationName, 'Pending Organization');
  assert.equal(applicantDetail.json.user.hasLogo, true);
  const pendingLogo = await srv.api(`/admin/users/${ids.s1}/logo`, { method: 'GET', cookies: jar.adm });
  assert.equal(pendingLogo.status, 200, 'admins can view a logo uploaded with a pending employer application');
  assert.equal((await srv.api(`/admin/users/${ids.s1}/logo`, { method: 'GET', cookies: jar.s1 })).status, 403);
  assert.equal((await srv.api(`/files/logo/${ids.s1}`, { method: 'GET' })).status, 404, 'pending application logos are not exposed through the public logo endpoint');
  const view = await srv.api(`/files/logo/${ids.emp}`, { method: 'GET', cookies: jar.s2 });
  assert.equal(view.status, 200, 'signed-in students can see a logo');
  assert.equal(view.headers.get('content-type'), 'image/png');
  assert.equal((await srv.api(`/files/logo/${ids.emp}`, { method: 'GET' })).status, 200, 'logos are public branding');
});

test('account settings: personal info update and password change revokes other sessions only', async () => {
  const upd = await srv.api('/account/profile', { method: 'PUT', cookies: jar.s2, body: { firstName: 'Bea', lastName: 'Beta', middleName: '', address: '9 New Rd', city: 'CDO', contactNumber: '+639171112222', sex: 'female', age: 22, email: 'hacker@x.example', role: 'admin' } });
  assert.equal(upd.status, 200);
  assert.equal(upd.json.user.firstName, 'Bea');
  assert.equal(upd.json.user.email, emails.s2, 'email cannot be changed here');
  assert.equal(upd.json.user.role, 'student', 'role cannot be changed here');
  assert.equal((await srv.api('/account/profile', { method: 'PUT', cookies: jar.s2, body: { firstName: '' } })).status, 400);

  const second = await srv.loginAs(emails.s2); // a second session
  const wrong = await srv.api('/account/password', { method: 'PUT', cookies: jar.s2, body: { currentPassword: 'Nope!Nope1', newPassword: 'N3w!Passw0rd#x', confirmPassword: 'N3w!Passw0rd#x' } });
  assert.equal(wrong.status, 400);
  assert.ok(wrong.json.errors.currentPassword);
  const weak = await srv.api('/account/password', { method: 'PUT', cookies: jar.s2, body: { currentPassword: PASSWORD, newPassword: 'weak', confirmPassword: 'weak' } });
  assert.equal(weak.status, 400);
  const ok = await srv.api('/account/password', { method: 'PUT', cookies: jar.s2, body: { currentPassword: PASSWORD, newPassword: 'N3w!Passw0rd#x', confirmPassword: 'N3w!Passw0rd#x' } });
  assert.equal(ok.status, 200);
  assert.equal((await srv.api('/auth/me', { method: 'GET', cookies: jar.s2 })).status, 200, 'current session survives');
  assert.equal((await srv.api('/auth/me', { method: 'GET', cookies: second })).status, 401, 'other session revoked');
  assert.equal((await srv.api('/auth/login', { body: { email: emails.s2, password: 'N3w!Passw0rd#x' } })).status, 200);
});

test('admin: list, search, filter and paginate users', async () => {
  const all = await srv.api('/admin/users?limit=2', { method: 'GET', cookies: jar.adm });
  assert.equal(all.status, 200);
  assert.equal(all.json.users.length, 2);
  assert.ok(all.json.pagination.total >= 5);
  assert.equal(all.json.users[0].passwordHash, undefined);
  assert.equal(JSON.stringify(all.json).includes('password'), false, 'no password material in responses');

  const byRole = await srv.api(`/admin/users?role=employer&search=${stamp}`, { method: 'GET', cookies: jar.adm });
  assert.equal(byRole.json.users.length, 1);
  assert.equal(byRole.json.users[0].organizationName, 'Acme Careers');

  const byOrg = await srv.api('/admin/users?search=Acme%20Careers', { method: 'GET', cookies: jar.adm });
  assert.ok(byOrg.json.users.some((u) => u.email === emails.emp));

  const wild = await srv.api('/admin/users?search=%25', { method: 'GET', cookies: jar.adm });
  assert.equal(wild.json.users.length, 0, 'LIKE wildcards are matched literally');
  const sqli = await srv.api(`/admin/users?search=${encodeURIComponent("' OR '1'='1")}`, { method: 'GET', cookies: jar.adm });
  assert.equal(sqli.status, 200); assert.equal(sqli.json.users.length, 0);
  assert.equal((await srv.api('/admin/users?role=superuser', { method: 'GET', cookies: jar.adm })).status, 400);
});

test('admin: create employer account without a password, duplicates refused, input validated', async () => {
  const body = {
    firstName: 'Nina', lastName: 'Lopez', province: 'Misamis Oriental', city: 'CDO', barangay: 'Barangay 3',
    contactNumber: '09181234567', sex: 'female', dateOfBirth: `${new Date().getFullYear() - 33}-01-01`,
    age: 99, email: e('newemp'), role: 'employer', organizationName: 'Library Office',
  };
  const bad = await srv.api('/admin/users', { cookies: jar.adm, body: { ...body, organizationName: '' } });
  assert.equal(bad.status, 400); assert.ok(bad.json.errors.organizationName);
  const missingBirthDate = await srv.api('/admin/users', { cookies: jar.adm, body: { ...body, dateOfBirth: undefined } });
  assert.equal(missingBirthDate.status, 400); assert.ok(missingBirthDate.json.errors.dateOfBirth);
  const badRole = await srv.api('/admin/users', { cookies: jar.adm, body: { ...body, role: 'superuser' } });
  assert.equal(badRole.status, 400);
  const ok = await srv.api('/admin/users', { cookies: jar.adm, body });
  assert.equal(ok.status, 201);
  assert.equal(ok.json.user.role, 'employer');
  assert.equal(ok.json.user.age, 33);
  assert.equal(ok.json.user.organizationName, 'Library Office');
  const createdProfile = (await query('SELECT address, city, date_of_birth, age FROM users WHERE email = $1', [e('newemp')])).rows[0];
  assert.equal(createdProfile.address, 'Barangay 3, Misamis Oriental');
  assert.equal(createdProfile.city, 'CDO');
  assert.equal(String(createdProfile.date_of_birth).slice(0, 10), body.dateOfBirth);
  assert.equal(createdProfile.age, 33);
  assert.equal((await srv.api('/admin/users', { cookies: jar.adm, body })).status, 409);
  const student = await srv.api('/admin/users', { cookies: jar.adm, body: { ...body, email: e('newstudent'), role: 'student', organizationName: '' } });
  assert.equal(student.status, 201);
  assert.equal(student.json.user.role, 'student');
  assert.equal((await query('SELECT 1 FROM student_profiles WHERE user_id = $1', [student.json.user.id])).rowCount, 1);
  // The new user cannot sign in with any guessed password but can set one through forgot-password.
  assert.equal((await srv.api('/auth/login', { body: { email: e('newemp'), password: PASSWORD } })).status, 401);
  assert.equal((await srv.api('/auth/forgot-password', { body: { email: e('newemp') } })).status, 200);
  const reset = await srv.api('/auth/reset-password', { body: { email: e('newemp'), password: PASSWORD, confirmPassword: PASSWORD } });
  assert.equal(reset.status, 200);
  const jarNew = await srv.loginAs(e('newemp'));
  assert.equal((await srv.api('/auth/me', { method: 'GET', cookies: jarNew })).json.user.role, 'employer');
});

test('admin: edit user, deactivate revokes sessions and blocks login, reactivate restores', async () => {
  const dateOfBirth = `${new Date().getFullYear() - 26}-01-01`;
  const edit = await srv.api(`/admin/users/${ids.s1}`, { method: 'PUT', cookies: jar.adm, body: {
    firstName: 'Alicia', middleName: 'M', lastName: 'Alpha', province: 'Test Province', city: 'Testville',
    barangay: 'Test Barangay', contactNumber: '09171234567', sex: 'female', dateOfBirth,
  } });
  assert.equal(edit.status, 200); assert.equal(edit.json.user.firstName, 'Alicia');
  assert.equal(edit.json.user.dateOfBirth, dateOfBirth);
  assert.equal(edit.json.user.age, 26);
  const updatedAddress = (await query('SELECT address FROM users WHERE id = $1', [ids.s1])).rows[0].address;
  assert.equal(updatedAddress, 'Test Barangay, Test Province');

  const off = await srv.api(`/admin/users/${ids.s1}/status`, { method: 'PATCH', cookies: jar.adm, body: { status: 'deactivated' } });
  assert.equal(off.json.user.accountStatus, 'deactivated');
  assert.equal((await srv.api('/auth/me', { method: 'GET', cookies: jar.s1 })).status, 401, 'live session killed');
  const blocked = await srv.api('/auth/login', { body: { email: emails.s1, password: PASSWORD } });
  assert.equal(blocked.status, 403); assert.equal(blocked.json.code, 'ACCOUNT_DEACTIVATED');

  await srv.api(`/admin/users/${ids.s1}/status`, { method: 'PATCH', cookies: jar.adm, body: { status: 'suspended' } });
  assert.equal((await srv.api('/auth/login', { body: { email: emails.s1, password: PASSWORD } })).json.code, 'ACCOUNT_SUSPENDED');
  await srv.api(`/admin/users/${ids.s1}/status`, { method: 'PATCH', cookies: jar.adm, body: { status: 'active' } });
  jar.s1 = await srv.loginAs(emails.s1);
  assert.equal((await srv.api('/auth/me', { method: 'GET', cookies: jar.s1 })).status, 200);
  assert.equal((await srv.api(`/admin/users/${ids.s1}/status`, { method: 'PATCH', cookies: jar.adm, body: { status: 'bogus' } })).status, 400);
  assert.equal((await srv.api('/admin/users/999999999/status', { method: 'PATCH', cookies: jar.adm, body: { status: 'active' } })).status, 404);
});

test('admin: role assignment rules, self-protection, and employer-with-postings guard', async () => {
  const self = await srv.api(`/admin/users/${ids.adm}/role`, { method: 'PATCH', cookies: jar.adm, body: { role: 'student' } });
  assert.equal(self.status, 403);
  assert.equal((await srv.api(`/admin/users/${ids.adm}/status`, { method: 'PATCH', cookies: jar.adm, body: { status: 'deactivated' } })).status, 403);
  assert.equal((await srv.api(`/admin/users/${ids.adm}`, { method: 'DELETE', cookies: jar.adm })).status, 403);

  const noOrg = await srv.api(`/admin/users/${ids.s2}/role`, { method: 'PATCH', cookies: jar.adm, body: { role: 'employer' } });
  assert.equal(noOrg.status, 400);
  const promote = await srv.api(`/admin/users/${ids.s2}/role`, { method: 'PATCH', cookies: jar.adm, body: { role: 'employer', organizationName: 'Beta Works' } });
  assert.equal(promote.json.user.role, 'employer');
  assert.equal((await srv.api('/auth/me', { method: 'GET', cookies: jar.s2 })).status, 401, 'sessions revoked after role change');
  const relogin = await srv.api('/auth/login', { body: { email: emails.s2, password: 'N3w!Passw0rd#x' } });
  assert.equal(relogin.status, 200);
  assert.equal(relogin.json.redirectTo, '/employer/dashboard', 'redirect follows the new database role');

  await query(`INSERT INTO job_postings (employer_id,title,opportunity_type,description,employment_type,work_location,deadline) VALUES ($1,'Test','job','d','full_time','CDO', CURRENT_DATE + 5)`, [ids.s2]);
  const blocked = await srv.api(`/admin/users/${ids.s2}/role`, { method: 'PATCH', cookies: jar.adm, body: { role: 'student' } });
  assert.equal(blocked.status, 409); assert.equal(blocked.json.code, 'HAS_POSTINGS');
  const blockedDelete = await srv.api(`/admin/users/${ids.s2}`, { method: 'DELETE', cookies: jar.adm });
  assert.equal(blockedDelete.status, 409); assert.equal(blockedDelete.json.code, 'HAS_POSTINGS');

});

test('admin: deletes an account and removes its uploaded files', async () => {
  const deleteJar = await srv.loginAs(emails.del);
  const uploaded = await srv.api('/students/resume', { cookies: deleteJar, form: formWith(pdfBlob(), 'delete-me.pdf') });
  assert.equal(uploaded.status, 201);
  const uploadedPhoto = await srv.api('/students/photo', { cookies: deleteJar, form: formWith(pngBlob(), 'delete-me.png') });
  assert.equal(uploadedPhoto.status, 201);
  const profileFiles = (await query('SELECT resume_path, profile_photo FROM student_profiles WHERE user_id = $1', [ids.del])).rows[0];
  const applicationFiles = await Promise.all([
    files.copyStored(profileFiles.resume_path, 'application'),
    files.copyStored(profileFiles.resume_path, 'application'),
    files.copyStored(profileFiles.resume_path, 'library'),
  ]);
  accountDeleteStoredPaths.push(profileFiles.resume_path, profileFiles.profile_photo, ...applicationFiles);
  const posting = (await query(
    `INSERT INTO job_postings (employer_id,title,opportunity_type,description,employment_type,work_location,deadline)
     VALUES ($1,'Delete test','job','Description','full_time','CDO',CURRENT_DATE + 5) RETURNING id`,
    [ids.emp]
  )).rows[0];
  const application = (await query(
    `INSERT INTO applications (student_id,job_posting_id,application_reference,resume_path)
     VALUES ($1,$2,$3,$4) RETURNING id`,
    [ids.del, posting.id, `DEL${stamp}`, applicationFiles[0]]
  )).rows[0];
  await query(
    `INSERT INTO application_documents (application_id,document_name,document_path,document_type)
     VALUES ($1,'attachment.pdf',$2,'Supporting document')`,
    [application.id, applicationFiles[1]]
  );
  await query(
    `INSERT INTO student_documents (student_id,label,original_name,document_path,size_bytes)
     VALUES ($1,'Supporting file','support.pdf',$2,1)`,
    [ids.del, applicationFiles[2]]
  );
  const storedPaths = [profileFiles.resume_path, profileFiles.profile_photo, ...applicationFiles];
  assert.ok(storedPaths.every((filePath) => fs.existsSync(path.join(config.uploadDir, filePath))));

  const deleted = await srv.api(`/admin/users/${ids.del}`, { method: 'DELETE', cookies: jar.adm });
  assert.equal(deleted.status, 200);
  assert.equal(deleted.json.message, 'Account deleted.');
  assert.equal((await query('SELECT id FROM users WHERE id = $1', [ids.del])).rowCount, 0);
  assert.equal((await query('SELECT id FROM student_profiles WHERE user_id = $1', [ids.del])).rowCount, 0);
  assert.equal((await query('SELECT id FROM applications WHERE id = $1', [application.id])).rowCount, 0);
  assert.equal((await query('SELECT id FROM application_documents WHERE application_id = $1', [application.id])).rowCount, 0);
  assert.equal((await query('SELECT id FROM student_documents WHERE student_id = $1', [ids.del])).rowCount, 0);
  assert.ok(storedPaths.every((filePath) => !fs.existsSync(path.join(config.uploadDir, filePath))));
  assert.equal((await query(`SELECT 1 FROM activity_logs WHERE user_id = $1 AND action = 'ACCOUNT_DELETED'`, [ids.adm])).rowCount, 1);
});

test('audit log captured profile, upload and administrative actions', async () => {
  const { rows } = await query(`SELECT DISTINCT action FROM activity_logs WHERE user_id IN ($1,$2,$3,$4) OR description LIKE '%user #%'`, [ids.s1, ids.s2, ids.emp, ids.adm]);
  const actions = rows.map((r) => r.action);
  for (const a of ['PROFILE_UPDATED', 'RESUME_UPLOADED', 'PHOTO_UPLOADED', 'LOGO_UPLOADED', 'ACCOUNT_UPDATED', 'PASSWORD_CHANGED', 'ACCOUNT_CREATED', 'ACCOUNT_STATUS_CHANGED', 'ROLE_CHANGED', 'USER_UPDATED']) {
    assert.ok(actions.includes(a), `missing audit action ${a}`);
  }
});

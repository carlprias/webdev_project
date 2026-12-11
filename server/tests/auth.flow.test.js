/* End-to-end auth tests. Spawns the API in dev mode (SMTP unset) and reads OTPs from its console output. */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
require('dotenv').config();
const { query, pool } = require('../config/db');
const { hashPassword } = require('../utils/password');

const PORT = 4100;
const BASE = `http://localhost:${PORT}/api`;
let server;
let logBuffer = '';

const stamp = Date.now();
const studentEmail = `student${stamp}@test.example`;
const adminEmail = `admin${stamp}@test.example`;
const employerEmail = `employer${stamp}@test.example`;
const PASSWORD = 'Str0ng!Passw0rd';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const lastOtp = async (email) => {
  for (let i = 0; i < 30; i++) {
    const re = new RegExp(`To: ${email.replace('.', '\\.')}\\n\\s+[^\\n]*OTP (\\d{6})`, 'g');
    const matches = [...logBuffer.matchAll(re)];
    if (matches.length) return matches[matches.length - 1][1];
    await sleep(100);
  }
  throw new Error(`No OTP email captured for ${email}`);
};

async function api(path, { method = 'POST', body, cookies = '' } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(cookies ? { Cookie: cookies } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json, setCookies, raw: res };
}
const cookieJar = (setCookies) => setCookies.map((c) => c.split(';')[0]).join('; ');

const regBody = (email) => ({
  firstName: 'Maria', lastName: 'Santos', middleName: '', province: 'Misamis Oriental', city: 'Cagayan de Oro', barangay: 'Barangay 1',
  contactNumber: '+639171234567', sex: 'female', email, age: 20, dateOfBirth: '2000-01-01',
  password: PASSWORD, confirmPassword: PASSWORD,
});

before(async () => {
  server = spawn('node', ['server/server.js'], { env: { ...process.env, PORT: String(PORT), SMTP_HOST: '', OTP_RESEND_COOLDOWN_SECONDS: '2', LOGIN_RATE_LIMIT_MAX: '200', OTP_RATE_LIMIT_MAX: '200', RESET_RATE_LIMIT_MAX: '200', REGISTER_RATE_LIMIT_MAX: '200' } });
  server.stdout.on('data', (d) => { logBuffer += d.toString(); });
  server.stderr.on('data', (d) => { logBuffer += d.toString(); });
  for (let i = 0; i < 50 && !logBuffer.includes('API listening'); i++) await sleep(100);
  const hash = await hashPassword(PASSWORD);
  for (const [email, role] of [[adminEmail, 'admin'], [employerEmail, 'employer']]) {
    await query(
      `INSERT INTO users (first_name,last_name,address,city,contact_number,sex,gender,email,age,password_hash,role,email_verified,account_status)
       VALUES ('Test','${role}','addr','city','09171234567','male','man',$1,30,$2,$3,TRUE,'active')`,
      [email, hash, role]
    );
  }
});

after(async () => {
  server.kill();
  await query(`DELETE FROM users WHERE email IN ($1,$2,$3)`, [studentEmail, adminEmail, employerEmail]);
  await pool.end();
});

test('registration validation rejects bad input and role injection is ignored', async () => {
  const bad = await api('/auth/register', { body: { ...regBody('nope'), password: 'weak', confirmPassword: 'x', contactNumber: 'abc' } });
  assert.equal(bad.status, 400);
  for (const f of ['email', 'password', 'confirmPassword', 'contactNumber']) assert.ok(bad.json.errors[f], `expected error for ${f}`);
});

test('registration activates the student account without a verification code', async () => {
  const reg = await api('/auth/register', { body: { ...regBody(studentEmail), role: 'admin' } });
  assert.equal(reg.status, 201);
  const row = (await query('SELECT role, email_verified, account_status FROM users WHERE email=$1', [studentEmail])).rows[0];
  assert.deepEqual(row, { role: 'student', email_verified: true, account_status: 'active' });
  const profile = (await query('SELECT address, city, gender FROM users WHERE email=$1', [studentEmail])).rows[0];
  assert.deepEqual(profile, { address: 'Barangay 1, Misamis Oriental', city: 'Cagayan de Oro', gender: null });
  assert.equal((await query(
    `SELECT COUNT(*)::int AS count FROM otp_verifications o JOIN users u ON u.id=o.user_id
      WHERE u.email=$1 AND o.purpose='registration'`,
    [studentEmail]
  )).rows[0].count, 0);

  const dup = await api('/auth/register', { body: regBody(studentEmail) });
  assert.equal(dup.status, 409);
});

test('protected endpoint requires authentication', async () => {
  assert.equal((await api('/auth/me', { method: 'GET' })).status, 401);
});

test('student login: wrong password is generic, valid credentials create a session immediately, and logout invalidates it', async () => {
  const bad = await api('/auth/login', { body: { email: studentEmail, password: 'Wrong!Pass1' } });
  assert.equal(bad.status, 401);
  const unknown = await api('/auth/login', { body: { email: `nobody${stamp}@test.example`, password: 'Wrong!Pass1' } });
  assert.equal(unknown.json.message, bad.json.message);

  const login = await api('/auth/login', { body: { email: studentEmail, password: PASSWORD, rememberMe: true } });
  assert.equal(login.status, 200);
  assert.equal(login.json.redirectTo, '/student/opportunities');
  assert.equal(login.json.user.role, 'student');
  assert.ok(login.setCookies.length >= 2, 'login immediately sets access and refresh cookies');
  assert.ok(login.setCookies.every((c) => /HttpOnly/i.test(c)), 'cookies are HttpOnly');
  assert.equal(login.json.user.password_hash, undefined);
  assert.equal(login.json.otpRequired, undefined);
  assert.equal(logBuffer.includes(`To: ${studentEmail}`), false, 'sign-in does not send an email code');

  const cookies = cookieJar(login.setCookies);
  const me = await api('/auth/me', { method: 'GET', cookies });
  assert.equal(me.status, 200);
  assert.equal(me.json.user.email, studentEmail);

  const refreshed = await api('/auth/refresh', { cookies });
  assert.equal(refreshed.status, 200);

  const out = await api('/auth/logout', { cookies });
  assert.equal(out.status, 200);
  assert.equal((await api('/auth/me', { method: 'GET', cookies })).status, 401, 'old access token is dead after logout');
});

test('admin and employer are redirected by database role through the same endpoints', async () => {
  for (const [email, path] of [[adminEmail, '/admin/dashboard'], [employerEmail, '/employer/dashboard']]) {
    const login = await api('/auth/login', { body: { email, password: PASSWORD } });
    assert.equal(login.status, 200);
    assert.equal(login.json.redirectTo, path);
    assert.ok(login.setCookies.length >= 2);
  }
});

test('forgot password: generic response, OTP, reset token, new password works, old one does not, sessions revoked', async () => {
  const unknown = await api('/auth/forgot-password', { body: { email: `ghost${stamp}@test.example` } });
  assert.equal(unknown.status, 200);

  const login = await api('/auth/login', { body: { email: studentEmail, password: PASSWORD } });
  const cookies = cookieJar(login.setCookies);

  const forgot = await api('/auth/forgot-password', { body: { email: studentEmail } });
  assert.equal(forgot.status, 200);
  const otp = await lastOtp(studentEmail);
  const verify = await api('/auth/verify-reset-otp', { body: { email: studentEmail, otp } });
  assert.equal(verify.status, 200);
  assert.match(verify.json.resetToken, /^[0-9a-f]{64}$/);

  const mismatch = await api('/auth/reset-password', { body: { email: studentEmail, resetToken: verify.json.resetToken, password: 'N3w!Passw0rd#', confirmPassword: 'diff' } });
  assert.equal(mismatch.status, 400);
  const badToken = await api('/auth/reset-password', { body: { email: studentEmail, resetToken: 'a'.repeat(64), password: 'N3w!Passw0rd#', confirmPassword: 'N3w!Passw0rd#' } });
  assert.equal(badToken.status, 400);

  const reset = await api('/auth/reset-password', { body: { email: studentEmail, resetToken: verify.json.resetToken, password: 'N3w!Passw0rd#', confirmPassword: 'N3w!Passw0rd#' } });
  assert.equal(reset.status, 200);
  const replay = await api('/auth/reset-password', { body: { email: studentEmail, resetToken: verify.json.resetToken, password: 'An0ther!Pass#', confirmPassword: 'An0ther!Pass#' } });
  assert.equal(replay.status, 400, 'reset token is single use');

  assert.equal((await api('/auth/me', { method: 'GET', cookies })).status, 401, 'existing sessions revoked');
  assert.equal((await api('/auth/login', { body: { email: studentEmail, password: PASSWORD } })).status, 401);
  const relogin = await api('/auth/login', { body: { email: studentEmail, password: 'N3w!Passw0rd#' } });
  assert.equal(relogin.status, 200);
  assert.ok(relogin.setCookies.length >= 2);
});

test('audit log records key events', async () => {
  const { rows } = await query(
    `SELECT DISTINCT action FROM activity_logs a JOIN users u ON u.id=a.user_id WHERE u.email=$1`, [studentEmail]);
  const actions = rows.map((r) => r.action);
  for (const a of ['REGISTRATION', 'LOGIN_SUCCESS', 'LOGIN_FAILED', 'LOGOUT', 'PASSWORD_RESET']) {
    assert.ok(actions.includes(a), `missing audit action ${a}`);
  }
});

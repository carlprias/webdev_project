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
const otpCount = (email) => [...logBuffer.matchAll(new RegExp(`To: ${email.replace('.', '\\.')}\\n\\s+[^\\n]*OTP`, 'g'))].length;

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
  contactNumber: '+639171234567', sex: 'female', email, age: 20,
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
  const bad = await api('/auth/register', { body: { ...regBody('nope'), password: 'weak', confirmPassword: 'x', age: 5, contactNumber: 'abc' } });
  assert.equal(bad.status, 400);
  for (const f of ['email', 'password', 'confirmPassword', 'age', 'contactNumber']) assert.ok(bad.json.errors[f], `expected error for ${f}`);
});

test('register -> unverified login blocked -> verify OTP -> account active student', async () => {
  const reg = await api('/auth/register', { body: { ...regBody(studentEmail), role: 'admin' } });
  assert.equal(reg.status, 201);
  const row = (await query('SELECT role, email_verified, account_status FROM users WHERE email=$1', [studentEmail])).rows[0];
  assert.deepEqual(row, { role: 'student', email_verified: false, account_status: 'pending_verification' });
  const profile = (await query('SELECT address, city, gender FROM users WHERE email=$1', [studentEmail])).rows[0];
  assert.deepEqual(profile, { address: 'Barangay 1, Misamis Oriental', city: 'Cagayan de Oro', gender: null });

  const dup = await api('/auth/register', { body: regBody(studentEmail) });
  assert.equal(dup.status, 409);

  const early = await api('/auth/login', { body: { email: studentEmail, password: PASSWORD } });
  assert.equal(early.status, 403);
  assert.equal(early.json.code, 'EMAIL_NOT_VERIFIED');

  const wrong = await api('/auth/verify-registration', { body: { email: studentEmail, otp: '000000' } });
  assert.ok([400].includes(wrong.status));

  // OTP is stored hashed, never as plain digits
  const stored = (await query(`SELECT otp_hash FROM otp_verifications o JOIN users u ON u.id=o.user_id WHERE u.email=$1`, [studentEmail])).rows;
  assert.ok(stored.every((r) => !/^\d{6}$/.test(r.otp_hash) && r.otp_hash.length === 64));

  const otp = await lastOtp(studentEmail);
  const ok = await api('/auth/verify-registration', { body: { email: studentEmail, otp } });
  assert.equal(ok.status, 200);
  const reuse = await api('/auth/verify-registration', { body: { email: studentEmail, otp } });
  assert.equal(reuse.status, 400);
});

test('protected endpoint requires authentication', async () => {
  assert.equal((await api('/auth/me', { method: 'GET' })).status, 401);
});

test('student login: wrong password generic, OTP required, redirect to student dashboard, me works, logout invalidates', async () => {
  const bad = await api('/auth/login', { body: { email: studentEmail, password: 'Wrong!Pass1' } });
  assert.equal(bad.status, 401);
  const unknown = await api('/auth/login', { body: { email: `nobody${stamp}@test.example`, password: 'Wrong!Pass1' } });
  assert.equal(unknown.json.message, bad.json.message);

  const login = await api('/auth/login', { body: { email: studentEmail, password: PASSWORD } });
  assert.equal(login.status, 200);
  assert.equal(login.json.otpRequired, true);
  assert.equal(login.setCookies.length, 0, 'no session before OTP');
  assert.equal((await api('/auth/me', { method: 'GET' })).status, 401);

  const otp = await lastOtp(studentEmail);
  const verify = await api('/auth/verify-login-otp', { body: { email: studentEmail, otp, rememberMe: true } });
  assert.equal(verify.status, 200);
  assert.equal(verify.json.redirectTo, '/student/dashboard');
  assert.equal(verify.json.user.role, 'student');
  assert.ok(verify.setCookies.every((c) => /HttpOnly/i.test(c)), 'cookies are HttpOnly');
  assert.equal(verify.json.user.password_hash, undefined);

  const cookies = cookieJar(verify.setCookies);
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
    const verify = await api('/auth/verify-login-otp', { body: { email, otp: await lastOtp(email) } });
    assert.equal(verify.json.redirectTo, path);
  }
});

test('OTP attempt limit locks the code; resend cooldown and invalidation work', async () => {
  await sleep(2200);
  await api('/auth/login', { body: { email: studentEmail, password: PASSWORD } });
  const first = await lastOtp(studentEmail);
  const wrongCode = first === '111111' ? '222222' : '111111';
  let last;
  for (let i = 0; i < 5; i++) last = await api('/auth/verify-login-otp', { body: { email: studentEmail, otp: wrongCode } });
  assert.equal(last.json.code, 'OTP_LOCKED');
  const afterLock = await api('/auth/verify-login-otp', { body: { email: studentEmail, otp: first } });
  assert.equal(afterLock.status, 400, 'correct code rejected once attempts exhausted');

  await sleep(2200);
  const before = otpCount(studentEmail);
  // resend is refused while no pending code exists only if none; here the locked code was invalidated, so log in again
  await api('/auth/login', { body: { email: studentEmail, password: PASSWORD } });
  const second = await lastOtp(studentEmail);
  const tooSoon = await api('/auth/resend-otp', { body: { email: studentEmail, purpose: 'login' } });
  assert.equal(tooSoon.status, 429, 'resend cooldown enforced');
  await sleep(2200);
  const resend = await api('/auth/resend-otp', { body: { email: studentEmail, purpose: 'login' } });
  assert.equal(resend.status, 200);
  const third = await lastOtp(studentEmail);
  assert.ok(otpCount(studentEmail) > before);
  if (third !== second) {
    const old = await api('/auth/verify-login-otp', { body: { email: studentEmail, otp: second } });
    assert.equal(old.status, 400, 'previous OTP invalidated by resend');
  }
  const good = await api('/auth/verify-login-otp', { body: { email: studentEmail, otp: third } });
  assert.equal(good.status, 200);
});

test('forgot password: generic response, OTP, reset token, new password works, old one does not, sessions revoked', async () => {
  const unknown = await api('/auth/forgot-password', { body: { email: `ghost${stamp}@test.example` } });
  assert.equal(unknown.status, 200);

  await sleep(2200);
  const login = await api('/auth/login', { body: { email: studentEmail, password: PASSWORD } });
  await api('/auth/verify-login-otp', { body: { email: studentEmail, otp: await lastOtp(studentEmail) } }).then(async (r) => {
    var cookies = cookieJar(r.setCookies);
    global.__cookies = cookies;
  });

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

  assert.equal((await api('/auth/me', { method: 'GET', cookies: global.__cookies })).status, 401, 'existing sessions revoked');
  assert.equal((await api('/auth/login', { body: { email: studentEmail, password: PASSWORD } })).status, 401);
  await sleep(2200);
  assert.equal((await api('/auth/login', { body: { email: studentEmail, password: 'N3w!Passw0rd#' } })).status, 200);
});

test('audit log records key events', async () => {
  const { rows } = await query(
    `SELECT DISTINCT action FROM activity_logs a JOIN users u ON u.id=a.user_id WHERE u.email=$1`, [studentEmail]);
  const actions = rows.map((r) => r.action);
  for (const a of ['REGISTRATION', 'EMAIL_VERIFIED', 'LOGIN_SUCCESS', 'LOGIN_FAILED', 'LOGOUT', 'PASSWORD_RESET']) {
    assert.ok(actions.includes(a), `missing audit action ${a}`);
  }
});

/* Shared helpers: spawn the API on a test port, call it, read OTPs from its dev-mode email output. */
const { spawn } = require('node:child_process');
require('dotenv').config();
const { query } = require('../config/db');
const { hashPassword } = require('../utils/password');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PASSWORD = 'Str0ng!Passw0rd';

async function startServer(port, extraEnv = {}) {
  let log = '';
  const proc = spawn('node', ['server/server.js'], {
    env: {
      ...process.env, PORT: String(port), OTP_RESEND_COOLDOWN_SECONDS: '1',
      LOGIN_RATE_LIMIT_MAX: '500', OTP_RATE_LIMIT_MAX: '500', RESET_RATE_LIMIT_MAX: '500', REGISTER_RATE_LIMIT_MAX: '500',
      // Background jobs are switched off in test servers; tests run them directly so results never depend on timing.
      AUTO_CLOSE_INTERVAL_MINUTES: '0', REMINDER_INTERVAL_MINUTES: '0',
      SMTP_HOST: '',
      ...extraEnv,
    },
  });
  proc.stdout.on('data', (d) => { log += d.toString(); });
  proc.stderr.on('data', (d) => { log += d.toString(); });
  for (let i = 0; i < 60 && !log.includes('API listening'); i++) await sleep(100);

  const base = `http://localhost:${port}/api`;
  const lastLogin = new Map();

  async function api(path, { method = 'POST', body, form, cookies = '' } = {}) {
    const headers = cookies ? { Cookie: cookies } : {};
    if (body) headers['Content-Type'] = 'application/json';
    const res = await fetch(`${base}${path}`, { method, headers, body: body ? JSON.stringify(body) : form });
    const buf = Buffer.from(await res.arrayBuffer());
    let json = {};
    try { json = JSON.parse(buf.toString('utf8')); } catch { /* binary body */ }
    return { status: res.status, json, buf, headers: res.headers, setCookies: res.headers.getSetCookie ? res.headers.getSetCookie() : [] };
  }

  const lastOtp = async (email) => {
    const re = new RegExp(`To: ${email.replace(/\./g, '\\.')}\\n\\s+[^\\n]*OTP (\\d{6})`, 'g');
    for (let i = 0; i < 30; i++) {
      const m = [...log.matchAll(re)];
      if (m.length) return m[m.length - 1][1];
      await sleep(100);
    }
    throw new Error(`No OTP captured for ${email}`);
  };

  async function loginAs(email, password = PASSWORD) {
    const prev = lastLogin.get(email);
    if (prev) await sleep(Math.max(0, 1200 - (Date.now() - prev)));
    const r1 = await api('/auth/login', { body: { email, password } });
    if (r1.status !== 200) throw new Error(`login failed ${r1.status} ${JSON.stringify(r1.json)}`);
    const r2 = await api('/auth/verify-login-otp', { body: { email, otp: await lastOtp(email) } });
    lastLogin.set(email, Date.now());
    if (r2.status !== 200) throw new Error(`otp failed ${r2.status} ${JSON.stringify(r2.json)}`);
    return r2.setCookies.map((c) => c.split(';')[0]).join('; ');
  }

  return { api, lastOtp, loginAs, getLog: () => log, stop: () => proc.kill() };
}

/** Inserts an active, verified user directly (tests only). */
async function seedUser(email, role, extra = {}) {
  const hash = await hashPassword(PASSWORD);
  const { rows } = await query(
    `INSERT INTO users (first_name,last_name,address,city,contact_number,sex,gender,email,age,password_hash,role,email_verified,account_status)
     VALUES ($1,$2,'1 Test St','Testville','09171234567','female','woman',$3,25,$4,$5,TRUE,'active') RETURNING id`,
    [extra.first || 'Test', extra.last || role, email, hash, role]
  );
  const id = rows[0].id;
  if (role === 'student') await query('INSERT INTO student_profiles (user_id) VALUES ($1)', [id]);
  if (role === 'employer') await query('INSERT INTO employer_profiles (user_id, organization_name) VALUES ($1,$2)', [id, extra.org || 'Test Org']);
  return id;
}

const pdfBlob = (extra = '') => new Blob([Buffer.from(`%PDF-1.4\n1 0 obj<<>>endobj\n${extra}\n%%EOF`)], { type: 'application/pdf' });
const pngBlob = () => new Blob([Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)])], { type: 'image/png' });
const formWith = (blob, name) => { const f = new FormData(); f.append('file', blob, name); return f; };

module.exports = { startServer, seedUser, sleep, PASSWORD, pdfBlob, pngBlob, formWith, query };

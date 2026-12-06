const crypto = require('crypto');
const { query, withTransaction } = require('../config/db');
const config = require('../config/env');
const HttpError = require('../utils/httpError');
const { hashPassword, verifyPassword } = require('../utils/password');
const { generateResetToken, hashOtp, safeEqualHex } = require('../utils/otp');
const { signAccessToken, generateRefreshToken, hashRefreshToken } = require('../utils/tokens');
const { DASHBOARD_PATHS } = require('../utils/roles');
const otpService = require('./otpService');
const emailService = require('./emailService');
const { logActivity } = require('./activityService');
const settings = require('./settingsService');

const RESET_TOKEN_TTL_MINUTES = 15;
const GENERIC_CREDENTIALS_ERROR = () => new HttpError(401, 'Incorrect email or password.', 'INVALID_CREDENTIALS');

const toPublicUser = (u) => ({
  id: u.id,
  firstName: u.first_name,
  lastName: u.last_name,
  middleName: u.middle_name,
  email: u.email,
  role: u.role,
  roles: u.roles || [u.role],
  dateOfBirth: u.date_of_birth ? new Date(u.date_of_birth).toISOString().slice(0, 10) : null,
  address: u.address,
  city: u.city,
  contactNumber: u.contact_number,
  sex: u.sex,
  gender: u.gender,
  age: u.age,
  emailVerified: u.email_verified,
  accountStatus: u.account_status,
  createdAt: u.created_at,
});

const findUserByEmail = async (email) => (await query(
  `SELECT u.*, EXISTS (SELECT 1 FROM employer_applications ea WHERE ea.user_id=u.id AND ea.status='approved') AS employer_approved
     FROM users u WHERE u.email = $1`, [email]
)).rows[0];

const publicUserWithRoles = (u) => ({ ...u, roles: u.role === 'admin' ? ['admin'] : u.role === 'employer' ? ['employer'] : ['student', ...(u.employer_approved ? ['employer'] : [])] });

// ---------- Registration ----------
async function register(data, ip) {
  if (!(await settings.get('registrationEnabled'))) {
    throw new HttpError(403, 'New student registration is currently closed. Please contact the campus office.', 'REGISTRATION_CLOSED');
  }
  const existing = await findUserByEmail(data.email);
  if (existing) {
    if (!existing.email_verified && existing.account_status === 'pending_verification') {
      throw new HttpError(409, 'This email is registered but not verified yet. Verify it to continue.', 'EMAIL_PENDING_VERIFICATION');
    }
    throw new HttpError(409, 'An account with this email already exists.', 'EMAIL_EXISTS', { email: 'This email is already registered.' });
  }

  const passwordHash = await hashPassword(data.password);
  let user;
  let issued;
  try {
    ({ user, issued } = await withTransaction(async (client) => {
      // Public registration always creates a student; role is never read from the request.
      const { rows } = await client.query(
        `INSERT INTO users (first_name, last_name, middle_name, address, city, contact_number, sex, gender, email, age, date_of_birth, password_hash, role)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'student') RETURNING *`,
        [data.firstName, data.lastName, data.middleName, data.address, data.city, data.contactNumber, data.sex, data.gender, data.email, data.age, data.dateOfBirth, passwordHash]
      );
      await client.query('INSERT INTO student_profiles (user_id) VALUES ($1)', [rows[0].id]);
      const otp = await otpService.issueOtp(rows[0].id, 'registration', { db: client });
      await logActivity({ userId: rows[0].id, action: 'REGISTRATION', description: 'New student account registered (pending verification).', ip }, client);
      return { user: rows[0], issued: otp };
    }));
  } catch (err) {
    if (err.code === '23505') throw new HttpError(409, 'An account with this email already exists.', 'EMAIL_EXISTS', { email: 'This email is already registered.' });
    throw err;
  }

  await emailService.sendOtpEmail(user.email, 'registration', user.first_name, issued.otp);
  return { email: user.email, expiresInSeconds: issued.expiresInSeconds, resendAvailableInSeconds: issued.resendAvailableInSeconds };
}

async function verifyRegistration({ email, otp }, ip) {
  const user = await findUserByEmail(email);
  if (!user || user.email_verified || user.account_status !== 'pending_verification') {
    throw new HttpError(400, 'This code is invalid, expired, or already used. Request a new code.', 'OTP_INVALID');
  }
  await otpService.consumeOtp(user.id, 'registration', otp);
  await query(`UPDATE users SET email_verified = TRUE, account_status = 'active' WHERE id = $1`, [user.id]);
  await logActivity({ userId: user.id, action: 'EMAIL_VERIFIED', description: 'Email address verified.', ip });
}

// ---------- Login (password step, then OTP step) ----------
async function login({ email, password }, ip) {
  const user = await findUserByEmail(email);

  if (user && user.locked_until && new Date(user.locked_until) > new Date()) {
    const minutes = Math.ceil((new Date(user.locked_until) - Date.now()) / 60000);
    await logActivity({ userId: user.id, action: 'LOGIN_BLOCKED', description: 'Sign-in attempted while account is temporarily locked.', ip });
    throw new HttpError(429, `Too many failed attempts. Try again in ${minutes} minute(s).`, 'ACCOUNT_LOCKED', { retryAfterMinutes: minutes });
  }

  const passwordOk = await verifyPassword(password, user && user.password_hash);
  if (!user || !passwordOk) {
    if (user) {
      const attempts = user.failed_login_attempts + 1;
      const lock = attempts >= config.maxFailedLogins;
      await query(
        `UPDATE users SET failed_login_attempts = $2,
                locked_until = CASE WHEN $3 THEN NOW() + ($4 || ' minutes')::interval ELSE locked_until END
          WHERE id = $1`,
        [user.id, lock ? 0 : attempts, lock, String(config.lockoutMinutes)]
      );
    }
    await logActivity({
      userId: user ? user.id : null,
      action: 'LOGIN_FAILED',
      description: user ? 'Incorrect password.' : `Sign-in attempted for unknown email ${email}.`,
      ip,
    });
    throw GENERIC_CREDENTIALS_ERROR();
  }

  // Credentials are correct from here on, so account-state messages are safe to reveal.
  if (!user.email_verified || user.account_status === 'pending_verification') {
    const issued = await otpService.issueOtp(user.id, 'registration');
    if (issued.otp) await emailService.sendOtpEmail(user.email, 'registration', user.first_name, issued.otp);
    throw new HttpError(403, 'Verify your email address to continue. We sent you a new code.', 'EMAIL_NOT_VERIFIED', { email: user.email });
  }
  if (user.account_status === 'suspended') {
    await logActivity({ userId: user.id, action: 'LOGIN_BLOCKED', description: 'Suspended account attempted to sign in.', ip });
    throw new HttpError(403, 'This account is suspended. Contact a campus administrator.', 'ACCOUNT_SUSPENDED');
  }
  if (user.account_status === 'deactivated') {
    await logActivity({ userId: user.id, action: 'LOGIN_BLOCKED', description: 'Deactivated account attempted to sign in.', ip });
    throw new HttpError(403, 'This account is deactivated. Contact a campus administrator.', 'ACCOUNT_DEACTIVATED');
  }

  const issued = await otpService.issueOtp(user.id, 'login');
  if (issued.otp) await emailService.sendOtpEmail(user.email, 'login', user.first_name, issued.otp);
  return {
    email: user.email,
    expiresInSeconds: issued.expiresInSeconds,
    resendAvailableInSeconds: issued.resendAvailableInSeconds,
  };
}

async function createSession(userId, { rememberMe, ip, userAgent }) {
  const refreshToken = generateRefreshToken();
  const days = rememberMe ? config.refreshTokenRememberTtlDays : config.refreshTokenTtlDays;
  const { rows } = await query(
    `INSERT INTO sessions (user_id, refresh_token_hash, user_agent, ip_address, expires_at)
     VALUES ($1, $2, $3, $4, NOW() + ($5 || ' days')::interval) RETURNING id`,
    [userId, hashRefreshToken(refreshToken), (userAgent || '').slice(0, 255), ip, String(days)]
  );
  return { sessionId: rows[0].id, refreshToken };
}

async function verifyLoginOtp({ email, otp, rememberMe }, ctx) {
  const user = await findUserByEmail(email);
  if (!user || user.account_status !== 'active' || !user.email_verified) {
    throw new HttpError(400, 'This code is invalid, expired, or already used. Request a new code.', 'OTP_INVALID');
  }
  try {
    await otpService.consumeOtp(user.id, 'login', otp);
  } catch (err) {
    await logActivity({ userId: user.id, action: 'LOGIN_OTP_FAILED', description: `Sign-in code rejected (${err.code}).`, ip: ctx.ip });
    throw err;
  }

  await query('UPDATE users SET failed_login_attempts = 0, locked_until = NULL, last_login_at = NOW() WHERE id = $1', [user.id]);
  const { sessionId, refreshToken } = await createSession(user.id, { rememberMe, ip: ctx.ip, userAgent: ctx.userAgent });
  const accessToken = signAccessToken({ userId: user.id, role: user.role, sessionId });
  await logActivity({ userId: user.id, action: 'LOGIN_SUCCESS', description: `Signed in as ${user.role}.`, ip: ctx.ip });

  return { user: toPublicUser(publicUserWithRoles(user)), redirectTo: DASHBOARD_PATHS[user.role], accessToken, refreshToken, rememberMe };
}

// ---------- Resend ----------
async function resendOtp({ email, purpose }) {
  const generic = { message: 'If a code can be sent for this request, it is on its way.' };
  const user = await findUserByEmail(email);
  if (!user) return generic;

  const eligible =
    (purpose === 'registration' && !user.email_verified && user.account_status === 'pending_verification') ||
    (purpose === 'login' && user.account_status === 'active' && user.email_verified) ||
    (purpose === 'password_reset' && user.account_status === 'active' && user.email_verified);
  // A resend is only honored while a code from the earlier step exists, so this endpoint can't be used to spam inboxes.
  if (!eligible || !(await otpService.hasPendingOtp(user.id, purpose))) return generic;

  const issued = await otpService.issueOtp(user.id, purpose, { enforce: true });
  await emailService.sendOtpEmail(user.email, purpose, user.first_name, issued.otp);
  return { ...generic, expiresInSeconds: issued.expiresInSeconds, resendAvailableInSeconds: issued.resendAvailableInSeconds };
}

// ---------- Forgot / reset password ----------
async function forgotPassword({ email }, ip) {
  const generic = {
    message: 'If an account exists for that email, we sent a verification code.',
    expiresInSeconds: config.otpTtlMinutes * 60,
    resendAvailableInSeconds: config.otpResendCooldownSeconds,
  };
  const user = await findUserByEmail(email);
  if (user && user.account_status === 'active' && user.email_verified) {
    const issued = await otpService.issueOtp(user.id, 'password_reset');
    if (issued.otp) await emailService.sendOtpEmail(user.email, 'password_reset', user.first_name, issued.otp);
    await logActivity({ userId: user.id, action: 'PASSWORD_RESET_REQUESTED', description: 'Password reset code requested.', ip });
  }
  return generic;
}

async function verifyResetOtp({ email, otp }, ip) {
  const user = await findUserByEmail(email);
  if (!user || user.account_status !== 'active' || !user.email_verified) {
    throw new HttpError(400, 'This code is invalid, expired, or already used. Request a new code.', 'OTP_INVALID');
  }
  await otpService.consumeOtp(user.id, 'password_reset', otp);

  const token = generateResetToken();
  await withTransaction(async (client) => {
    // Invalidate every earlier reset token before issuing the new one.
    await client.query(
      `UPDATE otp_verifications SET invalidated_at = NOW()
        WHERE user_id = $1 AND purpose = 'reset_token' AND verified_at IS NULL AND invalidated_at IS NULL`,
      [user.id]
    );
    await client.query(
      `INSERT INTO otp_verifications (user_id, otp_hash, purpose, expires_at)
       VALUES ($1, $2, 'reset_token', NOW() + ($3 || ' minutes')::interval)`,
      [user.id, hashOtp(user.id, 'reset_token', token), String(RESET_TOKEN_TTL_MINUTES)]
    );
  });
  await logActivity({ userId: user.id, action: 'PASSWORD_RESET_VERIFIED', description: 'Password reset code verified.', ip });
  return { resetToken: token, expiresInSeconds: RESET_TOKEN_TTL_MINUTES * 60 };
}

async function resetPassword({ email, resetToken, password }, ip) {
  const invalid = () => new HttpError(400, 'Your reset session has expired. Start the password reset again.', 'RESET_TOKEN_INVALID');
  const user = await findUserByEmail(email);
  if (!user || user.account_status !== 'active') throw invalid();

  const passwordHash = await hashPassword(password);
  await withTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT id, otp_hash FROM otp_verifications
        WHERE user_id = $1 AND purpose = 'reset_token' AND verified_at IS NULL AND invalidated_at IS NULL AND expires_at > NOW()
        ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
      [user.id]
    );
    const row = rows[0];
    if (!row || !safeEqualHex(row.otp_hash, hashOtp(user.id, 'reset_token', resetToken))) throw invalid();

    await client.query('UPDATE otp_verifications SET verified_at = NOW() WHERE id = $1', [row.id]);
    await client.query(
      `UPDATE otp_verifications SET invalidated_at = NOW()
        WHERE user_id = $1 AND purpose IN ('password_reset', 'reset_token', 'login') AND verified_at IS NULL AND invalidated_at IS NULL`,
      [user.id]
    );
    await client.query(
      'UPDATE users SET password_hash = $2, failed_login_attempts = 0, locked_until = NULL WHERE id = $1',
      [user.id, passwordHash]
    );
    await client.query('UPDATE sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL', [user.id]);
    await logActivity({ userId: user.id, action: 'PASSWORD_RESET', description: 'Password changed through password recovery.', ip }, client);
  });
  await emailService.sendPasswordChangedEmail(user.email, user.first_name);
}

// ---------- Sessions ----------
async function refreshSession(refreshToken, ctx) {
  if (!refreshToken) throw new HttpError(401, 'Please sign in to continue.', 'UNAUTHENTICATED');
  const { rows } = await query(
    `SELECT s.id AS session_id, s.created_at, s.expires_at, u.*,
            EXISTS (SELECT 1 FROM employer_applications ea WHERE ea.user_id=u.id AND ea.status='approved') AS employer_approved
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.refresh_token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > NOW()`,
    [hashRefreshToken(refreshToken)]
  );
  const row = rows[0];
  if (!row || row.account_status !== 'active' || !row.email_verified) {
    throw new HttpError(401, 'Your session has expired. Please sign in again.', 'SESSION_INVALID');
  }
  const newRefresh = generateRefreshToken();
  await query('UPDATE sessions SET refresh_token_hash = $2 WHERE id = $1', [row.session_id, hashRefreshToken(newRefresh)]);
  const rememberMe = new Date(row.expires_at) - new Date(row.created_at) > 2 * 24 * 60 * 60 * 1000;
  return {
    user: toPublicUser(publicUserWithRoles(row)),
    accessToken: signAccessToken({ userId: row.id, role: row.role, sessionId: row.session_id }),
    refreshToken: newRefresh,
    rememberMe,
  };
}

async function logout({ sessionId, refreshToken }, ip, userId) {
  await query(
    `UPDATE sessions SET revoked_at = NOW()
      WHERE revoked_at IS NULL AND (id = $1 OR refresh_token_hash = $2)`,
    [sessionId || 0, refreshToken ? hashRefreshToken(refreshToken) : crypto.randomBytes(32).toString('hex')]
  );
  if (userId) await logActivity({ userId, action: 'LOGOUT', description: 'Signed out.', ip });
}

async function getCurrentUser(userId) {
  const { rows } = await query(`SELECT u.*, EXISTS (SELECT 1 FROM employer_applications ea WHERE ea.user_id=u.id AND ea.status='approved') AS employer_approved FROM users u WHERE u.id = $1`, [userId]);
  if (!rows[0]) throw new HttpError(404, 'Account not found.', 'NOT_FOUND');
  return toPublicUser(publicUserWithRoles(rows[0]));
}

module.exports = {
  register, verifyRegistration, login, verifyLoginOtp, resendOtp, forgotPassword, verifyResetOtp,
  resetPassword, refreshSession, logout, getCurrentUser, toPublicUser,
};

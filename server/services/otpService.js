const { query, withTransaction } = require('../config/db');
const config = require('../config/env');
const HttpError = require('../utils/httpError');
const { generateOtp, hashOtp, safeEqualHex } = require('../utils/otp');

const secondsLeft = (date) => Math.max(0, Math.ceil((new Date(date).getTime() - Date.now()) / 1000));

/** Seconds until another OTP may be issued for this user/purpose (0 when allowed). */
async function cooldownRemaining(userId, purpose, db = { query }) {
  const { rows } = await db.query(
    `SELECT created_at FROM otp_verifications
      WHERE user_id = $1 AND purpose = $2 ORDER BY created_at DESC LIMIT 1`,
    [userId, purpose]
  );
  if (!rows[0]) return 0;
  return secondsLeft(new Date(new Date(rows[0].created_at).getTime() + config.otpResendCooldownSeconds * 1000));
}

/**
 * Issues a fresh OTP and securely invalidates every earlier unused one for the same purpose.
 * Returns { otp, expiresInSeconds, resendAvailableInSeconds } where `otp` is null if skipped for cooldown
 * (only when `enforce` is false; with `enforce` true a cooldown raises 429).
 */
async function issueOtp(userId, purpose, { enforce = false, db = null } = {}) {
  const run = async (client) => {
    const wait = await cooldownRemaining(userId, purpose, client);
    if (wait > 0) {
      if (enforce) throw new HttpError(429, `Please wait ${wait} seconds before requesting another code.`, 'OTP_COOLDOWN', { retryAfterSeconds: wait });
      return { otp: null, expiresInSeconds: null, resendAvailableInSeconds: wait };
    }
    await client.query(
      `UPDATE otp_verifications SET invalidated_at = NOW()
        WHERE user_id = $1 AND purpose = $2 AND verified_at IS NULL AND invalidated_at IS NULL`,
      [userId, purpose]
    );
    const otp = generateOtp();
    await client.query(
      `INSERT INTO otp_verifications (user_id, otp_hash, purpose, expires_at)
       VALUES ($1, $2, $3, NOW() + ($4 || ' minutes')::interval)`,
      [userId, hashOtp(userId, purpose, otp), purpose, String(config.otpTtlMinutes)]
    );
    return { otp, expiresInSeconds: config.otpTtlMinutes * 60, resendAvailableInSeconds: config.otpResendCooldownSeconds };
  };
  return db ? run(db) : withTransaction(run);
}

/** True when a still-usable (unverified, uninvalidated, unexpired) OTP exists. Used to gate resend requests. */
async function hasPendingOtp(userId, purpose) {
  const { rows } = await query(
    `SELECT 1 FROM otp_verifications
      WHERE user_id = $1 AND purpose = $2 AND verified_at IS NULL AND invalidated_at IS NULL
        AND created_at > NOW() - INTERVAL '1 day' LIMIT 1`,
    [userId, purpose]
  );
  return rows.length > 0;
}

/**
 * Validates a submitted OTP: must exist, be unexpired, unused, under the attempt limit and match.
 * On success marks it used (single use). On failure increments attempts and invalidates at the limit.
 */
async function consumeOtp(userId, purpose, submitted) {
  const outcome = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT id, otp_hash, expires_at, attempts FROM otp_verifications
        WHERE user_id = $1 AND purpose = $2 AND verified_at IS NULL AND invalidated_at IS NULL
        ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
      [userId, purpose]
    );
    const row = rows[0];
    if (!row) return { error: new HttpError(400, 'This code is invalid, expired, or already used. Request a new code.', 'OTP_INVALID') };
    if (new Date(row.expires_at) <= new Date()) {
      await client.query('UPDATE otp_verifications SET invalidated_at = NOW() WHERE id = $1', [row.id]);
      return { error: new HttpError(400, 'This code has expired. Request a new code.', 'OTP_EXPIRED') };
    }
    if (row.attempts >= config.otpMaxAttempts) {
      await client.query('UPDATE otp_verifications SET invalidated_at = NOW() WHERE id = $1', [row.id]);
      return { error: new HttpError(429, 'Too many incorrect attempts. Request a new code.', 'OTP_LOCKED') };
    }
    if (!safeEqualHex(row.otp_hash, hashOtp(userId, purpose, submitted))) {
      const attempts = row.attempts + 1;
      const exhausted = attempts >= config.otpMaxAttempts;
      await client.query(
        `UPDATE otp_verifications SET attempts = $2, invalidated_at = CASE WHEN $3 THEN NOW() ELSE NULL END WHERE id = $1`,
        [row.id, attempts, exhausted]
      );
      return {
        error: exhausted
          ? new HttpError(429, 'Too many incorrect attempts. Request a new code.', 'OTP_LOCKED')
          : new HttpError(400, `Incorrect code. ${config.otpMaxAttempts - attempts} attempt(s) remaining.`, 'OTP_INCORRECT', { attemptsRemaining: config.otpMaxAttempts - attempts }),
      };
    }
    await client.query('UPDATE otp_verifications SET verified_at = NOW() WHERE id = $1', [row.id]);
    return { ok: true };
  });
  if (outcome.error) throw outcome.error;
}

module.exports = { issueOtp, consumeOtp, hasPendingOtp, cooldownRemaining };

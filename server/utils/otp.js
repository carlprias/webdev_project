const crypto = require('crypto');
const config = require('../config/env');

/** Cryptographically secure 6-digit code. */
const generateOtp = () => String(crypto.randomInt(0, 1000000)).padStart(6, '0');

/** Keyed hash (HMAC-SHA256) bound to the user and purpose, so a leaked table cannot be brute-forced offline without the pepper. */
const hashOtp = (userId, purpose, value) =>
  crypto.createHmac('sha256', config.otpPepper).update(`${userId}:${purpose}:${value}`).digest('hex');

const safeEqualHex = (a, b) => {
  const ba = Buffer.from(a, 'hex');
  const bb = Buffer.from(b, 'hex');
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
};

const generateResetToken = () => crypto.randomBytes(32).toString('hex');

module.exports = { generateOtp, hashOtp, safeEqualHex, generateResetToken };

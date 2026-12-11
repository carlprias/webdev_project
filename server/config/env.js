const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

for (const envPath of [path.resolve(__dirname, '../../.env'), path.resolve(__dirname, '../.env')]) {
  if (fs.existsSync(envPath)) dotenv.config({ path: envPath });
}

const int = (name, fallback) => {
  const v = process.env[name];
  const n = v === undefined || v === '' ? fallback : parseInt(v, 10);
  if (Number.isNaN(n)) throw new Error(`Environment variable ${name} must be a number.`);
  return n;
};

const required = (name, minLength = 1) => {
  const v = process.env[name];
  if (!v || v.length < minLength) {
    throw new Error(`Missing or too-short environment variable ${name} (minimum ${minLength} characters). See .env.example.`);
  }
  return v;
};

const nodeEnv = process.env.NODE_ENV || 'development';
const isProduction = nodeEnv === 'production';

const config = {
  nodeEnv,
  isProduction,
  port: int('PORT', 4000),
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  databaseUrl: required('DATABASE_URL'),
  uploadDir: path.resolve(process.env.UPLOAD_DIR || path.join(__dirname, '../../uploads')),
  jwtSecret: required('JWT_SECRET', 32),
  accessTokenTtlMinutes: int('ACCESS_TOKEN_TTL_MINUTES', 15),
  refreshTokenTtlDays: int('REFRESH_TOKEN_TTL_DAYS', 1),
  refreshTokenRememberTtlDays: int('REFRESH_TOKEN_REMEMBER_TTL_DAYS', 30),
  maxFailedLogins: int('MAX_FAILED_LOGINS', 5),
  lockoutMinutes: int('LOCKOUT_MINUTES', 15),
  autoCloseIntervalMinutes: int('AUTO_CLOSE_INTERVAL_MINUTES', 60),
  reminderIntervalMinutes: int('REMINDER_INTERVAL_MINUTES', 360),
};

module.exports = config;

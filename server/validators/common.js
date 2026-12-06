const validator = require('validator');
const HttpError = require('../utils/httpError');

// Strips control characters and HTML tags, collapses whitespace.
const cleanText = (v) =>
  typeof v === 'string'
    ? v.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim()
    : '';

// Multi-line text (descriptions, duties): keeps line breaks, strips HTML tags and control characters.
const cleanMultiline = (v) =>
  typeof v === 'string'
    ? v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, ' ').replace(/<[^>]*>/g, '')
        .replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim()
    : '';

const normalizeEmail = (v) => (typeof v === 'string' ? v.trim().toLowerCase() : '');

const PASSWORD_RULES = [
  [(p) => p.length >= 8, 'at least 8 characters'],
  [(p) => /[a-z]/.test(p), 'a lowercase letter'],
  [(p) => /[A-Z]/.test(p), 'an uppercase letter'],
  [(p) => /[0-9]/.test(p), 'a number'],
  [(p) => /[^A-Za-z0-9]/.test(p), 'a special character'],
];

const passwordProblems = (p) => {
  if (typeof p !== 'string') return ['a password'];
  const missing = PASSWORD_RULES.filter(([test]) => !test(p)).map(([, label]) => label);
  // bcrypt only uses the first 72 bytes; refuse longer input rather than silently truncating.
  if (Buffer.byteLength(p, 'utf8') > 72) missing.push('at most 72 bytes');
  return missing;
};

const isValidOtp = (v) => typeof v === 'string' && /^\d{6}$/.test(v);
const isValidEmail = (v) => typeof v === 'string' && v.length <= 254 && validator.isEmail(v);

/** Throws a 400 HttpError with a field->message map when `errors` is non-empty. */
const assertValid = (errors) => {
  if (Object.keys(errors).length) throw new HttpError(400, 'Please correct the highlighted fields.', 'VALIDATION_ERROR', errors);
};

module.exports = { cleanText, cleanMultiline, normalizeEmail, passwordProblems, isValidOtp, isValidEmail, assertValid };

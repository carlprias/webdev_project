const {
  cleanText, normalizeEmail, passwordProblems, isValidOtp, isValidEmail, assertValid,
} = require('./common');
const HttpError = require('../utils/httpError');

const SEX_VALUES = ['male', 'female'];
const OTP_PURPOSES = ['password_reset'];

const normalizePhone = (v) => (typeof v === 'string' ? v.replace(/[\s\-().]/g, '') : '');
const NAME_RE = /^[\p{L}][\p{L}\s.'-]*$/u;

function manilaToday(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const part = (type) => parts.find((item) => item.type === type).value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function ageFromDateOfBirth(value, today = manilaToday()) {
  const [year, month, day] = value.split('-').map(Number);
  const [currentYear, currentMonth, currentDay] = today.split('-').map(Number);
  return currentYear - year - (currentMonth < month || (currentMonth === month && currentDay < day) ? 1 : 0);
}

function validateRegistration(body = {}, { requireDateOfBirth = false } = {}) {
  const errors = {};
  const data = {
    firstName: cleanText(body.firstName),
    lastName: cleanText(body.lastName),
    middleName: cleanText(body.middleName) || null,
    province: cleanText(body.province),
    barangay: cleanText(body.barangay),
    address: [cleanText(body.barangay), cleanText(body.province)].filter(Boolean).join(', '),
    city: cleanText(body.city),
    contactNumber: normalizePhone(body.contactNumber),
    sex: typeof body.sex === 'string' ? body.sex.toLowerCase() : '',
    gender: typeof body.gender === 'string' && body.gender ? body.gender.toLowerCase() : null,
    email: normalizeEmail(body.email),
    age: Number(body.age),
    dateOfBirth: typeof body.dateOfBirth === 'string' ? body.dateOfBirth.trim() : '',
    password: body.password,
  };

  if (!data.firstName) errors.firstName = 'First name is required.';
  else if (data.firstName.length > 80 || !NAME_RE.test(data.firstName)) errors.firstName = 'Enter a valid first name.';
  if (!data.lastName) errors.lastName = 'Last name is required.';
  else if (data.lastName.length > 80 || !NAME_RE.test(data.lastName)) errors.lastName = 'Enter a valid last name.';
  if (data.middleName && (data.middleName.length > 80 || !NAME_RE.test(data.middleName))) errors.middleName = 'Enter a valid middle name or leave it blank.';
  if (!data.province) errors.province = 'Province is required.';
  else if (data.province.length > 100) errors.province = 'Province must be 100 characters or fewer.';
  if (!data.barangay) errors.barangay = 'Barangay is required.';
  else if (data.barangay.length > 100) errors.barangay = 'Barangay must be 100 characters or fewer.';
  if (data.address.length > 255) errors.address = 'Address must be 255 characters or fewer.';
  if (!data.city) errors.city = 'City/Municipality is required.';
  else if (data.city.length > 100) errors.city = 'City/Municipality must be 100 characters or fewer.';
  if (!data.contactNumber) errors.contactNumber = 'Contact number is required.';
  else if (!/^\+?[0-9]{7,15}$/.test(data.contactNumber)) errors.contactNumber = 'Enter a valid contact number.';
  if (!SEX_VALUES.includes(data.sex)) errors.sex = 'Select your sex.';
  if (!data.email) errors.email = 'Email address is required.';
  else if (!isValidEmail(data.email)) errors.email = 'Enter a valid email address.';
  if (!data.dateOfBirth) {
    if (requireDateOfBirth) errors.dateOfBirth = 'Date of birth is required.';
    if (!requireDateOfBirth && (!Number.isInteger(data.age) || data.age < 15 || data.age > 100)) errors.age = 'Enter a valid age.';
  } else {
    const dob = new Date(`${data.dateOfBirth}T00:00:00.000Z`);
    const validDate = /^\d{4}-\d{2}-\d{2}$/.test(data.dateOfBirth) && !Number.isNaN(dob.valueOf()) && dob.toISOString().slice(0, 10) === data.dateOfBirth;
    if (!validDate) errors.dateOfBirth = 'Enter a valid date of birth.';
    else if (data.dateOfBirth > manilaToday()) errors.dateOfBirth = 'Date of birth cannot be in the future.';
    else {
      data.age = ageFromDateOfBirth(data.dateOfBirth);
      if (data.age < 18) throw new HttpError(400, 'Registration Unsuccessful. You must be at least 18 years old to create an account on this platform.', 'AGE_RESTRICTION', { dateOfBirth: 'You must be at least 18 years old to register.' });
    }
  }

  const missing = passwordProblems(data.password);
  if (!data.password) errors.password = 'Password is required.';
  else if (missing.length) errors.password = `Password needs ${missing.join(', ')}.`;
  if (!body.confirmPassword) errors.confirmPassword = 'Confirm your password.';
  else if (body.confirmPassword !== data.password) errors.confirmPassword = 'Passwords do not match.';

  assertValid(errors);
  return data;
}

function validateLogin(body = {}) {
  const errors = {};
  const email = normalizeEmail(body.email);
  if (!isValidEmail(email)) errors.email = 'Enter a valid email address.';
  if (typeof body.password !== 'string' || !body.password) errors.password = 'Password is required.';
  assertValid(errors);
  return { email, password: body.password, rememberMe: body.rememberMe === true };
}

function validateEmailOtp(body = {}) {
  const errors = {};
  const email = normalizeEmail(body.email);
  const otp = typeof body.otp === 'string' ? body.otp.trim() : '';
  if (!isValidEmail(email)) errors.email = 'Enter a valid email address.';
  if (!isValidOtp(otp)) errors.otp = 'Enter the 6-digit code.';
  assertValid(errors);
  return { email, otp, rememberMe: body.rememberMe === true };
}

function validateResend(body = {}) {
  const errors = {};
  const email = normalizeEmail(body.email);
  if (!isValidEmail(email)) errors.email = 'Enter a valid email address.';
  if (!OTP_PURPOSES.includes(body.purpose)) errors.purpose = 'Invalid request.';
  assertValid(errors);
  return { email, purpose: body.purpose };
}

function validateForgotPassword(body = {}) {
  const email = normalizeEmail(body.email);
  assertValid(isValidEmail(email) ? {} : { email: 'Enter a valid email address.' });
  return { email };
}

function validateResetPassword(body = {}) {
  const errors = {};
  const email = normalizeEmail(body.email);
  if (!isValidEmail(email)) errors.email = 'Enter a valid email address.';
  if (typeof body.resetToken !== 'string' || !/^[0-9a-f]{64}$/.test(body.resetToken)) errors.resetToken = 'Reset session is invalid. Start again.';
  const missing = passwordProblems(body.password);
  if (!body.password) errors.password = 'Password is required.';
  else if (missing.length) errors.password = `Password needs ${missing.join(', ')}.`;
  if (!body.confirmPassword) errors.confirmPassword = 'Confirm your password.';
  else if (body.confirmPassword !== body.password) errors.confirmPassword = 'Passwords do not match.';
  assertValid(errors);
  return { email, resetToken: body.resetToken, password: body.password };
}

module.exports = {
  validateRegistration, validateLogin, validateEmailOtp, validateResend, validateForgotPassword, validateResetPassword,
};

// Account settings and administration.
const { passwordProblems: _pp } = require('./common');

function validatePersonalInfo(body = {}) {
  // Reuses the registration rules for the personal fields only (email and password are not editable here).
  const reg = validateRegistration({
    ...body, email: 'placeholder@example.com', password: 'Placeholder1!', confirmPassword: 'Placeholder1!',
  });
  const { email, password, ...personal } = reg; // eslint-disable-line no-unused-vars
  return personal;
}

function validateAdminUserInfo(body = {}) {
  const reg = validateRegistration({
    ...body, email: 'placeholder@example.com', password: 'Placeholder1!', confirmPassword: 'Placeholder1!',
  }, { requireDateOfBirth: true });
  const { email, password, ...personal } = reg; // eslint-disable-line no-unused-vars
  return personal;
}

function validateChangePassword(body = {}) {
  const errors = {};
  if (typeof body.currentPassword !== 'string' || !body.currentPassword) errors.currentPassword = 'Enter your current password.';
  const missing = _pp(body.newPassword);
  if (!body.newPassword) errors.newPassword = 'New password is required.';
  else if (missing.length) errors.newPassword = `Password needs ${missing.join(', ')}.`;
  else if (body.newPassword === body.currentPassword) errors.newPassword = 'Choose a password different from your current one.';
  if (!body.confirmPassword) errors.confirmPassword = 'Confirm your new password.';
  else if (body.confirmPassword !== body.newPassword) errors.confirmPassword = 'Passwords do not match.';
  assertValid(errors);
  return { currentPassword: body.currentPassword, newPassword: body.newPassword };
}

module.exports.validatePersonalInfo = validatePersonalInfo;
module.exports.validateAdminUserInfo = validateAdminUserInfo;
module.exports.validateChangePassword = validateChangePassword;

function validateAdminCreate(body = {}) {
  const errors = {};
  const reg = (() => {
    try {
      return validateRegistration(
        { ...body, password: 'Placeholder1!', confirmPassword: 'Placeholder1!' },
        { requireDateOfBirth: true, requireGender: false }
      );
    } catch (e) {
      Object.assign(errors, e.details || {});
      return null;
    }
  })();
  const role = body.role;
  if (!['student', 'employer', 'admin'].includes(role)) errors.role = 'Choose Student, Staff/Employer or Administrator.';
  const organizationName = cleanText(body.organizationName);
  if (role === 'employer' && !organizationName) errors.organizationName = 'Organization name is required for employer accounts.';
  else if (organizationName.length > 160) errors.organizationName = 'Organization name must be 160 characters or fewer.';
  assertValid(errors);
  const { password, ...personal } = reg; // eslint-disable-line no-unused-vars
  return { ...personal, role, organizationName: role === 'employer' ? organizationName : null };
}
module.exports.validateAdminCreate = validateAdminCreate;

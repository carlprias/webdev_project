export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const NAME_RE = /^[\p{L}][\p{L}\s.'-]*$/u;

export const PASSWORD_RULES = [
  { test: (p) => p.length >= 8, label: 'At least 8 characters' },
  { test: (p) => /[a-z]/.test(p), label: 'A lowercase letter' },
  { test: (p) => /[A-Z]/.test(p), label: 'An uppercase letter' },
  { test: (p) => /[0-9]/.test(p), label: 'A number' },
  { test: (p) => /[^A-Za-z0-9]/.test(p), label: 'A special character' },
];

export const passwordScore = (p) => (p ? PASSWORD_RULES.filter((r) => r.test(p)).length : 0);
export const passwordMissing = (p) => PASSWORD_RULES.filter((r) => !r.test(p || '')).map((r) => r.label.toLowerCase());

const phoneDigits = (v) => (v || '').replace(/[\s\-().]/g, '');

const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const ageOnDate = (dateOfBirth, today = localToday()) => {
  const [year, month, day] = dateOfBirth.split('-').map(Number);
  const [currentYear, currentMonth, currentDay] = today.split('-').map(Number);
  return currentYear - year - (currentMonth < month || (currentMonth === month && currentDay < day) ? 1 : 0);
};
export const calculateAge = ageOnDate;

export function validateRegistration(f) {
  const e = {};
  if (!f.firstName.trim()) e.firstName = 'First name is required.';
  else if (!NAME_RE.test(f.firstName.trim())) e.firstName = 'Enter a valid first name.';
  if (!f.lastName.trim()) e.lastName = 'Last name is required.';
  else if (!NAME_RE.test(f.lastName.trim())) e.lastName = 'Enter a valid last name.';
  if (f.middleName.trim() && !NAME_RE.test(f.middleName.trim())) e.middleName = 'Enter a valid middle name or leave it blank.';
  if ('province' in f) {
    if (!f.province.trim()) e.province = 'Province is required.';
    else if (f.province.trim().length > 100) e.province = 'Province must be 100 characters or fewer.';
    if (!f.barangay.trim()) e.barangay = 'Barangay is required.';
    else if (f.barangay.trim().length > 100) e.barangay = 'Barangay must be 100 characters or fewer.';
  } else if (!f.address.trim()) e.address = 'Complete address is required.';
  if (!f.city.trim()) e.city = 'City/Municipality is required.';
  else if (f.city.trim().length > 100) e.city = 'City/Municipality must be 100 characters or fewer.';
  if (!f.contactNumber.trim()) e.contactNumber = 'Contact number is required.';
  else if (!/^\+?[0-9]{7,15}$/.test(phoneDigits(f.contactNumber))) e.contactNumber = 'Enter a valid contact number.';
  if (!f.sex) e.sex = 'Select your sex.';
  if (!f.email.trim()) e.email = 'Email address is required.';
  else if (!EMAIL_RE.test(f.email.trim())) e.email = 'Enter a valid email address.';
  if (!f.dateOfBirth) e.dateOfBirth = 'Date of birth is required.';
  else if (!/^\d{4}-\d{2}-\d{2}$/.test(f.dateOfBirth) || Number.isNaN(new Date(`${f.dateOfBirth}T00:00:00.000Z`).valueOf()) || new Date(`${f.dateOfBirth}T00:00:00.000Z`).toISOString().slice(0, 10) !== f.dateOfBirth) e.dateOfBirth = 'Enter a valid date of birth.';
  else if (f.dateOfBirth > localToday()) e.dateOfBirth = 'Date of birth cannot be in the future.';
  else if (ageOnDate(f.dateOfBirth) < 18) e.dateOfBirth = 'Registration Unsuccessful. You must be at least 18 years old to create an account on this platform.';
  if (!f.password) e.password = 'Password is required.';
  else if (passwordMissing(f.password).length) e.password = `Password needs ${passwordMissing(f.password).join(', ')}.`;
  if (!f.confirmPassword) e.confirmPassword = 'Confirm your password.';
  else if (f.confirmPassword !== f.password) e.confirmPassword = 'Passwords do not match.';
  return e;
}

/** Personal-information subset of the registration rules (no email or password). Email is checked only when present (admin create). */
export function validatePersonal(f) {
  const hasEmail = typeof f.email === 'string';
  const all = validateRegistration({ ...f, email: hasEmail ? f.email : 'placeholder@example.com', password: 'Placeholder1!', confirmPassword: 'Placeholder1!' });
  delete all.password;
  delete all.confirmPassword;
  delete all.dateOfBirth;
  if (!hasEmail) delete all.email;
  return all;
}

export { localToday };

/** Mirrors the server's posting rules. `complete` is true when the posting will be published. */
export function validatePostingForm(f, { complete, today = localToday() }) {
  const e = {};
  if (!f.title.trim()) e.title = 'Title is required.';
  else if (f.title.trim().length > 200) e.title = 'Title must be 200 characters or fewer.';
  if (!f.opportunityType) e.opportunityType = 'Choose Job or Internship.';
  if (f.openingDate && f.deadline && f.deadline < f.openingDate) e.deadline = 'The deadline cannot be before the opening date.';
  if (f.availablePositions !== '' && (!Number.isInteger(Number(f.availablePositions)) || Number(f.availablePositions) < 1 || Number(f.availablePositions) > 1000)) {
    e.availablePositions = 'Enter a whole number from 1 to 1000.';
  }
  const hasSalaryFrom = f.salaryFrom !== '' && f.salaryFrom !== null && f.salaryFrom !== undefined;
  const hasSalaryTo = f.salaryTo !== '' && f.salaryTo !== null && f.salaryTo !== undefined;
  if (f.legacySalaryOrAllowance && !hasSalaryFrom && !hasSalaryTo) {
    e.salaryFrom = 'Enter a numeric range to replace the existing text-only value.';
  } else if (hasSalaryFrom !== hasSalaryTo) {
    e[hasSalaryFrom ? 'salaryTo' : 'salaryFrom'] = 'Enter both amounts to set a range.';
  } else if (hasSalaryFrom && hasSalaryTo) {
    const from = Number(f.salaryFrom);
    const to = Number(f.salaryTo);
    if (!Number.isSafeInteger(from) || from < 0) e.salaryFrom = 'Enter a non-negative whole number.';
    if (!Number.isSafeInteger(to) || to < 0) e.salaryTo = 'Enter a non-negative whole number.';
    if (!e.salaryFrom && !e.salaryTo && to < from) e.salaryTo = 'The upper amount must be at least the starting amount.';
  }
  if (complete) {
    const need = {
      description: 'Description is required before publishing.',
      responsibilities: 'Responsibilities are required before publishing.',
      qualifications: 'Qualifications are required before publishing.',
      educationalRequirements: 'Educational requirements are required before publishing.',
      employmentType: 'Employment type is required before publishing.',
      workLocation: 'Work location is required before publishing.',
      deadline: 'Application deadline is required before publishing.',
    };
    Object.entries(need).forEach(([k, msg]) => { if (!String(f[k] || '').trim() && !e[k]) e[k] = msg; });
    if (!f.requiredSkills.length) e.requiredSkills = 'Add at least one required skill before publishing.';
    if (f.deadline && !e.deadline && f.deadline < today) e.deadline = 'Choose a deadline of today or later.';
  }
  return e;
}

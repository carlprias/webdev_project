const { cleanText, cleanMultiline, assertValid } = require('./common');

const TYPES = ['job', 'internship'];
const EMPLOYMENT = ['internship', 'full_time', 'part_time', 'temporary'];
const ARRANGEMENTS = ['on_site', 'remote', 'hybrid'];
const ISO = /^\d{4}-\d{2}-\d{2}$/;

const validDate = (v) => {
  if (typeof v !== 'string' || !ISO.test(v)) return false;
  const [y, m, d] = v.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
};

function cleanList(raw, maxItems, maxLen) {
  if (raw === undefined || raw === null) return { list: [] };
  if (!Array.isArray(raw)) return { error: 'Must be a list.' };
  const seen = new Set();
  const list = [];
  for (const item of raw) {
    const s = cleanText(item);
    if (!s) continue;
    if (s.length > maxLen) return { error: `Each entry must be ${maxLen} characters or fewer.` };
    if (!seen.has(s.toLowerCase())) { seen.add(s.toLowerCase()); list.push(s); }
  }
  if (list.length > maxItems) return { error: `Add at most ${maxItems} entries.` };
  return { list };
}

function parseAmount(raw, field, errors) {
  if (raw === undefined || raw === null || raw === '') return null;
  if (!(typeof raw === 'number' && Number.isSafeInteger(raw) || typeof raw === 'string' && /^\d+$/.test(raw))) {
    errors[field] = 'Enter a non-negative whole number.';
    return null;
  }
  const amount = Number(raw);
  if (!Number.isSafeInteger(amount) || amount < 0) {
    errors[field] = 'Enter a non-negative whole number.';
    return null;
  }
  return amount;
}

const formatAmount = (amount) => amount.toLocaleString('en-PH');

/**
 * Validates a posting. `complete` means the posting will be published (open or closed), so every required
 * field must be present. A draft only needs a title and an opportunity type.
 * `today` is the database's current date (YYYY-MM-DD). `requireFutureDeadline` applies when the result is open.
 */
function validatePosting(body = {}, { complete, requireFutureDeadline, today }) {
  const errors = {};
  const skills = cleanList(body.requiredSkills, 30, 50);
  const docs = cleanList(body.requiredDocuments, 15, 100);
  const salaryFrom = parseAmount(body.salaryFrom, 'salaryFrom', errors);
  const salaryTo = parseAmount(body.salaryTo, 'salaryTo', errors);

  if (body.salaryOrAllowance !== undefined && body.salaryOrAllowance !== null && body.salaryOrAllowance !== '') {
    errors.salaryOrAllowance = 'Enter compensation using the numeric range fields.';
  }
  if (salaryFrom !== null && salaryTo === null && !errors.salaryTo) errors.salaryTo = 'Enter both amounts to set a range.';
  if (salaryTo !== null && salaryFrom === null && !errors.salaryFrom) errors.salaryFrom = 'Enter both amounts to set a range.';
  if (salaryFrom !== null && salaryTo !== null && salaryTo < salaryFrom) {
    errors.salaryTo = 'The upper amount must be at least the starting amount.';
  }

  const d = {
    title: cleanText(body.title),
    opportunityType: body.opportunityType,
    description: cleanMultiline(body.description) || null,
    responsibilities: cleanMultiline(body.responsibilities) || null,
    qualifications: cleanMultiline(body.qualifications) || null,
    educationalRequirements: cleanMultiline(body.educationalRequirements) || null,
    requiredSkills: skills.list || [],
    requiredDocuments: docs.list || [],
    employmentType: body.employmentType || null,
    workLocation: cleanText(body.workLocation) || null,
    workArrangement: body.workArrangement || null,
    internshipDuration: cleanText(body.internshipDuration) || null,
    salaryOrAllowance: salaryFrom === null || salaryTo === null ? null : `PHP ${formatAmount(salaryFrom)} - PHP ${formatAmount(salaryTo)}`,
    availablePositions: body.availablePositions === '' || body.availablePositions === null || body.availablePositions === undefined ? null : Number(body.availablePositions),
    openingDate: body.openingDate || null,
    deadline: body.deadline || null,
  };

  if (!d.title) errors.title = 'Title is required.';
  else if (d.title.length > 200) errors.title = 'Title must be 200 characters or fewer.';
  if (!TYPES.includes(d.opportunityType)) errors.opportunityType = 'Choose Job or Internship.';
  if (skills.error) errors.requiredSkills = skills.error;
  if (docs.error) errors.requiredDocuments = docs.error;

  if (d.employmentType && !EMPLOYMENT.includes(d.employmentType)) errors.employmentType = 'Choose a valid employment type.';
  else if (d.employmentType && TYPES.includes(d.opportunityType)) {
    if (d.opportunityType === 'internship' && d.employmentType !== 'internship') errors.employmentType = 'An internship must use the Internship employment type.';
    if (d.opportunityType === 'job' && d.employmentType === 'internship') errors.employmentType = 'A job must be full-time, part-time or temporary.';
  }
  if (d.workArrangement && !ARRANGEMENTS.includes(d.workArrangement)) errors.workArrangement = 'Choose a valid work arrangement.';
  if (d.workLocation && d.workLocation.length > 200) errors.workLocation = 'Location must be 200 characters or fewer.';
  if (d.internshipDuration && d.internshipDuration.length > 80) errors.internshipDuration = 'Must be 80 characters or fewer.';
  for (const f of ['description', 'responsibilities', 'qualifications', 'educationalRequirements']) {
    if (d[f] && d[f].length > 10000) errors[f] = 'Must be 10,000 characters or fewer.';
  }
  if (d.availablePositions !== null && (!Number.isInteger(d.availablePositions) || d.availablePositions < 1 || d.availablePositions > 1000)) {
    errors.availablePositions = 'Enter a whole number from 1 to 1000.';
  }

  if (d.openingDate && !validDate(d.openingDate)) errors.openingDate = 'Enter a valid date.';
  if (d.deadline && !validDate(d.deadline)) errors.deadline = 'Enter a valid date.';
  if (!errors.openingDate && !errors.deadline && d.openingDate && d.deadline && d.deadline < d.openingDate) {
    errors.deadline = 'The deadline cannot be before the opening date.';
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
    for (const [f, msg] of Object.entries(need)) if (!d[f] && !errors[f]) errors[f] = msg;
    if (!d.requiredSkills.length && !errors.requiredSkills) errors.requiredSkills = 'Add at least one required skill before publishing.';
    if (requireFutureDeadline && d.deadline && !errors.deadline && d.deadline < today) errors.deadline = 'Choose a deadline of today or later.';
  }

  assertValid(errors);
  return { ...d, openingDate: d.openingDate || today };
}

module.exports = { validatePosting, validDate, TYPES, EMPLOYMENT, ARRANGEMENTS };

const { cleanText, assertValid } = require('./common');

const MAX = { education: 10, experience: 15, certifications: 15, skills: 40 };
const year = (v) => (v === '' || v === null || v === undefined ? null : Number(v));
const validYear = (y) => Number.isInteger(y) && y >= 1950 && y <= 2100;
const isoDate = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : null);

function validateStudentProfile(body = {}) {
  const errors = {};

  // skills
  let skills = [];
  if (!Array.isArray(body.skills)) errors.skills = 'Skills must be a list.';
  else {
    const seen = new Set();
    for (const raw of body.skills) {
      const s = cleanText(raw);
      if (!s) continue;
      if (s.length > 50) { errors.skills = 'Each skill must be 50 characters or fewer.'; break; }
      if (!seen.has(s.toLowerCase())) { seen.add(s.toLowerCase()); skills.push(s); }
    }
    if (skills.length > MAX.skills) errors.skills = `Add at most ${MAX.skills} skills.`;
  }

  // education
  const education = [];
  if (!Array.isArray(body.educationalBackground)) errors.educationalBackground = 'Education must be a list.';
  else if (body.educationalBackground.length > MAX.education) errors.educationalBackground = `Add at most ${MAX.education} entries.`;
  else {
    body.educationalBackground.forEach((e, i) => {
      const item = {
        institution: cleanText(e?.institution), degree: cleanText(e?.degree), fieldOfStudy: cleanText(e?.fieldOfStudy),
        startYear: year(e?.startYear), endYear: year(e?.endYear),
      };
      if (!item.institution) errors[`educationalBackground.${i}`] = 'School or institution is required.';
      else if (item.institution.length > 160 || item.degree.length > 160 || item.fieldOfStudy.length > 160) errors[`educationalBackground.${i}`] = 'Entries must be 160 characters or fewer.';
      else if ((item.startYear !== null && !validYear(item.startYear)) || (item.endYear !== null && !validYear(item.endYear))) errors[`educationalBackground.${i}`] = 'Enter valid years (1950–2100).';
      else if (item.startYear !== null && item.endYear !== null && item.endYear < item.startYear) errors[`educationalBackground.${i}`] = 'End year cannot be before start year.';
      education.push(item);
    });
  }

  // work experience
  const experience = [];
  if (!Array.isArray(body.workExperience)) errors.workExperience = 'Work experience must be a list.';
  else if (body.workExperience.length > MAX.experience) errors.workExperience = `Add at most ${MAX.experience} entries.`;
  else {
    body.workExperience.forEach((e, i) => {
      const current = e?.current === true;
      const item = {
        company: cleanText(e?.company), position: cleanText(e?.position),
        startDate: e?.startDate ? isoDate(e.startDate) : null,
        endDate: current || !e?.endDate ? null : isoDate(e.endDate),
        current, description: cleanText(e?.description),
      };
      const key = `workExperience.${i}`;
      if (!item.company || !item.position) errors[key] = 'Company and position are required.';
      else if (item.company.length > 160 || item.position.length > 160) errors[key] = 'Company and position must be 160 characters or fewer.';
      else if (item.description.length > 1000) errors[key] = 'Description must be 1000 characters or fewer.';
      else if ((e?.startDate && !item.startDate) || (e?.endDate && !current && !item.endDate)) errors[key] = 'Enter valid dates.';
      else if (item.startDate && item.endDate && item.endDate < item.startDate) errors[key] = 'End date cannot be before start date.';
      experience.push(item);
    });
  }

  // certifications
  const certifications = [];
  if (!Array.isArray(body.certifications)) errors.certifications = 'Certifications must be a list.';
  else if (body.certifications.length > MAX.certifications) errors.certifications = `Add at most ${MAX.certifications} entries.`;
  else {
    body.certifications.forEach((c, i) => {
      const item = { name: cleanText(c?.name), issuer: cleanText(c?.issuer), yearIssued: year(c?.yearIssued), description: cleanText(c?.description), certificateDocumentId: Number.isInteger(Number(c?.certificateDocumentId)) && Number(c?.certificateDocumentId) > 0 ? Number(c.certificateDocumentId) : null };
      const key = `certifications.${i}`;
      if (!item.name) errors[key] = 'Certification or achievement name is required.';
      else if (item.name.length > 160 || item.issuer.length > 160) errors[key] = 'Entries must be 160 characters or fewer.';
      else if (item.description.length > 500) errors[key] = 'Description must be 500 characters or fewer.';
      else if (item.yearIssued !== null && !validYear(item.yearIssued)) errors[key] = 'Enter a valid year.';
      certifications.push(item);
    });
  }

  assertValid(errors);
  return { skills, educationalBackground: education, workExperience: experience, certifications };
}

function validateEmployerProfile(body = {}) {
  const errors = {};
  const data = {
    organizationName: cleanText(body.organizationName),
    organizationDescription: cleanText(body.organizationDescription) || null,
    organizationAddress: cleanText(body.organizationAddress) || null,
    contactPerson: cleanText(body.contactPerson) || null,
    businessEmail: cleanText(body.businessEmail) || null,
    businessPhone: cleanText(body.businessPhone) || null,
    industry: cleanText(body.industry) || null,
    website: cleanText(body.website) || null,
  };
  if (!data.organizationName) errors.organizationName = 'Organization name is required.';
  else if (data.organizationName.length > 160) errors.organizationName = 'Organization name must be 160 characters or fewer.';
  if (data.organizationDescription && data.organizationDescription.length > 3000) errors.organizationDescription = 'Description must be 3000 characters or fewer.';
  if (data.organizationAddress && data.organizationAddress.length > 255) errors.organizationAddress = 'Address must be 255 characters or fewer.';
  if (data.contactPerson && data.contactPerson.length > 160) errors.contactPerson = 'Contact person must be 160 characters or fewer.';
  if (data.businessEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.businessEmail)) errors.businessEmail = 'Enter a valid business email address.';
  if (data.businessPhone && !/^[+\d().\s-]{7,20}$/.test(data.businessPhone)) errors.businessPhone = 'Enter a valid contact number.';
  if (data.industry && data.industry.length > 120) errors.industry = 'Industry must be 120 characters or fewer.';
  if (data.website && !/^https?:\/\//i.test(data.website)) data.website = `https://${data.website}`;
  if (data.website && (data.website.length > 255 || !/^https?:\/\/[^\s.]+(?:\.[^\s.]+)+/i.test(data.website))) errors.website = 'Enter a valid website address.';
  assertValid(errors);
  return data;
}

module.exports = { validateStudentProfile, validateEmployerProfile };

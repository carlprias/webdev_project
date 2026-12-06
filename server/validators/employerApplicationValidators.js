const { cleanText, assertValid } = require('./common');

function validateEmployerApplication(body = {}) {
  const fields = {
    organizationName: [body.organizationName, 'Company or business name', 160],
    contactPerson: [body.contactPerson, 'Employer full name', 160],
    businessEmail: [body.businessEmail, 'Business email address', 254],
    businessPhone: [body.businessPhone, 'Contact number', 20],
    organizationAddress: [body.organizationAddress, 'Company address', 255],
    industry: [body.industry, 'Industry or category', 120],
    organizationDescription: [body.organizationDescription, 'Company description', 3000],
  };
  const data = {};
  const errors = {};
  for (const [key, [value, label, max]] of Object.entries(fields)) {
    data[key] = cleanText(value);
    if (!data[key]) errors[key] = `${label} is required.`;
    else if (data[key].length > max) errors[key] = `${label} must be ${max} characters or fewer.`;
  }
  if (data.businessEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.businessEmail)) errors.businessEmail = 'Enter a valid business email address.';
  if (data.businessPhone && !/^[+\d().\s-]{7,20}$/.test(data.businessPhone)) errors.businessPhone = 'Enter a valid contact number.';
  data.website = cleanText(body.website) || null;
  if (data.website && data.website.length > 255) errors.website = 'Website must be 255 characters or fewer.';
  if (data.website && !/^https?:\/\//i.test(data.website)) data.website = `https://${data.website}`;
  if (data.website && !/^https?:\/\/[^\s.]+(?:\.[^\s.]+)+/i.test(data.website)) errors.website = 'Enter a valid website address.';
  assertValid(errors);
  return data;
}

module.exports = { validateEmployerApplication };

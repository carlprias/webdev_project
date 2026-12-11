const { cleanText, cleanMultiline, assertValid } = require('./common');

const MAX_DOCUMENTS = 8;
const MAX_SELFIE_BYTES = 2 * 1024 * 1024;
const RESUME_LABEL = /^(resume|cv|curriculum vitae)\b/i;
const COVER_LETTER_LABEL = /^cover letter\b/i;

function validateApplicationInput(body = {}, files = {}) {
  const errors = {};
  const jobPostingId = String(body.jobPostingId || '');
  if (!/^\d{1,18}$/.test(jobPostingId)) errors.jobPostingId = 'Choose an opportunity to apply for.';

  const resumeSource = body.resumeSource;
  if (!['profile', 'upload'].includes(resumeSource)) errors.resume = 'Choose a resume.';
  const uploadedResume = (files.resume || [])[0] || null;
  if (resumeSource === 'upload' && !uploadedResume) errors.resume = 'Upload a resume file.';

  const selfie = (files.selfie || [])[0] || null;
  if (!selfie) errors.selfie = 'Add a selfie for this application.';
  else {
    const selfieOriginalName = selfie.originalname || selfie.originalName || 'applicant.jpg';
    selfie.originalname = selfieOriginalName;
    const ext = require('path').extname(selfieOriginalName).toLowerCase();
    if (!['.jpg', '.jpeg', '.png'].includes(ext)) errors.selfie = 'Choose a JPG or PNG selfie image.';
    else if (selfie.size > MAX_SELFIE_BYTES) errors.selfie = 'The selfie must be 2 MB or smaller.';
  }
  const selfieConsent = body.selfieConsent === 'true';
  if (!selfieConsent) errors.selfieConsent = 'Consent is required to attach your selfie to this application.';

  const coverLetter = cleanMultiline(body.coverLetter);
  const additionalInformation = cleanMultiline(body.additionalInformation);
  if (coverLetter.length > 5000) errors.coverLetter = 'The cover letter must be 5,000 characters or fewer.';
  if (additionalInformation.length > 2000) errors.additionalInformation = 'Additional information must be 2,000 characters or fewer.';

  const docFiles = files.documents || [];
  const labels = [].concat(body.documentLabels === undefined ? [] : body.documentLabels).map((l) => cleanText(l));
  if (docFiles.length > MAX_DOCUMENTS) errors.documents = `Attach at most ${MAX_DOCUMENTS} supporting documents.`;
  else if (labels.length !== docFiles.length) errors.documents = 'Each supporting document needs a label.';
  else if (labels.some((l) => l.length > 100)) errors.documents = 'Document labels must be 100 characters or fewer.';
  const libraryDocumentIds = [...new Set([].concat(body.libraryDocumentIds === undefined ? [] : body.libraryDocumentIds).map(String).filter((v) => v !== ''))];
  if (libraryDocumentIds.some((v) => !/^\d{1,18}$/.test(v))) errors.documents = 'One of the saved documents is not valid.';
  else if (!errors.documents && docFiles.length + libraryDocumentIds.length > MAX_DOCUMENTS) errors.documents = `Attach at most ${MAX_DOCUMENTS} supporting documents.`;
  const documents = docFiles.map((f, i) => ({ ...f, label: labels[i] || 'Other' }));

  assertValid(errors);
  return { jobPostingId, resumeSource, coverLetter: coverLetter || null, additionalInformation: additionalInformation || null, documents, libraryDocumentIds, selfie, selfieConsent };
}

/** Which of the posting's required documents are still missing? The resume covers "Resume/CV"; a written cover letter covers "Cover letter". */
function missingRequiredDocuments(required, { coverLetter, documents }) {
  const have = new Set(documents.map((d) => d.label.toLowerCase()));
  return (required || []).filter((label) => {
    if (RESUME_LABEL.test(label)) return false;
    if (COVER_LETTER_LABEL.test(label) && coverLetter) return false;
    return !have.has(label.toLowerCase());
  });
}

module.exports = { validateApplicationInput, missingRequiredDocuments, MAX_DOCUMENTS, MAX_SELFIE_BYTES };

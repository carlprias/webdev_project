export const DOC_EXTENSIONS = ['.pdf', '.doc', '.docx', '.jpg', '.jpeg', '.png'];
export const MAX_FILE_MB = 5;
export const MAX_DOCUMENTS = 8;

export const isResumeLabel = (l) => /^(resume|cv|curriculum vitae)\b/i.test(l);
export const isCoverLetterLabel = (l) => /^cover letter\b/i.test(l);

/** Browser-side check; the server repeats it and also inspects the file contents. */
export function checkFile(file) {
  if (!file) return null;
  const ext = `.${file.name.split('.').pop().toLowerCase()}`;
  if (!DOC_EXTENSIONS.includes(ext)) return `${file.name}: choose a PDF, DOC, DOCX, JPG or PNG file.`;
  if (file.size > MAX_FILE_MB * 1024 * 1024) return `${file.name}: the file is larger than ${MAX_FILE_MB} MB.`;
  return null;
}

/** Same rule as the server: the resume covers "Resume/CV"; a written cover letter covers "Cover letter". */
export function missingRequiredDocuments(required, { coverLetter, uploadedLabels }) {
  const have = new Set(uploadedLabels.map((l) => l.toLowerCase()));
  return (required || []).filter((label) => {
    if (isResumeLabel(label)) return false;
    if (isCoverLetterLabel(label) && coverLetter && coverLetter.trim()) return false;
    return !have.has(label.toLowerCase());
  });
}

export function buildApplicationFormData({ jobId, resumeSource, resumeFile, coverLetter, additionalInformation, documents, libraryDocumentIds = [], selfie, selfieConsent }) {
  const f = new FormData();
  f.append('jobPostingId', String(jobId));
  f.append('resumeSource', resumeSource);
  f.append('coverLetter', coverLetter || '');
  f.append('additionalInformation', additionalInformation || '');
  f.append('selfieConsent', selfieConsent ? 'true' : 'false');
  if (selfie) f.append('selfie', selfie, selfie.name || 'application-selfie.jpg');
  if (resumeSource === 'upload' && resumeFile) f.append('resume', resumeFile);
  documents.forEach((d) => { f.append('documentLabels', d.label); f.append('documents', d.file); });
  libraryDocumentIds.forEach((id) => f.append('libraryDocumentIds', String(id)));
  return f;
}

export function checkSelfieFile(file) {
  if (!file) return 'Take or upload a selfie before continuing.';
  const ext = `.${String(file.name || '').split('.').pop().toLowerCase()}`;
  const mime = String(file.type || '').toLowerCase();
  const validExt = ['.jpg', '.jpeg', '.png'].includes(ext);
  const validMime = !mime || mime === 'application/octet-stream' || mime === 'image/jpeg' || mime === 'image/pjpeg' || mime === 'image/png';
  if (!validExt || (mime && !validMime)) return 'Choose a JPG or PNG image.';
  if (file.size > 2 * 1024 * 1024) return 'The selfie must be 2 MB or smaller.';
  return null;
}

export function normalizeSelfieFile(file) {
  if (!file) return null;
  const ext = `.${String(file.name || '').split('.').pop().toLowerCase()}`;
  const mime = ext === '.png' ? 'image/png' : 'image/jpeg';
  return file.type === mime ? file : new File([file], file.name || 'application-selfie.jpg', { type: mime });
}

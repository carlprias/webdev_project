import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Alert from '../common/Alert';
import Button from '../common/Button';
import TextAreaField from '../forms/TextAreaField';
import TextField from '../forms/TextField';
import { applicationService } from '../../services/applicationService';
import { studentService } from '../../services/profileService';
import { fileUrls } from '../../services/profileService';
import { parseApiError } from '../../utils/errors';
import {
  DOC_EXTENSIONS, MAX_DOCUMENTS, MAX_FILE_MB, buildApplicationFormData, checkFile, checkSelfieFile, normalizeSelfieFile,
  isCoverLetterLabel, isResumeLabel, missingRequiredDocuments,
} from '../../utils/applications';
import { ARRANGEMENT_LABELS, EMPLOYMENT_LABELS, TYPE_LABELS, deadlineInfo, formatDate } from '../../utils/format';

const STEPS = ['Opportunity', 'Resume', 'Documents', 'Details', 'Selfie', 'Review'];
const ACCEPT = DOC_EXTENSIONS.join(',');

function FilePicker({ id, label, file, onChange, error, hint }) {
  const ref = useRef(null);
  return (
    <div className={`field${error ? ' has-error' : ''}`}>
      <span className="label" id={`${id}-l`}>{label}</span>
      <div className="upload-row">
        <input id={id} ref={ref} className="sr-only" type="file" accept={ACCEPT} aria-labelledby={`${id}-l`}
          onChange={(e) => { const f = e.target.files?.[0] || null; onChange(f); }} />
        <label htmlFor={id} className="btn btn-secondary btn-sm">{file ? 'Replace file' : 'Choose file'}</label>
        <span className="upload-name">{file ? file.name : 'No file chosen'}</span>
        {file && <Button variant="ghost" small onClick={() => { if (ref.current) ref.current.value = ''; onChange(null); }}>Remove</Button>}
      </div>
      {error ? <p className="field-error">{error}</p> : hint ? <p className="field-hint">{hint}</p> : null}
    </div>
  );
}

/**
 * Six-step application flow. All files stay in the browser until the final confirmation, which sends one request;
 * the server validates and stores everything in a single transaction.
 */
export default function ApplicationWizard({ job, user, hasProfileResume, basePath }) {
  const [step, setStep] = useState(0);
  const [resumeSource, setResumeSource] = useState(hasProfileResume ? 'profile' : 'upload');
  const [resumeFile, setResumeFile] = useState(null);
  const [requiredFiles, setRequiredFiles] = useState({});
  const [extraDocs, setExtraDocs] = useState([]);
  const [library, setLibrary] = useState([]);
  const [pickedIds, setPickedIds] = useState([]);
  const [coverLetter, setCoverLetter] = useState('');
  const [additionalInformation, setAdditionalInformation] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [selfieConsent, setSelfieConsent] = useState(false);
  const [selfie, setSelfie] = useState(null);
  const [selfiePreview, setSelfiePreview] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null);
  const heading = useRef(null);
  const nextExtraId = useRef(1);

  useEffect(() => { heading.current?.focus(); }, [step, result]);
  useEffect(() => {
    if (cameraActive && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch(() => {});
    }
  }, [cameraActive]);
  useEffect(() => {
    if (!selfie) { setSelfiePreview(''); return undefined; }
    if (typeof URL.createObjectURL !== 'function') { setSelfiePreview(''); return undefined; }
    const url = URL.createObjectURL(selfie);
    setSelfiePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [selfie]);
  useEffect(() => () => streamRef.current?.getTracks().forEach((track) => track.stop()), []);
  // The document library is optional; if it cannot be loaded the student can still upload files.
  useEffect(() => { let on = true; studentService.listDocuments?.()?.then((r) => { if (on) setLibrary(r?.documents || []); }).catch(() => {}); return () => { on = false; }; }, []);

  const needed = (job.requiredDocuments || []).filter((l) => !isResumeLabel(l));
  const coverLetterIsRequired = needed.some(isCoverLetterLabel);
  const pickedDocs = library.filter((d) => pickedIds.includes(d.id));
  const documents = [
    ...needed.filter((l) => requiredFiles[l]).map((l) => ({ label: l, file: requiredFiles[l] })),
    ...extraDocs.filter((d) => d.file).map((d) => ({ label: d.label.trim() || 'Other', file: d.file })),
  ];
  const allLabels = [...documents.map((d) => d.label), ...pickedDocs.map((d) => d.label)];
  const totalDocs = documents.length + pickedDocs.length;

  const validateStep = (s) => {
    const e = {};
    if (s === 1) {
      if (resumeSource === 'upload') {
        if (!resumeFile) e.resume = 'Choose a resume file to upload.';
        else if (checkFile(resumeFile)) e.resume = checkFile(resumeFile);
      } else if (!hasProfileResume) e.resume = 'Your profile has no resume. Upload one for this application.';
    }
    if (s === 2) {
      documents.forEach((d) => { const m = checkFile(d.file); if (m && !e.documents) e.documents = m; });
      const missing = missingRequiredDocuments(job.requiredDocuments, { coverLetter, uploadedLabels: allLabels });
      // A written cover letter (next step) also covers "Cover letter", so only flag it here when it can't be.
      const hardMissing = missing.filter((l) => !isCoverLetterLabel(l));
      if (hardMissing.length) e.documents = `Attach: ${hardMissing.join(', ')}.`;
      if (totalDocs > MAX_DOCUMENTS) e.documents = `Attach at most ${MAX_DOCUMENTS} documents.`;
    }
    if (s === 3) {
      if (coverLetter.length > 5000) e.coverLetter = 'The cover letter must be 5,000 characters or fewer.';
      if (additionalInformation.length > 2000) e.additionalInformation = 'Additional information must be 2,000 characters or fewer.';
      const missing = missingRequiredDocuments(job.requiredDocuments, { coverLetter, uploadedLabels: allLabels });
      if (missing.some(isCoverLetterLabel)) e.coverLetter = 'This posting requires a cover letter. Write one here, or attach it on the Documents step.';
    }
    if (s === 4) {
      const selfieError = checkSelfieFile(selfie);
      if (selfieError) e.selfie = selfieError;
      if (!selfieConsent) e.selfieConsent = 'Consent is required to attach your selfie.';
    }
    return e;
  };

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setCameraActive(false);
    setCameraReady(false);
  };

  const openCamera = async () => {
    setCameraError('');
    if (!selfieConsent) { setErrors((current) => ({ ...current, selfieConsent: 'Please consent before using the camera or uploading a selfie.' })); return; }
    if (!navigator.mediaDevices?.getUserMedia) { setCameraError('Camera access is required to take a selfie. You may upload an existing photo instead.'); return; }
    try {
      streamRef.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'user' } }, audio: false });
      setCameraActive(true);
    } catch {
      setCameraError('Camera access is required to take a selfie. You may upload an existing photo instead.');
    }
  };

  const captureSelfie = () => {
    const video = videoRef.current;
    if (!video?.videoWidth || !video?.videoHeight) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext('2d');
    if (!context) { setCameraError('Could not capture the photo. Please try uploading an image instead.'); return; }
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (!blob) { setCameraError('Could not capture the photo. Please try again or upload an image.'); return; }
      setSelfie(new File([blob], 'application-selfie.jpg', { type: 'image/jpeg' }));
      setErrors((current) => ({ ...current, selfie: undefined }));
      setCameraError('');
      stopCamera();
    }, 'image/jpeg', 0.9);
  };

  const chooseSelfie = (event) => {
    const file = event.target.files?.[0] || null;
    setCameraError('');
    if (!file) return;
    const selfieError = checkSelfieFile(file);
    if (selfieError) {
      setErrors((current) => ({ ...current, selfie: selfieError }));
      event.target.value = '';
      return;
    }
    stopCamera();
    setSelfie(normalizeSelfieFile(file));
    setErrors((current) => ({ ...current, selfie: undefined }));
    event.target.value = '';
  };

  const clearSelfie = () => {
    setSelfie(null);
    setErrors((current) => ({ ...current, selfie: undefined }));
    setCameraError('');
  };

  const go = (target) => {
    if (target > step) {
      for (let s = step; s < target; s += 1) {
        const found = validateStep(s);
        if (Object.keys(found).length) { setErrors(found); setStep(s); return; }
      }
    }
    setErrors({});
    setFormError('');
    setStep(target);
  };

  const submit = async () => {
    const found = { ...validateStep(1), ...validateStep(2), ...validateStep(3), ...validateStep(4) };
    if (Object.keys(found).length) { setErrors(found); setFormError('Some required items are missing. Please review the highlighted steps.'); setStep(found.resume ? 1 : found.documents ? 2 : found.selfie || found.selfieConsent ? 4 : 3); return; }
    setSubmitting(true);
    setFormError('');
    try {
      const res = await applicationService.submit(buildApplicationFormData({ jobId: job.id, resumeSource, resumeFile, coverLetter, additionalInformation, documents, libraryDocumentIds: pickedIds, selfie, selfieConsent }));
      setResult(res.application);
    } catch (err) {
      const p = parseApiError(err);
      const fe = { ...p.fieldErrors };
      if (p.code === 'VALIDATION_ERROR' && p.data) Object.assign(fe, p.data);
      setErrors(fe);
      const fieldDetails = Object.entries(fe).map(([, detail]) => detail).filter(Boolean);
      setFormError(fieldDetails.length ? `${p.message} ${fieldDetails.join(' ')}` : p.message);
      if (fe.resume) setStep(1); else if (fe.documents) setStep(2); else if (fe.selfie || fe.selfieConsent) setStep(4); else if (fe.coverLetter || fe.additionalInformation) setStep(3);
    } finally {
      setSubmitting(false);
    }
  };

  // ----- Confirmation -----
  if (result) {
    return (
      <div className="card confirmation" role="status">
        <h1 ref={heading} tabIndex={-1}>Application Submitted Successfully!</h1>
        <p className="muted">Your application for <strong>{result.job.title}</strong> at {result.job.organizationName} was received.</p>
        <div className="reference-box">
          <span className="reference-label">Application reference number</span>
          <strong className="reference-value">{result.reference}</strong>
          <span className="muted">Submitted {new Date(result.appliedAt).toLocaleString()} · Status: Pending</span>
        </div>
        {result.documents.length > 0 && (
          <>
            <h2>Documents sent</h2>
            <ul className="plain-list">{result.documents.map((d) => <li key={d.id}>{d.type}: {d.name}</li>)}</ul>
          </>
        )}
        <p className="muted">{user.role === 'student' ? 'Your application has been sent to the employer. You can monitor its status through My applications. Keep your reference number.' : 'Your application has been sent to the employer. Keep your reference number to check its status.'}</p>
        <div className="hero-actions">
          <Link className="btn btn-primary" to={`${basePath}/${job.id}`}>Back to the opportunity</Link>
          <Link className="btn btn-secondary" to={basePath}>Browse more opportunities</Link>
        </div>
      </div>
    );
  }

  const deadline = deadlineInfo(job.deadline, job.status);
  const resumeSummary = resumeSource === 'profile' ? 'Your profile resume' : resumeFile?.name;
  const unknown = (v) => (v === undefined || v === null || v === '' ? 'Not provided' : v);

  return (
    <div className="wizard">
      <p><Link to={`${basePath}/${job.id}`}>← Back to the opportunity</Link></p>
      <h1 className="wizard-title">Apply: {job.title}</h1>
      <p className="muted">{job.organization.name}</p>
      {job.application?.resubmissionAllowed && (
        <Alert type="info">An administrator allowed you to resubmit. Your new application replaces the files you sent before.</Alert>
      )}

      <ol className="stepper" aria-label="Application steps">
        {STEPS.map((name, i) => (
          <li key={name} className={i === step ? 'current' : i < step ? 'done' : ''} aria-current={i === step ? 'step' : undefined}>
            <button type="button" onClick={() => go(i)} disabled={i > step}>
              <span className="step-num">{i < step ? '✓' : i + 1}</span><span className="step-name">{name}</span>
            </button>
          </li>
        ))}
      </ol>

      <section className="card wizard-card" aria-labelledby="step-h">
        <h2 id="step-h" ref={heading} tabIndex={-1}>{['Review the opportunity', 'Choose your resume', 'Supporting documents', 'Cover letter and details', 'Take a selfie', 'Review and submit'][step]}</h2>
        <Alert type="error">{formError}</Alert>

        {step === 0 && (
          <div className="stack">
            <dl className="detail-grid">
              <div><dt>Category</dt><dd>{TYPE_LABELS[job.opportunityType]}</dd></div>
              <div><dt>Employment type</dt><dd>{EMPLOYMENT_LABELS[job.employmentType]}</dd></div>
              <div><dt>Location</dt><dd>{job.workLocation}</dd></div>
              {job.workArrangement && <div><dt>Work arrangement</dt><dd>{ARRANGEMENT_LABELS[job.workArrangement]}</dd></div>}
              {job.salaryOrAllowance && <div><dt>Salary or allowance</dt><dd>{job.salaryOrAllowance}</dd></div>}
              <div><dt>Application deadline</dt><dd>{formatDate(job.deadline)} <span className={deadline.urgent ? 'deadline-urgent' : 'muted'}>({deadline.text})</span></dd></div>
            </dl>
            <div>
              <h3>Your application profile</h3>
              <dl className="detail-grid">
                <div><dt>Full name</dt><dd>{user.firstName} {user.lastName}</dd></div>
                <div><dt>Email</dt><dd>{user.email}</dd></div>
                <div><dt>Contact number</dt><dd>{user.contactNumber || 'Not provided'}</dd></div>
                <div><dt>Date of birth</dt><dd>{user.dateOfBirth || 'Not provided'}</dd></div>
                <div><dt>Current address</dt><dd>{user.address || 'Not provided'}{user.city ? `, ${user.city}` : ''}</dd></div>
              </dl>
            </div>
            <div>
              <h3>You will need</h3>
              <ul className="plain-list">
                <li>A resume</li>
                {needed.map((d) => <li key={d}>{d}{isCoverLetterLabel(d) ? ' (written or attached)' : ''}</li>)}
              </ul>
              <p className="field-hint">PDF, DOC, DOCX, JPG or PNG, up to {MAX_FILE_MB} MB per file.</p>
            </div>
            <Link to={`${basePath}/${job.id}`} className="muted">Read the full description again</Link>
          </div>
        )}

        {step === 1 && (
          <fieldset className="stack radio-group">
            <legend className="sr-only">Resume source</legend>
            <label className={`radio-card${resumeSource === 'profile' ? ' selected' : ''}${!hasProfileResume ? ' disabled' : ''}`}>
              <input type="radio" name="resumeSource" value="profile" checked={resumeSource === 'profile'} disabled={!hasProfileResume} onChange={() => setResumeSource('profile')} />
              <span>
                <strong>Use the resume on my profile</strong>
                {hasProfileResume
                  ? <span className="muted"> <a href={fileUrls.resume(user.id)} target="_blank" rel="noreferrer">Open current resume</a></span>
                  : <span className="muted"> You have not uploaded one. <Link to="/student/profile">Add it to your profile</Link> or upload one below.</span>}
              </span>
            </label>
            <label className={`radio-card${resumeSource === 'upload' ? ' selected' : ''}`}>
              <input type="radio" name="resumeSource" value="upload" checked={resumeSource === 'upload'} onChange={() => setResumeSource('upload')} />
              <span><strong>Upload a different resume for this application</strong></span>
            </label>
            {resumeSource === 'upload' && (
              <FilePicker id="resume-file" label="Resume file" file={resumeFile} onChange={setResumeFile} error={errors.resume} hint={`PDF, DOC or DOCX recommended, up to ${MAX_FILE_MB} MB.`} />
            )}
            {resumeSource === 'profile' && errors.resume && <p className="field-error">{errors.resume}</p>}
          </fieldset>
        )}

        {step === 2 && (
          <div className="stack">
            {needed.length === 0 && <p className="muted">This posting does not ask for specific documents. You can still attach up to {MAX_DOCUMENTS} supporting files.</p>}
            {needed.map((label, i) => (
              <FilePicker key={label} id={`req-${i}`} label={`${label}${isCoverLetterLabel(label) ? ' (or write it on the next step)' : ''}`} file={requiredFiles[label] || null}
                onChange={(f) => setRequiredFiles((r) => ({ ...r, [label]: f }))} error={requiredFiles[label] ? checkFile(requiredFiles[label]) : null} />
            ))}
            <div>
              <h3>Other supporting documents</h3>
              {extraDocs.map((d) => (
                <div className="extra-doc" key={d.id}>
                  <TextField label="Describe this document" value={d.label} onChange={(e) => setExtraDocs((x) => x.map((y) => (y.id === d.id ? { ...y, label: e.target.value } : y)))} />
                  <FilePicker id={`extra-${d.id}`} label="File" file={d.file} onChange={(f) => setExtraDocs((x) => x.map((y) => (y.id === d.id ? { ...y, file: f } : y)))} error={d.file ? checkFile(d.file) : null} />
                  <Button variant="ghost" small onClick={() => setExtraDocs((x) => x.filter((y) => y.id !== d.id))}>Remove</Button>
                </div>
              ))}
              <Button variant="secondary" small disabled={needed.length + extraDocs.length + pickedDocs.length >= MAX_DOCUMENTS} onClick={() => { setExtraDocs((x) => [...x, { id: nextExtraId.current++, label: '', file: null }]); }}>Add another document</Button>
            </div>
            {library.length > 0 && (
              <fieldset className="stack">
                <legend><h3>From my documents</h3></legend>
                <p className="field-hint">Tick documents from your library. Each one counts for the document it is named after.</p>
                {library.map((d) => (
                  <label key={d.id} className="checkbox">
                    <input type="checkbox" checked={pickedIds.includes(d.id)} onChange={(e) => setPickedIds((ids) => (e.target.checked ? [...ids, d.id] : ids.filter((x) => x !== d.id)))} />
                    {' '}{d.label} <span className="muted">({d.name})</span>
                  </label>
                ))}
              </fieldset>
            )}
            {errors.documents && <p className="field-error" role="alert">{errors.documents}</p>}
          </div>
        )}

        {step === 3 && (
          <div className="stack">
            <TextAreaField label={`Cover letter${coverLetterIsRequired ? '' : ' (optional)'}`} rows={8} value={coverLetter} onChange={(e) => setCoverLetter(e.target.value)} error={errors.coverLetter}
              hint={`${coverLetter.length}/5000 characters`} />
            <TextAreaField label="Additional information (optional)" rows={4} value={additionalInformation} onChange={(e) => setAdditionalInformation(e.target.value)} error={errors.additionalInformation}
              hint="Anything else the employer should know, such as your availability." />
          </div>
        )}

        {step === 4 && (
          <div className="stack selfie-section">
            <h3>Take a Selfie for Your Application</h3>
            <p>Please take a clear and recent photo of yourself. This photo will be attached to your job application and made available to the employer for applicant identification.</p>
            <label className="checkbox selfie-consent">
              <input type="checkbox" checked={selfieConsent} onChange={(event) => {
                const accepted = event.target.checked;
                setSelfieConsent(accepted);
                setErrors((current) => ({ ...current, selfieConsent: undefined }));
                if (!accepted) { setSelfie(null); stopCamera(); }
              }} />
              I consent to attaching this photo to this application and sharing it with the employer for this job and authorized portal administrators.
            </label>
            {errors.selfieConsent && <p className="field-error" role="alert">{errors.selfieConsent}</p>}
            <p className="field-hint">The photo is private and is not publicly displayed. It stays with the application until the application record is deleted. Contact your campus administrator to request deletion. A selfie alone is not proof of identity.</p>
            <div className="selfie-actions">
              <Button variant="secondary" disabled={!selfieConsent || cameraActive} onClick={openCamera}>Use camera</Button>
              <label className={`btn btn-secondary${!selfieConsent ? ' disabled' : ''}`}>
                Upload an existing photo
                <input className="sr-only" type="file" accept=".jpg,.jpeg,.png,image/jpeg,image/png" disabled={!selfieConsent} onClick={(event) => { event.currentTarget.value = ''; }} onChange={chooseSelfie} />
              </label>
            </div>
            {cameraError && <Alert type="info">{cameraError}</Alert>}
            {cameraActive && <div className="selfie-camera"><video ref={videoRef} autoPlay playsInline muted onLoadedMetadata={() => setCameraReady(true)} aria-label="Camera preview" /><div className="selfie-actions"><Button disabled={!cameraReady} onClick={captureSelfie}>Take photo</Button><Button variant="ghost" onClick={stopCamera}>Cancel</Button></div></div>}
            {selfie && selfiePreview && <div className="selfie-preview"><img src={selfiePreview} alt="Preview of the selfie attached to your application" /><div><strong>{selfie.name}</strong><Button variant="ghost" small onClick={clearSelfie}>Retake or choose another photo</Button></div></div>}
            {errors.selfie && <p className="field-error" role="alert">{errors.selfie}</p>}
          </div>
        )}

        {step === 5 && (
          <div className="stack">
            <dl className="review-list">
              <div><dt>Applying for</dt><dd>{job.title}, {job.organization.name}</dd></div>
              <div><dt>Applicant</dt><dd>{user.firstName} {user.lastName} · {user.email} · {user.contactNumber || 'No phone'} · {user.dateOfBirth || 'No date of birth'} · {user.address || 'No address'}{user.city ? `, ${user.city}` : ''}</dd></div>
              <div><dt>Resume</dt><dd>{unknown(resumeSummary)}</dd></div>
              <div><dt>Documents</dt><dd>{totalDocs ? <ul className="plain-list">{documents.map((d, i) => <li key={i}>{d.label}: {d.file.name}</li>)}{pickedDocs.map((d) => <li key={`lib-${d.id}`}>{d.label}: {d.name} (from my documents)</li>)}</ul> : 'None attached'}</dd></div>
              <div><dt>Application selfie</dt><dd>{selfiePreview ? <img className="selfie-review-image" src={selfiePreview} alt="Selfie preview" /> : 'Missing'}</dd></div>
              <div><dt>Cover letter</dt><dd className="pre">{coverLetter ? (coverLetter.length > 400 ? `${coverLetter.slice(0, 400)}…` : coverLetter) : 'Not provided'}</dd></div>
              <div><dt>Additional information</dt><dd className="pre">{unknown(additionalInformation)}</dd></div>
            </dl>
            <label className="checkbox"><input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /> I confirm that the information and documents I am submitting are accurate.</label>
          </div>
        )}

        <div className="wizard-actions">
          {step > 0 && <Button variant="secondary" onClick={() => go(step - 1)} disabled={submitting}>Back</Button>}
          {step < STEPS.length - 1
            ? <Button onClick={() => go(step + 1)}>{step === 0 ? 'Start application' : 'Continue'}</Button>
            : <Button loading={submitting} disabled={!confirmed} onClick={submit}>Submit application</Button>}
        </div>
      </section>
    </div>
  );
}

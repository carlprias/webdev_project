import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Alert from '../../components/common/Alert';
import ApplicationStatusBadge from '../../components/common/ApplicationStatusBadge';
import Button from '../../components/common/Button';
import Modal from '../../components/common/Modal';
import { PageLoader } from '../../components/common/Spinner';
import DocumentList from '../../components/applications/DocumentList';
import StatusTimeline from '../../components/applications/StatusTimeline';
import TextAreaField from '../../components/forms/TextAreaField';
import { applicationService } from '../../services/applicationService';
import { parseApiError } from '../../utils/errors';
import { statusLabel } from '../../utils/applicationStatus';

const ACTIONS = [
  { status: 'shortlisted', label: 'Shortlist', variant: 'primary' },
  { status: 'accepted', label: 'Accept', variant: 'primary' },
  { status: 'rejected', label: 'Reject', variant: 'danger' },
];
const asLocalDateTimeInput = (date) => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
const when = (iso) => new Date(iso).toLocaleString();
const dateOnly = (v) => (v ? new Date(`${v}T00:00:00`).toLocaleDateString(undefined, { year: 'numeric', month: 'short' }) : '');

export default function ApplicantDetailsPage() {
  const { id } = useParams();
  const [minimumInterviewTime] = useState(() => asLocalDateTimeInput(new Date(Date.now() + 60000)));
  const [app, setApp] = useState(null);
  const [error, setError] = useState('');
  const [notFound, setNotFound] = useState(false);
  const [pending, setPending] = useState(null); // status chosen in the dialog
  const [remarks, setRemarks] = useState('');
  const [interviewDateTime, setInterviewDateTime] = useState('');
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    setApp(null); setError(''); setNotFound(false);
    applicationService.get(id).then((r) => setApp(r.application)).catch((e) => { const p = parseApiError(e); if (p.status === 404) setNotFound(true); else setError(p.message); });
  }, [id]);

  if (notFound) return <div className="empty-state"><h1>Application not found</h1><Link className="btn btn-primary" to="/employer/applicants">Back to applicants</Link></div>;
  if (error) return <Alert type="error">{error}</Alert>;
  if (!app) return <PageLoader />;

  const close = () => { setPending(null); setRemarks(''); setInterviewDateTime(''); setDialogError(''); setBusy(false); };
  const confirm = async () => {
    const scheduledDate = new Date(interviewDateTime);
    if (pending === 'shortlisted' && (!interviewDateTime || !Number.isFinite(scheduledDate.getTime()) || scheduledDate.getTime() <= Date.now())) {
      setDialogError('Choose a future interview date and time.');
      return;
    }
    setBusy(true);
    setDialogError('');
    try {
      const interviewScheduledAt = pending === 'shortlisted' ? new Date(interviewDateTime).toISOString() : undefined;
      const res = await applicationService.updateStatus(app.id, pending, remarks, interviewScheduledAt);
      setApp(res.application);
      const scheduleNotice = interviewScheduledAt ? ` Interview scheduled for ${new Date(interviewScheduledAt).toLocaleString()}.` : '';
      setNotice(`Application marked ${statusLabel(pending).toLowerCase()}.${scheduleNotice} The student's tracking page now shows the change.`);
      close();
    } catch (err) {
      const p = parseApiError(err);
      setDialogError(p.fieldErrors.remarks || p.fieldErrors.interviewScheduledAt || p.fieldErrors.status || p.message);
      setBusy(false);
    }
  };

  const { applicant, applicantProfile: profile } = app;

  return (
    <>
      <p><Link to="/employer/applicants">← Back to applicants</Link></p>
      <header className="card app-head">
        <div>
          <h1 className="ref-title">{applicant.name}</h1>
          <p style={{ margin: 0 }}>Applied for <strong>{app.job.title}</strong> · <code className="ref">{app.reference}</code></p>
          <p className="muted" style={{ margin: '4px 0 0' }}>
            <a href={`mailto:${applicant.email}`}>{applicant.email}</a> · <a href={`tel:${applicant.contactNumber}`}>{applicant.contactNumber}</a>
          </p>
        </div>
        <div className="app-head-status">
          <ApplicationStatusBadge status={app.status} />
          <span className="muted">Applied {when(app.appliedAt)}</span>
          <span className="muted">Last update {when(app.lastStatusUpdate)}</span>
        </div>
      </header>
      <Alert type="success">{notice}</Alert>

      <section className="card section-card" aria-labelledby="decide-h">
        <h2 id="decide-h">Update status</h2>
        <div className="row-actions">
{!['accepted', 'rejected'].includes(app.status) &&
  ACTIONS
    .filter((a) => {
      if (app.status === 'shortlisted') {
        return a.status !== 'shortlisted';
      }
      return true;
    })
    .map((a) => (
            <Button key={a.status} variant={a.variant === 'danger' ? 'secondary' : a.variant} className={a.variant === 'danger' ? 'btn-danger-text' : ''} onClick={() => { setNotice(''); setDialogError(''); setInterviewDateTime(''); setPending(a.status); }}>{a.label}</Button>
          ))}
        </div>
      </section>

      <div className="opportunity-layout">
        <div className="opportunity-main">
          {app.coverLetter && <section className="detail-block"><h2>Cover letter</h2><p className="pre">{app.coverLetter}</p></section>}
          {app.additionalInformation && <section className="detail-block"><h2>Additional information</h2><p className="pre">{app.additionalInformation}</p></section>}

          <section className="detail-block" aria-labelledby="profile-h">
            <h2 id="profile-h">Applicant profile</h2>
            {profile.skills.length > 0 && <><h3>Skills</h3><ul className="chips chips-skills">{profile.skills.map((s) => <li className="chip chip-skill" key={s}>{s}</li>)}</ul></>}
            {profile.educationalBackground.length > 0 && (
              <><h3>Education</h3><ul className="plain-list">{profile.educationalBackground.map((e, i) => (
                <li key={i}>{e.institution}{e.degree ? `, ${e.degree}` : ''}{e.fieldOfStudy ? ` in ${e.fieldOfStudy}` : ''}{e.startYear || e.endYear ? ` (${e.startYear || '?'}–${e.endYear || 'present'})` : ''}</li>))}</ul></>
            )}
            {profile.workExperience.length > 0 && (
              <><h3>Work experience</h3><ul className="plain-list">{profile.workExperience.map((w, i) => (
                <li key={i}>{w.position}, {w.company}{w.startDate ? ` (${dateOnly(w.startDate)} – ${w.current ? 'present' : dateOnly(w.endDate) || '?'})` : ''}{w.description ? <span className="muted"> — {w.description}</span> : null}</li>))}</ul></>
            )}
            {profile.certifications.length > 0 && (
              <><h3>Certifications and achievements</h3><ul className="plain-list">{profile.certifications.map((c, i) => <li key={i}>{c.name}{c.issuer ? `, ${c.issuer}` : ''}{c.yearIssued ? ` (${c.yearIssued})` : ''}</li>)}</ul></>
            )}
            {!profile.skills.length && !profile.educationalBackground.length && !profile.workExperience.length && !profile.certifications.length && <p className="muted">The applicant has not filled in their profile.</p>}
          </section>

          <section className="detail-block" aria-labelledby="history-h">
            <h2 id="history-h">Application history</h2>
            <StatusTimeline history={app.history} />
          </section>
        </div>
        <aside className="opportunity-side">
          <div className="card">
            <h2>Submitted documents</h2>
            <DocumentList application={app} />
          </div>
        </aside>
      </div>

      {pending && (
        <Modal title={`${ACTIONS.find((a) => a.status === pending).label} application`} onClose={close}>
          <div className="stack">
            <p>Mark <strong>{applicant.name}</strong>'s application as <strong>{statusLabel(pending)}</strong>? The student will see this change and your remarks.</p>
            {pending === 'shortlisted' && (
              <div className="field">
                <label htmlFor="interview-scheduled-at">Interview date and time (your local time)</label>
                <input
                  id="interview-scheduled-at"
                  className="input"
                  type="datetime-local"
                  value={interviewDateTime}
                  min={minimumInterviewTime}
                  required
                  aria-required="true"
                  onChange={(event) => { setInterviewDateTime(event.target.value); setDialogError(''); }}
                />
                <p className="field-hint">Required. The student will see this schedule in their application timeline.</p>
              </div>
            )}
            <TextAreaField label="Remarks (optional)" rows={4} value={remarks} onChange={(e) => setRemarks(e.target.value)} hint={`${remarks.length}/1000 characters`} />
            {dialogError && <Alert type="error">{dialogError}</Alert>}
            <div className="dialog-actions">
              <Button variant="secondary" onClick={close} disabled={busy}>Cancel</Button>
              <Button loading={busy} disabled={remarks.length > 1000 || (pending === 'shortlisted' && !interviewDateTime)} onClick={confirm}>Confirm</Button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}

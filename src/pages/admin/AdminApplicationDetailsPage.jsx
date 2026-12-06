import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Alert from '../../components/common/Alert';
import ApplicationStatusBadge from '../../components/common/ApplicationStatusBadge';
import Button from '../../components/common/Button';
import { PageLoader } from '../../components/common/Spinner';
import DocumentList from '../../components/applications/DocumentList';
import StatusTimeline from '../../components/applications/StatusTimeline';
import { applicationService } from '../../services/applicationService';
import { parseApiError } from '../../utils/errors';

const when = (iso) => new Date(iso).toLocaleString();

export default function AdminApplicationDetailsPage() {
  const { id } = useParams();
  const [app, setApp] = useState(null);
  const [error, setError] = useState('');
  const [notFound, setNotFound] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [actionError, setActionError] = useState('');

  useEffect(() => {
    setApp(null); setError(''); setNotFound(false);
    applicationService.get(id).then((r) => setApp(r.application)).catch((e) => { const p = parseApiError(e); if (p.status === 404) setNotFound(true); else setError(p.message); });
  }, [id]);

  if (notFound) return <div className="empty-state"><h1>Application not found</h1><Link className="btn btn-primary" to="/admin/applications">Back to applications</Link></div>;
  if (error) return <Alert type="error">{error}</Alert>;
  if (!app) return <PageLoader />;

  const toggle = async () => {
    setBusy(true); setActionError(''); setNotice('');
    const allowed = !app.resubmissionAllowed;
    try {
      await applicationService.setResubmission(app.id, allowed);
      setApp((a) => ({ ...a, resubmissionAllowed: allowed }));
      setNotice(allowed ? 'The student may now resubmit, and has been told.' : 'Resubmission permission withdrawn.');
    } catch (err) { setActionError(parseApiError(err).message); } finally { setBusy(false); }
  };

  const { applicant, applicantProfile: profile } = app;
  return (
    <>
      <p><Link to="/admin/applications">← Back to applications</Link></p>
      <header className="card app-head">
        <div>
          <p className="muted" style={{ margin: 0 }}>Application reference</p>
          <h1 className="ref-title">{app.reference}</h1>
          <p style={{ margin: 0 }}><strong>{applicant.name}</strong> applied for <Link to={`/admin/postings/${app.job.id}`}><strong>{app.job.title}</strong></Link> · {app.organization.name}</p>
          <p className="muted" style={{ margin: '4px 0 0' }}>{applicant.email} · {applicant.contactNumber}</p>
        </div>
        <div className="app-head-status">
          <ApplicationStatusBadge status={app.status} />
          <span className="muted">Applied {when(app.appliedAt)}</span>
          <span className="muted">Last update {when(app.lastStatusUpdate)}</span>
        </div>
      </header>
      <Alert type="success">{notice}</Alert>
      <Alert type="error">{actionError}</Alert>

      <section className="card section-card" aria-labelledby="resub-h">
        <h2 id="resub-h">Resubmission</h2>
        <p className="muted">By default a student can apply to an opportunity only once. You can permit one resubmission; it replaces the earlier files and the history keeps both.</p>
        <p><strong>{app.resubmissionAllowed ? 'The student is currently allowed to resubmit.' : 'Resubmission is not allowed.'}</strong></p>
        <Button variant={app.resubmissionAllowed ? 'secondary' : 'primary'} loading={busy} onClick={toggle}>{app.resubmissionAllowed ? 'Withdraw permission' : 'Allow resubmission'}</Button>
      </section>

      <div className="opportunity-layout">
        <div className="opportunity-main">
          {app.coverLetter && <section className="detail-block"><h2>Cover letter</h2><p className="pre">{app.coverLetter}</p></section>}
          {app.additionalInformation && <section className="detail-block"><h2>Additional information</h2><p className="pre">{app.additionalInformation}</p></section>}
          <section className="detail-block" aria-labelledby="hist-h">
            <h2 id="hist-h">Application history</h2>
            <StatusTimeline history={app.history} />
          </section>
          <section className="detail-block" aria-labelledby="prof-h">
            <h2 id="prof-h">Applicant profile</h2>
            {profile.skills.length > 0 && <><h3>Skills</h3><ul className="chips chips-skills">{profile.skills.map((s) => <li className="chip chip-skill" key={s}>{s}</li>)}</ul></>}
            {profile.educationalBackground.length > 0 && <><h3>Education</h3><ul className="plain-list">{profile.educationalBackground.map((e, i) => <li key={i}>{e.institution}{e.degree ? `, ${e.degree}` : ''}{e.fieldOfStudy ? ` in ${e.fieldOfStudy}` : ''}</li>)}</ul></>}
            {!profile.skills.length && !profile.educationalBackground.length && <p className="muted">The applicant has not filled in their profile.</p>}
          </section>
        </div>
        <aside className="opportunity-side"><div className="card"><h2>Submitted documents</h2><DocumentList application={app} /></div></aside>
      </div>
    </>
  );
}

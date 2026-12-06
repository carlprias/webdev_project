import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Alert from '../../components/common/Alert';
import ApplicationStatusBadge from '../../components/common/ApplicationStatusBadge';
import { PageLoader } from '../../components/common/Spinner';
import DocumentList from '../../components/applications/DocumentList';
import StatusTimeline from '../../components/applications/StatusTimeline';
import { applicationService } from '../../services/applicationService';
import { parseApiError } from '../../utils/errors';

const when = (iso) => new Date(iso).toLocaleString();

export default function ApplicationDetailsPage() {
  const { id } = useParams();
  const [app, setApp] = useState(null);
  const [error, setError] = useState('');
  const [notFound, setNotFound] = useState(false);
  const [selfieError, setSelfieError] = useState('');
  const [deletingSelfie, setDeletingSelfie] = useState(false);

  useEffect(() => {
    setApp(null); setError(''); setNotFound(false);
    applicationService.getMine(id).then((r) => setApp(r.application)).catch((e) => { const p = parseApiError(e); if (p.status === 404) setNotFound(true); else setError(p.message); });
  }, [id]);

  if (notFound) return <div className="empty-state"><h1>Application not found</h1><Link className="btn btn-primary" to="/student/applications">Back to my applications</Link></div>;
  if (error) return <Alert type="error">{error}</Alert>;
  if (!app) return <PageLoader />;

  const deleteSelfie = async () => {
    if (!window.confirm('Delete the selfie attached to this application? The employer will no longer be able to view it.')) return;
    setDeletingSelfie(true);
    setSelfieError('');
    try {
      await applicationService.deleteSelfie(id);
      setApp((current) => ({ ...current, documents: current.documents.filter((document) => document.type !== 'Applicant selfie') }));
    } catch (err) { setSelfieError(parseApiError(err).message); }
    finally { setDeletingSelfie(false); }
  };

  return (
    <>
      <p><Link to="/student/applications">← Back to my applications</Link></p>
      <header className="card app-head">
        <div>
          <p className="muted" style={{ margin: 0 }}>Application reference</p>
          <h1 className="ref-title">{app.reference}</h1>
          <p style={{ margin: 0 }}><Link to={`/student/opportunities/${app.job.id}`}><strong>{app.job.title}</strong></Link> · {app.organization.name}</p>
        </div>
        <div className="app-head-status">
          <ApplicationStatusBadge status={app.status} />
          <span className="muted">Applied {when(app.appliedAt)}</span>
          <span className="muted">Last update {when(app.lastStatusUpdate)}</span>
        </div>
      </header>

      {app.resubmissionAllowed && (
        <Alert type="info">An administrator allowed you to resubmit this application. <Link to={`/student/opportunities/${app.job.id}/apply`}>Resubmit now</Link></Alert>
      )}

      <div className="opportunity-layout">
        <div className="opportunity-main">
          <section className="detail-block" aria-labelledby="progress-h">
            <h2 id="progress-h">Application progress</h2>
            <StatusTimeline history={app.history} />
          </section>
          {app.coverLetter && <section className="detail-block"><h2>Your cover letter</h2><p className="pre">{app.coverLetter}</p></section>}
          {app.additionalInformation && <section className="detail-block"><h2>Additional information</h2><p className="pre">{app.additionalInformation}</p></section>}
        </div>
        <aside className="opportunity-side">
          <div className="card">
            <h2>Documents you submitted</h2>
            <Alert type="error">{selfieError}</Alert>
            <DocumentList application={app} onDeleteSelfie={deleteSelfie} />
            {deletingSelfie && <p className="field-hint">Deleting selfie…</p>}
          </div>
        </aside>
      </div>
    </>
  );
}

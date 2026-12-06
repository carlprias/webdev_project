import { useCallback, useEffect, useState } from 'react';
import Alert from '../../components/common/Alert';
import Button from '../../components/common/Button';
import { PageLoader } from '../../components/common/Spinner';
import { adminService } from '../../services/adminService';
import { parseApiError } from '../../utils/errors';

export default function EmployerApplicationsPage() {
  const [applications, setApplications] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [working, setWorking] = useState('');
  const load = useCallback(() => adminService.employerApplications('pending').then((result) => setApplications(result.applications)).catch((err) => setError(parseApiError(err).message)), []);
  useEffect(() => { load(); }, [load]);

  const review = async (app, decision) => {
    setWorking(`${app.id}:${decision}`);
    setError('');
    setMessage('');
    try {
      const result = await adminService.reviewEmployerApplication(app.id, decision);
      setApplications((current) => current.filter((item) => item.id !== app.id));
      setMessage(`${app.organizationName}: ${result.application.status}.`);
    } catch (err) { setError(parseApiError(err).message); }
    finally { setWorking(''); }
  };

  if (!applications) return <PageLoader />;
  return <>
    <div className="page-head"><h1>Employer applications</h1><p>Verify organizations before enabling employer access.</p></div>
    <Alert type="error">{error}</Alert><Alert type="success">{message}</Alert>
    {!applications.length ? <div className="card empty-card"><p className="muted" style={{ margin: 0 }}>No employer applications are waiting for review.</p></div> :
      <div className="employer-review-list">{applications.map((app) => <article className="card employer-review-card" key={app.id}>
        <div className="employer-review-heading"><div><span className="employer-app-status pending">Pending verification</span><h2>{app.organizationName}</h2><p className="muted">Submitted {new Date(app.createdAt).toLocaleDateString()}</p></div><div className="employer-review-actions"><Button variant="secondary" disabled={!!working} onClick={() => review(app, 'rejected')}>{working === `${app.id}:rejected` ? 'Rejecting…' : 'Reject'}</Button><Button disabled={!!working} loading={working === `${app.id}:approved`} onClick={() => review(app, 'approved')}>Approve employer</Button></div></div>
        <dl className="employer-review-details">
          <div><dt>Student account</dt><dd>{app.applicant?.firstName} {app.applicant?.lastName} · {app.applicant?.email}</dd></div>
          <div><dt>Employer contact</dt><dd>{app.contactPerson} · {app.businessEmail} · {app.businessPhone}</dd></div>
          <div><dt>Industry</dt><dd>{app.industry}</dd></div>
          <div><dt>Company address</dt><dd>{app.organizationAddress}</dd></div>
          {app.website && <div><dt>Website</dt><dd><a href={app.website} target="_blank" rel="noreferrer">{app.website}</a></dd></div>}
          <div className="span-2"><dt>Company description</dt><dd>{app.organizationDescription}</dd></div>
        </dl>
      </article>)}</div>}
  </>;
}

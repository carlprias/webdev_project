import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Alert from '../../components/common/Alert';
import { PageLoader } from '../../components/common/Spinner';
import ApplicationWizard from '../../components/applications/ApplicationWizard';
import { useAuth } from '../../contexts/AuthContext';
import { jobService } from '../../services/jobService';
import { studentService } from '../../services/profileService';
import { parseApiError } from '../../utils/errors';

const BASE = '/student/opportunities';

export default function ApplyPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const [state, setState] = useState({ loading: true, job: null, hasResume: false, error: '', notFound: false });

  useEffect(() => {
    let active = true;
    Promise.all([jobService.get(id), studentService.getProfile()])
      .then(([j, p]) => { if (active) setState({ loading: false, job: j.job, hasResume: p.profile.hasResume, error: '', notFound: false }); })
      .catch((e) => { const p = parseApiError(e); if (active) setState({ loading: false, job: null, hasResume: false, error: p.message, notFound: p.status === 404 }); });
    return () => { active = false; };
  }, [id]);

  if (state.loading) return <PageLoader />;
  if (state.notFound) return <div className="empty-state"><h1>Opportunity not found</h1><Link className="btn btn-primary" to={BASE}>Browse opportunities</Link></div>;
  if (state.error) return <Alert type="error">{state.error}</Alert>;

  const { job } = state;
  const back = <Link className="btn btn-primary" to={`${BASE}/${job.id}`}>Back to the opportunity</Link>;
  if (job.ownOrganization) {
    return <div className="empty-state"><h1>You cannot apply to your own organization</h1><p className="muted">Employer accounts cannot submit applications to postings owned by their company.</p>{back}</div>;
  }

  if (job.status !== 'open') {
    return <div className="empty-state"><h1>Applications are closed</h1><p className="muted">This posting is no longer accepting applications.</p>{back}</div>;
  }
  if (job.application && !job.application.resubmissionAllowed) {
    return (
      <div className="empty-state">
        <h1>You have already applied</h1>
        <p className="muted">Your application reference is <strong>{job.application.reference}</strong>.</p>
        {back}
      </div>
    );
  }
  return <ApplicationWizard job={job} user={user} hasProfileResume={state.hasResume} basePath={BASE} />;
}

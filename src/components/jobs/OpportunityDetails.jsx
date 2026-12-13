import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import Alert from '../common/Alert';
import Avatar from '../common/Avatar';
import Button from '../common/Button';
import { PageLoader } from '../common/Spinner';
import SaveButton from './SaveButton';
import { useAuth } from '../../contexts/AuthContext';
import { jobService } from '../../services/jobService';
import { fileUrls } from '../../services/profileService';
import { parseApiError } from '../../utils/errors';
import { ARRANGEMENT_LABELS, EMPLOYMENT_LABELS, TYPE_LABELS, deadlineInfo, formatDate } from '../../utils/format';

const Block = ({ title, text }) => (text ? <section className="detail-block"><h2>{title}</h2><p className="pre">{text}</p></section> : null);

export default function OpportunityDetails({ id, basePath }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [job, setJob] = useState(null);
  const [error, setError] = useState('');
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    setJob(null); setError(''); setNotFound(false);
    jobService.get(id)
      .then((r) => setJob(r.job))
      .catch((e) => { const p = parseApiError(e); if (p.status === 404) setNotFound(true); else setError(p.message); });
  }, [id]);

  const back = (e) => {
    if (location.key !== 'default') { e.preventDefault(); navigate(-1); }
  };

  if (notFound) {
    return (
      <div className="empty-state">
        <h1>Opportunity not found</h1>
        <p className="muted">It may have been removed or is not published yet.</p>
        <Link className="btn btn-primary" to={basePath}>Browse opportunities</Link>
      </div>
    );
  }
  if (error) return <Alert type="error">{error}</Alert>;
  if (!job) return <PageLoader />;

  const deadline = deadlineInfo(job.deadline, job.status);
  const canApplyAsApplicant = user?.role === 'student' || user?.role === 'employer';
  const canResubmit = canApplyAsApplicant && job.status === 'open' && !!job.application?.resubmissionAllowed;
  const isOwnOrganization = !!job.ownOrganization;
  const canApply = canApplyAsApplicant && job.status === 'open' && !isOwnOrganization && (!job.application || canResubmit);
  const facts = [
    ['Location', job.workLocation],
    ['Employment type', EMPLOYMENT_LABELS[job.employmentType]],
    ['Work arrangement', job.workArrangement ? ARRANGEMENT_LABELS[job.workArrangement] : null],
    ['Salary or allowance', job.salaryOrAllowance],
    ['Internship duration', job.internshipDuration],
    ['Available positions', job.availablePositions],
    ['Date posted', formatDate(job.postedAt.slice(0, 10))],
    ['Applications open', formatDate(job.openingDate)],
    ['Application deadline', formatDate(job.deadline)],
  ].filter(([, v]) => v !== null && v !== undefined && v !== '');

  return (
    <article className="opportunity">
      <p><Link to={basePath} onClick={back}>← Back to opportunities</Link></p>

      <header className="opportunity-head card">
        <Avatar src={job.organization.hasLogo ? fileUrls.logo(job.organization.id) : null} name={job.organization.name} size={72} square />
        <div>
          <ul className="chips" aria-label="Category">
            <li className={`chip chip-${job.opportunityType}`}>{TYPE_LABELS[job.opportunityType]}</li>
            <li className={`badge badge-posting-${job.status}`}>{job.status === 'open' ? 'Open' : 'Closed'}</li>
          </ul>
          <h1>{job.title}</h1>
          <p className="job-org"><Link to={`${user?.role === 'student' ? '/student/organizations' : '/organizations'}/${job.organization.id}`}>{job.organization.name}</Link></p>
          <p className={deadline.urgent ? 'deadline-urgent' : 'muted'}>{deadline.text}</p>
          {user?.role === 'student' && job.saved !== undefined && <SaveButton jobId={job.id} saved={job.saved} title={job.title} />}
        </div>
      </header>

      {job.status === 'closed' && <Alert type="info">This posting is closed and is no longer accepting applications.</Alert>}
      {job.application && (
        <Alert type="success">You applied to this opportunity. Reference <strong>{job.application.reference}</strong>, status: <strong>{job.application.status}</strong>. {user?.role === 'student' && <Link to={`/student/applications/${job.application.id}`}>View application</Link>}</Alert>
      )}
      {canResubmit && <Alert type="info">An administrator has allowed you to resubmit this application.</Alert>}
      {canApply && (
        <div className="card cta-inline">
          <p style={{ margin: 0 }}>{canResubmit ? 'Replace your earlier application with a new one.' : 'Ready to apply? It takes a few minutes.'}</p>
          <Link className="btn btn-primary" to={`/student/opportunities/${job.id}/apply`}>{canResubmit ? 'Resubmit application' : 'Apply now'}</Link>
        </div>
      )}
      {canApplyAsApplicant && isOwnOrganization && <Alert type="info">You cannot apply to your own organization’s posting.</Alert>}
      {!user && job.status === 'open' && (
        <div className="card cta-inline">
          <p style={{ margin: 0 }}>Sign in or create a student account to apply.</p>
          <div className="hero-actions" style={{ margin: 0 }}>
            <Link className="btn btn-primary" to="/login" state={{ from: { pathname: `/student/opportunities/${job.id}/apply` } }}>Sign in to apply</Link>
            <Link className="btn btn-secondary" to="/register">Create account</Link>
          </div>
        </div>
      )}

      <div className="opportunity-layout">
        <div className="opportunity-main">
          <Block title="About this opportunity" text={job.description} />
          <Block title="Responsibilities" text={job.responsibilities} />
          <Block title="Qualifications" text={job.qualifications} />
          <Block title="Educational requirements" text={job.educationalRequirements} />
          {job.requiredSkills.length > 0 && (
            <section className="detail-block">
              <h2>Required skills</h2>
              <ul className="chips chips-skills">{job.requiredSkills.map((s) => <li className="chip chip-skill" key={s}>{s}</li>)}</ul>
            </section>
          )}
          {job.requiredDocuments.length > 0 && (
            <section className="detail-block">
              <h2>Required application documents</h2>
              <ul className="plain-list">{job.requiredDocuments.map((d) => <li key={d}>{d}</li>)}</ul>
            </section>
          )}
          <section className="detail-block">
            <h2>About {job.organization.name}</h2>
            <p className="pre">{job.organization.description || 'This organization has not added a description yet.'}</p>
            {job.organization.address && <p className="muted">{job.organization.address}</p>}
          </section>
        </div>

        <aside className="opportunity-side">
          <div className="card">
            <h2>At a glance</h2>
            <dl className="facts">
              {facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
            </dl>
          </div>
        </aside>
      </div>
    </article>
  );
}

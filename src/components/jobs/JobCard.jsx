import { Link } from 'react-router-dom';
import Avatar from '../common/Avatar';
import Icon from '../common/Icon';
import SaveButton from './SaveButton';
import { fileUrls } from '../../services/profileService';
import { ARRANGEMENT_LABELS, EMPLOYMENT_LABELS, TYPE_LABELS, deadlineInfo, postedAgo } from '../../utils/format';

export default function JobCard({ job, basePath, variant = 'full', showReasons = false, onSaveChange }) {
  const orgBase = basePath.startsWith('/student') ? '/student/organizations' : '/organizations';
  const deadline = deadlineInfo(job.deadline, job.status);
  const compact = variant === 'compact';
  const isNew = job.status === 'open' && Date.now() - new Date(job.postedAt).getTime() < 3 * 86400000;
  return (
    <article className={`job-card${compact ? ' job-card-compact' : ''}`} aria-labelledby={`job-${job.id}-title`}>
      <Avatar src={job.organization.hasLogo ? fileUrls.logo(job.organization.id) : null} name={job.organization.name} size={compact ? 40 : 52} square />
      <div className="job-card-body">
        <div className="job-card-top">
          <h3 id={`job-${job.id}-title`}><Link to={`${basePath}/${job.id}`}>{job.title}</Link></h3>
          <span className="job-card-flags">
            {isNew && <span className="chip chip-new">New</span>}
            <span className={`badge badge-posting-${job.status}`}>{job.status === 'open' ? 'Open' : 'Closed'}</span>
          </span>
        </div>
        <p className="job-org"><Link to={`${orgBase}/${job.organization.id}`}>{job.organization.name}</Link></p>

        <ul className="job-facts" aria-label="Location and pay">
          <li><Icon name="pin" size={15} />{job.workLocation}</li>
          {job.salaryOrAllowance && <li className="job-salary"><Icon name="tag" size={15} />{job.salaryOrAllowance}</li>}
        </ul>

        <ul className="chips" aria-label="Details">
          <li className={`chip chip-${job.opportunityType}`}>{TYPE_LABELS[job.opportunityType]}</li>
          <li className="chip">{EMPLOYMENT_LABELS[job.employmentType]}</li>
          {job.workArrangement && <li className="chip">{ARRANGEMENT_LABELS[job.workArrangement]}</li>}
        </ul>

        {!compact && job.shortDescription && <p className="job-desc">{job.shortDescription}</p>}
        {!compact && job.requiredSkills?.length > 0 && (
          <ul className="chips chips-skills" aria-label="Required skills">
            {job.requiredSkills.slice(0, 5).map((s) => <li key={s} className="chip chip-skill">{s}</li>)}
            {job.requiredSkills.length > 5 && <li className="chip chip-plain">+{job.requiredSkills.length - 5} more</li>}
          </ul>
        )}
        {showReasons && job.matchReasons?.length > 0 && (
          <ul className="reasons" aria-label="Why this is recommended">
            {job.matchReasons.map((r) => <li key={r}>{r}</li>)}
          </ul>
        )}

        <div className="job-card-foot">
          <span className="job-meta">
            {!compact && <>{postedAgo(job.postedAt)} · </>}
            <span className={deadline.urgent ? 'deadline-urgent' : ''}>{deadline.text}</span>
            {job.applied && <span className="badge badge-applied">Applied</span>}
          </span>
          <span className="job-card-actions">
            {job.saved !== undefined && <SaveButton jobId={job.id} saved={job.saved} title={job.title} onChange={onSaveChange} />}
            <Link className="btn btn-secondary btn-sm" to={`${basePath}/${job.id}`} aria-label={`View details: ${job.title}`}>View details</Link>
          </span>
        </div>
      </div>
    </article>
  );
}

import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Alert from '../common/Alert';
import Icon from '../common/Icon';
import Pagination from '../common/Pagination';
import { PageLoader } from '../common/Spinner';
import SaveButton from './SaveButton';
import { useAuth } from '../../contexts/AuthContext';
import { jobService } from '../../services/jobService';
import { fileUrls, studentService } from '../../services/profileService';
import { parseApiError } from '../../utils/errors';
import { ARRANGEMENT_LABELS, EMPLOYMENT_LABELS } from '../../utils/format';

const TYPES = [{ value: '', label: 'All opportunities' }, { value: 'internship', label: 'Internships' }, { value: 'job', label: 'Jobs' }];
const SORTS = [{ value: 'recent', label: 'Most recent' }, { value: 'oldest', label: 'Oldest' }, { value: 'deadline', label: 'Deadline approaching' }, { value: 'alphabetical', label: 'Alphabetical' }];
const POSTED = [{ value: '', label: 'Any time' }, { value: '1', label: 'Past 24 hours' }, { value: '7', label: 'Past week' }, { value: '30', label: 'Past month' }];
const DEADLINES = [{ value: '', label: 'Any deadline' }, { value: '3', label: 'Within 3 days' }, { value: '7', label: 'Within a week' }, { value: '14', label: 'Within 2 weeks' }, { value: '30', label: 'Within a month' }];
const STATUSES = [{ value: 'open', label: 'Open for applications' }, { value: 'closed', label: 'Closed or expired' }, { value: 'all', label: 'All postings' }];
const PARAMETER_OPTIONS = { employmentType: EMPLOYMENT_LABELS, arrangement: ARRANGEMENT_LABELS };

function safeWebsite(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

function updateParams(current, setParams, changes, keepPage = false) {
  const next = new URLSearchParams(current);
  Object.entries(changes).forEach(([key, value]) => {
    if (value === '' || value === null || value === undefined || (Array.isArray(value) && value.length === 0)) next.delete(key);
    else next.set(key, Array.isArray(value) ? value.join(',') : String(value));
  });
  if (!keepPage) next.delete('page');
  setParams(next, { replace: true });
}

function JobRecommendation({ job, selected, onSelect }) {
  const location = job.workLocation || (job.workArrangement === 'remote' ? 'Remote' : 'Location not listed');
  return (
    <article className={`student-recommendation${selected ? ' is-selected' : ''}`}>
      <button type="button" className="student-recommendation-select" onClick={onSelect} aria-pressed={selected} aria-label={`View details: ${job.title}`}>
        <span className="student-recommendation-top">
          <span className="student-easy-apply">{job.status === 'open' && !job.applied ? 'Easily apply' : job.applied ? 'Applied' : 'Closed'}</span>
          <span className="student-job-location"><Icon name="pin" size={14} />{location}</span>
        </span>
        <span className="student-recommendation-title" role="heading" aria-level="3">{job.title}</span>
        <span className="student-recommendation-company">{job.organization.name}</span>
        <span className="student-recommendation-meta">
          <span>{ARRANGEMENT_LABELS[job.workArrangement] || 'Work arrangement not listed'}</span>
          <span>{EMPLOYMENT_LABELS[job.employmentType] || job.employmentType}</span>
        </span>
        {job.salaryOrAllowance
          ? <span className="student-salary-badge"><Icon name="money" size={14} />{job.salaryOrAllowance}</span>
          : <span className="student-salary-muted">Compensation not listed</span>}
      </button>
      <div className="student-recommendation-actions">
        {job.saved !== undefined && <SaveButton jobId={job.id} saved={job.saved} title={job.title} />}
      </div>
    </article>
  );
}

function JobDetailPanel({ job, loading, error }) {
  const website = safeWebsite(job?.organization?.website);
  if (!job) {
    return (
      <section className="student-detail-panel student-detail-empty" aria-label="Selected job details">
        <Icon name="briefcase" size={32} />
        <h2>Select a job to see details</h2>
        <p>Choose an opportunity from the list to read the full description.</p>
      </section>
    );
  }

  const isOpen = job.status === 'open';
  const canResubmit = !!job.application?.resubmissionAllowed;
  const isOwnOrganization = !!job.ownOrganization;
  const canApply = isOpen && !isOwnOrganization && (!job.application || canResubmit);
  const companyPath = `/student/organizations/${job.organization.id}`;

  return (
    <article className="student-detail-panel" aria-label={`${job.title} details`} aria-busy={loading}>
      <header className="student-detail-header">
        <div className="student-detail-overline">
          <span className={`badge badge-posting-${job.status}`}>{isOpen ? 'Open for applications' : 'Closed'}</span>
          {job.opportunityType && <span>{job.opportunityType === 'internship' ? 'Internship' : 'Job'}</span>}
        </div>
        <div className="student-detail-title-row">
          <div>
            <h2>{job.title}</h2>
            <p className="student-detail-company">
              {website
                ? <a href={website} target="_blank" rel="noopener noreferrer">{job.organization.name}<Icon name="external" size={14} /></a>
                : <Link to={companyPath}>{job.organization.name}</Link>}
            </p>
          </div>
          <div className="student-detail-actions">
            {job.saved !== undefined && <SaveButton jobId={job.id} saved={job.saved} title={job.title} />}
          </div>
        </div>

        <div className="student-detail-facts">
          <div><Icon name="money" size={18} /><span><small>Salary</small><strong>{job.salaryOrAllowance || 'Not listed'}</strong></span></div>
          <div><Icon name="clock" size={18} /><span><small>Employment</small><strong>{EMPLOYMENT_LABELS[job.employmentType] || job.employmentType}</strong></span></div>
          <div><Icon name="pin" size={18} /><span><small>Location</small><strong>{job.workLocation || (job.workArrangement === 'remote' ? 'Remote' : 'Not listed')}</strong></span></div>
        </div>

        {error && <Alert type="error">{error}</Alert>}
        {job.application && (
          <Alert type="info">You applied to this opportunity. Status: <strong>{job.application.status}</strong>. <Link to={`/student/applications/${job.application.id}`}>View application</Link></Alert>
        )}
        {canApply
          ? <Link className="btn btn-primary btn-lg student-apply-button" to={`/student/opportunities/${job.id}/apply`}>{canResubmit ? 'Resubmit application' : 'Apply now'}</Link>
          : isOwnOrganization
            ? <p className="student-closed-note">You cannot apply to your own organization’s posting.</p>
            : !job.application && <p className="student-closed-note">This posting is no longer accepting applications.</p>}
      </header>

      <div className="student-description-scroll">
        {loading && <p className="muted student-detail-loading">Loading the full job description…</p>}
        <section className="student-description-section">
          <h3>Full job description</h3>
          <p className="pre">{job.description || job.shortDescription || 'The employer has not added a description yet.'}</p>
        </section>
        {job.responsibilities && <section className="student-description-section"><h3>Responsibilities</h3><p className="pre">{job.responsibilities}</p></section>}
        {job.qualifications && <section className="student-description-section"><h3>Qualifications</h3><p className="pre">{job.qualifications}</p></section>}
        {job.educationalRequirements && <section className="student-description-section"><h3>Education requirements</h3><p className="pre">{job.educationalRequirements}</p></section>}
        {job.requiredSkills?.length > 0 && <section className="student-description-section"><h3>Required skills</h3><ul className="chips chips-skills">{job.requiredSkills.map((skill) => <li key={skill} className="chip chip-skill">{skill}</li>)}</ul></section>}
        {job.requiredDocuments?.length > 0 && <section className="student-description-section"><h3>Application requirements</h3><ul className="plain-list">{job.requiredDocuments.map((document) => <li key={document}>{document}</li>)}</ul></section>}
      </div>
    </article>
  );
}

export default function StudentOpportunityFinder() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const [keywords, setKeywords] = useState(params.get('q') || '');
  const [location, setLocation] = useState(params.get('location') || '');
  const [skills, setSkills] = useState(params.get('skills') || '');
  const [company, setCompany] = useState(params.get('company') || '');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [profile, setProfile] = useState(null);
  const [profileError, setProfileError] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [selectedJob, setSelectedJob] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const queryString = params.toString();
  const jobs = data?.jobs || [];
  const visibleJobs = useMemo(() => jobs, [jobs]);
  const selectedListing = visibleJobs.find((job) => job.id === selectedId) || null;
  const page = Math.max(1, Number(params.get('page')) || 1);
  const selectedType = params.get('type') || '';

  useEffect(() => {
    setKeywords(params.get('q') || '');
    setLocation(params.get('location') || '');
    setSkills(params.get('skills') || '');
    setCompany(params.get('company') || '');
  }, [params]);

  useEffect(() => {
    let active = true;
    studentService.getProfile()
      .then((result) => { if (active) setProfile(result.profile); })
      .catch((e) => { if (active) setProfileError(parseApiError(e).message); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    const query = Object.fromEntries(new URLSearchParams(queryString));
    jobService.list({ ...query, limit: 10 })
      .then((result) => { if (active) setData(result); })
      .catch((e) => { if (active) setError(parseApiError(e).message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [queryString]);

  useEffect(() => {
    if (!visibleJobs.length) {
      setSelectedId(null);
      return;
    }
    if (!visibleJobs.some((job) => job.id === selectedId)) setSelectedId(visibleJobs[0].id);
  }, [visibleJobs, selectedId]);

  useEffect(() => {
    if (!selectedListing) {
      setSelectedJob(null);
      setDetailError('');
      setDetailLoading(false);
      return undefined;
    }
    let active = true;
    setSelectedJob(selectedListing);
    setDetailError('');
    setDetailLoading(true);
    jobService.get(selectedListing.id)
      .then((result) => { if (active) setSelectedJob(result.job); })
      .catch((e) => { if (active) setDetailError(parseApiError(e).message); })
      .finally(() => { if (active) setDetailLoading(false); });
    return () => { active = false; };
  }, [selectedListing?.id]);

  const submitSearch = (event) => {
    event.preventDefault();
    updateParams(params, setParams, { q: keywords.trim(), location: location.trim() });
  };

  const toggleFilter = (key, value) => {
    const current = (params.get(key) || '').split(',').filter(Boolean);
    updateParams(params, setParams, { [key]: current.includes(value) ? current.filter((item) => item !== value) : [...current, value] });
  };

  const submitTextFilters = (event) => {
    event.preventDefault();
    updateParams(params, setParams, { skills: skills.trim(), company: company.trim() });
  };

  return (
    <div className="student-opportunity-finder">
      <h1 className="sr-only">Browse opportunities</h1>
      <section className="student-welcome-card">
        <div>
          <h2>Welcome back{user?.firstName ? `, ${user.firstName}` : ''}</h2>
        </div>
      </section>

      <form className="student-search-bar" role="search" onSubmit={submitSearch}>
        <label className="student-search-field">
          <Icon name="search" size={20} />
          <span className="sr-only">Job title, keywords, or company</span>
          <input type="search" value={keywords} onChange={(event) => setKeywords(event.target.value)} placeholder="Job title, keywords, or company" />
        </label>
        <label className="student-search-field">
          <Icon name="pin" size={20} />
          <span className="sr-only">City, state, ZIP code, or remote</span>
          <input type="search" value={location} onChange={(event) => setLocation(event.target.value)} placeholder="City, state, ZIP code, or remote" />
        </label>
        <button className="btn btn-primary student-find-button" type="submit"><Icon name="search" size={17} />Find jobs</button>
      </form>

      <div className="student-opportunity-layout">
        <section className="student-list-panel" aria-label="Job recommendations">
          <div className="student-list-scroll">
            {profile?.hasResume === false && (
              <aside className="student-resume-prompt">
                <Icon name="file" size={21} />
                <div><strong>You haven’t uploaded a resume yet</strong><p>Upload your resume to make applying for opportunities faster.</p><Link to="/student/profile">Upload your resume</Link></div>
              </aside>
            )}
            {profileError && <Alert type="error">{profileError}</Alert>}

            <div className="student-list-heading">
              <div><h2>Jobs for you</h2><p>{data ? `${visibleJobs.length} shown · ${data.pagination.total} total` : 'Recommended opportunities'}</p></div>
              <label className="sr-only" htmlFor="student-sort">Sort jobs</label>
              <select id="student-sort" className="select student-sort" value={params.get('sort') || 'recent'} onChange={(event) => updateParams(params, setParams, { sort: event.target.value === 'recent' ? '' : event.target.value })}>
                {SORTS.map((sort) => <option key={sort.value} value={sort.value}>{sort.label}</option>)}
              </select>
            </div>

            <div className="student-category-tabs" role="group" aria-label="Opportunity category">
              {TYPES.map((type) => <button key={type.value} type="button" className={selectedType === type.value ? 'is-active' : ''} aria-pressed={selectedType === type.value} onClick={() => updateParams(params, setParams, { type: type.value })}>{type.label}</button>)}
            </div>

            <details className="student-filter-details">
              <summary>More filters</summary>
              <div className="student-filter-grid">
                {Object.entries(PARAMETER_OPTIONS).map(([key, options]) => (
                  <fieldset key={key} className="student-filter-checks">
                    <legend>{key === 'employmentType' ? 'Employment type' : 'Work arrangement'}</legend>
                    {Object.entries(options).map(([value, label]) => <label key={value}><input type="checkbox" checked={(params.get(key) || '').split(',').includes(value)} onChange={() => toggleFilter(key, value)} />{label}</label>)}
                  </fieldset>
                ))}
                <label>Date posted<select className="select" value={params.get('postedWithin') || ''} onChange={(event) => updateParams(params, setParams, { postedWithin: event.target.value })}>{POSTED.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
                <label>Application deadline<select className="select" value={params.get('deadlineWithin') || ''} onChange={(event) => updateParams(params, setParams, { deadlineWithin: event.target.value })}>{DEADLINES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
                <label>Posting status<select className="select" value={params.get('status') || 'open'} onChange={(event) => updateParams(params, setParams, { status: event.target.value === 'open' ? '' : event.target.value })}>{STATUSES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
              </div>
              <form className="student-filter-text" onSubmit={submitTextFilters}>
                <label>Skills<input className="input" value={skills} onChange={(event) => setSkills(event.target.value)} placeholder="e.g. SQL, React" /></label>
                <label>Company or office<input className="input" value={company} onChange={(event) => setCompany(event.target.value)} /></label>
                <button className="btn btn-secondary btn-sm" type="submit">Apply text filters</button>
              </form>
            </details>

            {error && <Alert type="error">{error}</Alert>}
            {loading && !data && <PageLoader />}
            {data && (
              <div className={`student-recommendation-list${loading ? ' is-loading' : ''}`} aria-busy={loading}>
                {visibleJobs.map((job) => <JobRecommendation key={job.id} job={job} selected={job.id === selectedId} onSelect={() => setSelectedId(job.id)} />)}
                {!visibleJobs.length && (
                  <div className="student-empty-list">
                    <h3>{jobs.length ? 'No recommendations left in this list' : 'No opportunities match your search'}</h3>
                    <p>{jobs.length ? 'Try another search to see more jobs.' : 'Try different keywords or location.'}</p>
                    <button className="btn btn-secondary btn-sm" type="button" onClick={() => updateParams(params, setParams, { q: '', location: '' })}>Clear search</button>
                  </div>
                )}
              </div>
            )}
            {data?.jobs?.length > 0 && data.pagination.totalPages > 1 && <Pagination pagination={{ ...data.pagination, page }} onPage={(nextPage) => updateParams(params, setParams, { page: nextPage === 1 ? '' : nextPage }, true)} />}
          </div>
        </section>

        <JobDetailPanel job={selectedJob} loading={detailLoading} error={detailError} />
      </div>
    </div>
  );
}

import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Alert from '../../components/common/Alert';
import Button from '../../components/common/Button';
import Icon from '../../components/common/Icon';
import { JobCardSkeletons } from '../../components/common/Spinner';
import ApplicationDemo from '../../components/jobs/ApplicationDemo';
import JobCard from '../../components/jobs/JobCard';
import useSlashFocus from '../../hooks/useSlashFocus';
import { useAuth } from '../../contexts/AuthContext';
import { jobService } from '../../services/jobService';
import { parseApiError } from '../../utils/errors';
import { dashboardFor } from '../../utils/roles';

// Each category maps to a filter the browse page already understands (type, employmentType, arrangement).
const CATEGORIES = [
  { label: 'Internships', sub: 'Learn on the job', icon: 'cap', query: 'type=internship' },
  { label: 'Jobs', sub: 'Start your career', icon: 'briefcase', query: 'type=job' },
  { label: 'Remote', sub: 'Work from anywhere', icon: 'wifi', query: 'arrangement=remote' },
  { label: 'Hybrid', sub: 'Mix office and home', icon: 'home', query: 'arrangement=hybrid' },
  { label: 'On-site', sub: 'On campus or in the office', icon: 'building', query: 'arrangement=on_site' },
  { label: 'Part-time', sub: 'Fits around classes', icon: 'clock', query: 'employmentType=part_time' },
];

const TYPE_OPTIONS = [{ value: '', label: 'All' }, { value: 'internship', label: 'Internships' }, { value: 'job', label: 'Jobs' }];

const FEED_TABS = [
  { id: 'recent', label: 'Recently posted', params: {} },
  { id: 'closing', label: 'Closing soon', params: { sort: 'deadline' } },
  { id: 'internship', label: 'Internships', params: { type: 'internship' } },
  { id: 'job', label: 'Jobs', params: { type: 'job' } },
];

const STEPS = [
  { name: 'Create an account', text: 'Register and confirm your email with a one-time code.' },
  { name: 'Find an opening', text: 'Search by title, company, skill or location.' },
  { name: 'Apply online', text: 'Upload your resume and any documents the posting asks for.' },
  { name: 'Follow the result', text: 'Every status change is recorded and sent to you.' },
];

export default function LandingPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [jobs, setJobs] = useState(null);
  const [total, setTotal] = useState(null);
  const [jobsError, setJobsError] = useState('');
  const [feed, setFeed] = useState('recent');
  const [search, setSearch] = useState({ q: '', location: '', type: '' });
  const searchRef = useRef(null);
  useSlashFocus(searchRef);

  const opportunitiesPath = user?.role === 'student' ? '/student/opportunities' : '/opportunities';

  const loadJobs = useCallback(() => {
    let active = true;
    setJobs(null);
    setJobsError('');
    const tab = FEED_TABS.find((t) => t.id === feed);
    jobService.list({ limit: 9, ...tab.params })
      .then((res) => {
        if (!active) return;
        setJobs(res.jobs || []);
        if (feed === 'recent' && res.pagination) setTotal(res.pagination.total);
      })
      .catch((err) => { if (active) { setJobs([]); setJobsError(parseApiError(err).message); } });
    return () => { active = false; };
  }, [feed, user?.id]);

  useEffect(() => loadJobs(), [loadJobs]);

  const submitSearch = (e) => {
    e.preventDefault();
    const p = new URLSearchParams();
    Object.entries(search).forEach(([k, v]) => { if (v.trim()) p.set(k, v.trim()); });
    const qs = p.toString();
    navigate(`${opportunitiesPath}${qs ? `?${qs}` : ''}`);
  };
  const setField = (k) => (e) => setSearch((s) => ({ ...s, [k]: e.target.value }));

  return (
    <>
      <section className="lp-hero" aria-labelledby="hero-heading">
        <div className="container lp-hero-inner">
          <div>
            <h1 id="hero-heading">Find the internship or job that starts your career.</h1>
            <p className="lead">Partner companies and campus offices post openings. Students apply and follow every step of the decision, all in one portal.</p>

            <form className="lp-search" role="search" aria-label="Search opportunities" onSubmit={submitSearch}>
              <div className="seg" role="group" aria-label="Opportunity type">
                {TYPE_OPTIONS.map((o) => (
                  <button key={o.value} type="button" aria-pressed={search.type === o.value} onClick={() => setSearch((x) => ({ ...x, type: o.value }))}>{o.label}</button>
                ))}
              </div>
              <div className="lp-search-row">
                <div className="field">
                  <label htmlFor="hero-q" className="sr-only">Keywords</label>
                  <span className="field-icon"><Icon name="search" size={18} /></span>
                  <input id="hero-q" ref={searchRef} className="input" type="search" placeholder="Job title, company or skill" value={search.q} onChange={setField('q')} />
                  <kbd className="kbd-hint" aria-hidden="true">/</kbd>
                </div>
                <div className="field">
                  <label htmlFor="hero-loc" className="sr-only">Location</label>
                  <span className="field-icon"><Icon name="pin" size={18} /></span>
                  <input id="hero-loc" className="input" type="search" placeholder="Location" value={search.location} onChange={setField('location')} />
                </div>
                <Button type="submit">Search</Button>
              </div>
            </form>

            {total !== null && (
              <p className="lp-count"><span className="lp-dot" aria-hidden="true" /><span><strong>{total}</strong> open {total === 1 ? 'opportunity' : 'opportunities'} right now</span></p>
            )}

            <div className="lp-popular">
              <span>Popular:</span>
              <Link to={`${opportunitiesPath}?type=internship`}>Internships</Link>
              <Link to={`${opportunitiesPath}?arrangement=remote`}>Remote</Link>
              <Link to={`${opportunitiesPath}?employmentType=part_time`}>Part-time</Link>
            </div>

            <div className="lp-hero-actions">
              {user ? (
                <Link className="btn btn-secondary" to={dashboardFor(user.role)}>Go to your dashboard</Link>
              ) : (
                <>
                  <Link className="btn btn-primary" to="/register">Create a student account</Link>
                  <Link className="btn btn-secondary" to="/opportunities">Browse opportunities</Link>
                </>
              )}
            </div>
          </div>

          <ApplicationDemo />
        </div>
      </section>

      <section className="lp-section" id="job-categories" aria-labelledby="cat-heading">
        <div className="container">
          <div className="lp-head">
            <div>
              <h2 id="cat-heading">Browse by category</h2>
              <p className="muted">Jump straight to the kind of work you are looking for.</p>
            </div>
          </div>
          <div className="cat-grid">
            {CATEGORIES.map((c) => (
              <Link key={c.label} className="cat-card" to={`${opportunitiesPath}?${c.query}`}>
                <span className="cat-icon"><Icon name={c.icon} size={22} /></span>
                <span><strong>{c.label}</strong><span className="cat-sub">{c.sub}</span></span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="lp-section tint" aria-labelledby="openings-heading">
        <div className="container">
          <div className="lp-head">
            <div>
              <h2 id="openings-heading">Open internships and jobs</h2>
              <p className="muted">Browse without signing in. Sign in as a student when you are ready to apply.</p>
            </div>
            <Link className="btn btn-secondary btn-sm" to={opportunitiesPath}>View all opportunities</Link>
          </div>

          <div className="tabs" role="group" aria-label="Show openings">
            {FEED_TABS.map((t) => (
              <button key={t.id} type="button" className={`tab${feed === t.id ? ' active' : ''}`} aria-pressed={feed === t.id} onClick={() => setFeed(t.id)}>{t.label}</button>
            ))}
          </div>

          <Alert type="error">{jobsError}</Alert>
          {jobsError && <Button variant="secondary" small onClick={loadJobs} style={{ marginBottom: 16 }}>Try again</Button>}
          {jobs === null ? (
            <div role="status" aria-label="Loading open opportunities"><JobCardSkeletons count={3} /></div>
          ) : jobs.length > 0 ? (
            <div className="card-list card-list-grid">
              {jobs.map((job) => <JobCard key={job.id} job={job} basePath={opportunitiesPath} />)}
            </div>
          ) : !jobsError && (
            <div className="empty-state">
              <h3>No openings here yet</h3>
              <p className="muted">Nothing has been posted in this view. Try another tab or browse everything.</p>
              <Link className="btn btn-secondary btn-sm" to={opportunitiesPath}>Browse opportunities</Link>
            </div>
          )}
        </div>
      </section>

      <section className="lp-section" aria-labelledby="flow-heading">
        <div className="container">
          <div className="section-head"><h2 id="flow-heading">How an application works</h2></div>
          <ol className="flow">
            {STEPS.map((s) => <li key={s.name}><strong>{s.name}</strong><span className="muted">{s.text}</span></li>)}
          </ol>
        </div>
      </section>

      {!user && (
        <section className="lp-section">
          <div className="container">
            <div className="lp-cta">
              <div>
                <h2>Ready to apply?</h2>
                <p>Create your account and start applying in minutes.</p>
              </div>
              <div className="cta-actions">
                <Link className="btn btn-light btn-lg" to="/register">Create your account</Link>
                <Link className="btn btn-ghost btn-lg" to="/login">Sign in</Link>
              </div>
            </div>
          </div>
        </section>
      )}
    </>
  );
}

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Alert from '../../components/common/Alert';
import { PageLoader } from '../../components/common/Spinner';
import StatCard from '../../components/dashboard/StatCard';
import JobCard from '../../components/jobs/JobCard';
import { useAuth } from '../../contexts/AuthContext';
import { studentService } from '../../services/profileService';
import { parseApiError } from '../../utils/errors';

const BASE = '/student/opportunities';

export default function StudentDashboard() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    studentService.getDashboard().then(setData).catch((e) => setError(parseApiError(e).message));
  }, []);

  if (error) return <Alert type="error">{error}</Alert>;
  if (!data) return <PageLoader />;
  const { stats, recentlyPosted, recommended, upcomingDeadlines, profileHints } = data;

  return (
    <>
      <div className="page-head dash-hero">
        <h1>Welcome, {user.firstName}</h1>
        <p>Here is where your search and applications stand today.</p>
      </div>

      <section aria-label="Overview" className="stat-grid">
        <StatCard label="Open internships" value={stats.openInternships} tone="brand" to={`${BASE}?type=internship`} />
        <StatCard label="Open jobs" value={stats.openJobs} tone="brand" to={`${BASE}?type=job`} />
        <StatCard label="Saved opportunities" value={stats.savedJobs ?? 0} to="/student/saved" />
        <StatCard label="Applications submitted" value={stats.totalApplications} to="/student/applications" />
        <StatCard label="Pending" value={stats.pending} tone="pending" to="/student/applications?status=pending" />
        <StatCard label="Shortlisted" value={stats.shortlisted} tone="shortlisted" to="/student/applications?status=shortlisted" />
        <StatCard label="Accepted" value={stats.accepted} tone="accepted" to="/student/applications?status=accepted" />
        <StatCard label="Rejected" value={stats.rejected} tone="rejected" to="/student/applications?status=rejected" />
      </section>

      <section className="dash-section" aria-labelledby="rec-h">
        <div className="dash-section-head">
          <h2 id="rec-h">Recommended for you</h2>
          <p className="muted">Matched from your skills, studies and the opening type. Each card shows why.</p>
        </div>
        {recommended.length > 0 ? (
          <div className="card-list">{recommended.map((j) => <JobCard key={j.id} job={j} basePath={BASE} showReasons />)}</div>
        ) : (
          <div className="card empty-card">
            <p style={{ marginBottom: 8 }}><strong>No recommendations yet.</strong></p>
            <p className="muted" style={{ margin: 0 }}>
              {profileHints.skillCount === 0 && !profileHints.hasEducation
                ? <>Add your skills and education on <Link to="/student/profile">My profile</Link> and matching openings will appear here.</>
                : <>Nothing open right now matches your profile. You can still <Link to={BASE}>browse everything</Link>.</>}
            </p>
          </div>
        )}
      </section>

      <section className="dash-section" aria-labelledby="dl-h">
        <div className="dash-section-head"><h2 id="dl-h">Upcoming deadlines</h2><p className="muted">Openings that close within two weeks.</p></div>
        {upcomingDeadlines.length > 0
          ? <div className="card-list">{upcomingDeadlines.map((j) => <JobCard key={j.id} job={j} basePath={BASE} variant="compact" />)}</div>
          : <div className="card empty-card"><p className="muted" style={{ margin: 0 }}>No openings are closing in the next two weeks.</p></div>}
      </section>

      <section className="dash-section" aria-labelledby="new-h">
        <div className="dash-section-head">
          <h2 id="new-h">Recently posted</h2>
          <Link to={BASE}>Browse all opportunities</Link>
        </div>
        {recentlyPosted.length > 0
          ? <div className="card-list">{recentlyPosted.map((j) => <JobCard key={j.id} job={j} basePath={BASE} />)}</div>
          : <div className="card empty-card"><p className="muted" style={{ margin: 0 }}>No opportunities have been posted yet.</p></div>}
      </section>
    </>
  );
}

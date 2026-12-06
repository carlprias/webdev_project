import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Alert from '../../components/common/Alert';
import { PageLoader } from '../../components/common/Spinner';
import StatCard from '../../components/dashboard/StatCard';
import { useAuth } from '../../contexts/AuthContext';
import { postingService } from '../../services/postingService';
import { parseApiError } from '../../utils/errors';
import { formatDate } from '../../utils/format';

export default function EmployerDashboard() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => { postingService.dashboard().then(setData).catch((e) => setError(parseApiError(e).message)); }, []);

  if (error) return <Alert type="error">{error}</Alert>;
  if (!data) return <PageLoader />;
  const { stats, recentApplications } = data;

  return (
    <>
      <div className="page-head page-head-row dash-hero">
        <div><h1>Welcome, {user.firstName}</h1><p>An overview of your recruitment activity.</p></div>
        <Link className="btn btn-primary" to="/employer/postings/new">Create posting</Link>
      </div>

      <section aria-label="Postings" className="stat-grid">
        <StatCard label="Job postings" value={stats.totalJobPostings} tone="brand" to="/employer/postings?type=job" />
        <StatCard label="Internship postings" value={stats.totalInternshipPostings} tone="brand" to="/employer/postings?type=internship" />
        <StatCard label="Active postings" value={stats.activePostings} tone="accepted" to="/employer/postings?status=open" />
        <StatCard label="Closed postings" value={stats.closedPostings} to="/employer/postings?status=closed" />
        <StatCard label="Drafts" value={stats.draftPostings} to="/employer/postings?status=draft" />
      </section>

      <section aria-label="Applications" className="stat-grid">
        <StatCard label="Applications received" value={stats.totalApplications} to="/employer/applicants" />
        <StatCard label="Pending" value={stats.pending} tone="pending" to="/employer/applicants?status=pending" />
        <StatCard label="Shortlisted" value={stats.shortlisted} tone="shortlisted" to="/employer/applicants?status=shortlisted" />
        <StatCard label="Accepted" value={stats.accepted} tone="accepted" to="/employer/applicants?status=accepted" />
        <StatCard label="Rejected" value={stats.rejected} tone="rejected" to="/employer/applicants?status=rejected" />
      </section>

      <section className="dash-section" aria-labelledby="recent-h">
        <div className="dash-section-head"><h2 id="recent-h">Recently submitted applications</h2></div>
        <div className="card table-card">
          <div className="table-scroll">
            <table className="table">
              <thead><tr><th>Applicant</th><th>Posting</th><th>Reference</th><th>Applied</th><th>Status</th></tr></thead>
              <tbody>
                {recentApplications.map((a) => (
                  <tr key={a.id}>
                    <td><Link to={`/employer/applicants/${a.id}`}><strong>{a.studentName}</strong></Link></td>
                    <td>{a.jobTitle}</td>
                    <td>{a.reference}</td>
                    <td>{formatDate(a.appliedAt.slice(0, 10))}</td>
                    <td><span className={`badge badge-app-${a.status}`}>{a.status[0].toUpperCase() + a.status.slice(1)}</span></td>
                  </tr>
                ))}
                {!recentApplications.length && <tr><td colSpan="5" className="empty-cell">No applications yet. They appear here as students apply to your postings.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </>
  );
}

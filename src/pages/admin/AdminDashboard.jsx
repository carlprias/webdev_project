import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Alert from '../../components/common/Alert';
import { PageLoader } from '../../components/common/Spinner';
import StatCard from '../../components/dashboard/StatCard';
import { useAuth } from '../../contexts/AuthContext';
import { adminService } from '../../services/adminService';
import { parseApiError } from '../../utils/errors';

const STATUS_BARS = [['pending', 'Pending', 'pending'], ['shortlisted', 'Shortlisted', 'shortlisted'], ['accepted', 'Accepted', 'accepted'], ['rejected', 'Rejected', 'rejected']];
const when = (iso) => new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
export const actionLabel = (a) => a.toLowerCase().replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

export default function AdminDashboard() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { adminService.dashboard().then(setData).catch((e) => setError(parseApiError(e).message)); }, []);

  if (error) return <Alert type="error">{error}</Alert>;
  if (!data) return <PageLoader />;
  const { users, postings, applications, lastSevenDays, topPostings, recentActivity } = data;

  return (
    <>
      <div className="page-head dash-hero"><h1>Welcome, {user.firstName}</h1><p>A system-wide view of accounts, postings and applications.</p></div>

      <section aria-label="Users" className="stat-grid">
        <StatCard label="Registered users" value={users.total} tone="brand" to="/admin/users" />
        <StatCard label="Student accounts" value={users.students} to="/admin/users?role=student" />
        <StatCard label="Staff and employer accounts" value={users.employers} to="/admin/employers" />
        <StatCard label="Administrators" value={users.admins} to="/admin/users?role=admin" />
      </section>

      <section aria-label="Postings" className="stat-grid">
        <StatCard label="Job postings" value={postings.jobs} tone="brand" to="/admin/postings?type=job" />
        <StatCard label="Internship postings" value={postings.internships} tone="brand" to="/admin/postings?type=internship" />
        <StatCard label="Open postings" value={postings.open} tone="accepted" to="/admin/postings?status=open" />
        <StatCard label="Closed postings" value={postings.closed} to="/admin/postings?status=closed" />
      </section>

      <section aria-label="Applications" className="stat-grid">
        <StatCard label="Total applications" value={applications.total} to="/admin/applications" />
        <StatCard label="Pending applications" value={applications.pending} tone="pending" to="/admin/applications?status=pending" />
        <StatCard label="Shortlisted applications" value={applications.shortlisted} tone="shortlisted" to="/admin/applications?status=shortlisted" />
        <StatCard label="Accepted applications" value={applications.accepted} tone="accepted" to="/admin/applications?status=accepted" />
        <StatCard label="Rejected applications" value={applications.rejected} tone="rejected" to="/admin/applications?status=rejected" />
      </section>

      <div className="dash-columns">
        <section className="card" aria-labelledby="overview-h">
          <h2 id="overview-h">Recruitment overview</h2>
          <ul className="bars" aria-label="Applications by status">
            {STATUS_BARS.map(([key, label, tone]) => {
              const pct = applications.total ? Math.round((applications[key] / applications.total) * 100) : 0;
              return (
                <li key={key} className="bar-row">
                  <span className="bar-label">{label}</span>
                  <span className="bar-track" aria-hidden="true"><span className={`bar-fill bar-${tone}`} style={{ width: `${pct}%` }} /></span>
                  <span className="bar-value">{applications[key]} <span className="muted">({pct}%)</span></span>
                </li>
              );
            })}
          </ul>
          <dl className="detail-grid" style={{ marginTop: 16 }}>
            <div><dt>New users, last 7 days</dt><dd>{lastSevenDays.newUsers}</dd></div>
            <div><dt>New applications, last 7 days</dt><dd>{lastSevenDays.newApplications}</dd></div>
            <div><dt>New postings, last 7 days</dt><dd>{lastSevenDays.newPostings}</dd></div>
            <div><dt>Postings closing within a week</dt><dd><Link to="/admin/postings?status=open&deadlineWithin=7">{postings.closingSoon}</Link></dd></div>
            <div><dt>Drafts / scheduled / removed</dt><dd>{postings.drafts} / {postings.scheduled} / {postings.removed}</dd></div>
            <div><dt>Accounts awaiting verification</dt><dd>{users.pendingVerification}</dd></div>
          </dl>
        </section>

        <section className="card" aria-labelledby="top-h">
          <h2 id="top-h">Postings with the most applicants</h2>
          {topPostings.length ? (
            <ol className="plain-list">
              {topPostings.map((p) => <li key={p.id}><Link to={`/admin/postings/${p.id}`}>{p.title}</Link> <span className="muted">· {p.organizationName} · {p.applicants} applicant{p.applicants === 1 ? '' : 's'}</span></li>)}
            </ol>
          ) : <p className="muted">No applications have been submitted yet.</p>}
        </section>
      </div>

      <section className="dash-section" aria-labelledby="act-h">
        <div className="dash-section-head"><h2 id="act-h">Recent system activity</h2><Link to="/admin/activity">View the full activity log</Link></div>
        <div className="card table-card">
          <div className="table-scroll">
            <table className="table">
              <thead><tr><th>When</th><th>User</th><th>Action</th><th>Details</th></tr></thead>
              <tbody>
                {recentActivity.map((a) => (
                  <tr key={a.id}>
                    <td>{when(a.createdAt)}</td>
                    <td>{a.user ? <>{a.user.name}<span className="cell-sub">{a.user.role}</span></> : <span className="muted">System</span>}</td>
                    <td><span className="chip chip-plain">{actionLabel(a.action)}</span></td>
                    <td>{a.description}</td>
                  </tr>
                ))}
                {!recentActivity.length && <tr><td colSpan="4" className="empty-cell">No activity has been recorded yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </>
  );
}

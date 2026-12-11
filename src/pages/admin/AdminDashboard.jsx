import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Alert from '../../components/common/Alert';
import CreateAccountModal from '../../components/admin/CreateAccountModal';
import Icon from '../../components/common/Icon';
import { PageLoader } from '../../components/common/Spinner';
import StatCard from '../../components/dashboard/StatCard';
import { useAuth } from '../../contexts/AuthContext';
import { adminService } from '../../services/adminService';
import { parseApiError } from '../../utils/errors';

const STATUS_BARS = [['pending', 'Pending', 'pending'], ['shortlisted', 'Shortlisted', 'shortlisted'], ['accepted', 'Accepted', 'accepted'], ['rejected', 'Rejected', 'rejected']];
const when = (iso) => new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
export const actionLabel = (a) => a.toLowerCase().replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

const ACCOUNT_TYPES = {
  student: 'student',
  employer: 'staff or employer',
  admin: 'administrator',
};

function AccountStatCard({ label, value, to, tone, role, onAdd }) {
  return (
    <div className="admin-account-stat">
      <StatCard label={label} value={value} tone={tone} to={to} showArrow={false} />
      <button className="admin-stat-add" type="button" aria-label={`Create ${ACCOUNT_TYPES[role]} account`} onClick={() => onAdd(role)}>
        <Icon name="plus" size={17} />
      </button>
    </div>
  );
}

export default function AdminDashboard() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [creatingAccount, setCreatingAccount] = useState(null);
  const loadDashboard = useCallback(() => {
    setError('');
    adminService.dashboard().then(setData).catch((e) => setError(parseApiError(e).message));
  }, []);
  useEffect(() => { loadDashboard(); }, [loadDashboard]);

  if (error) return <Alert type="error">{error}</Alert>;
  if (!data) return <PageLoader />;
  const { users, postings, applications, lastSevenDays, topPostings, recentActivity } = data;

  return (
    <>
      <div className="page-head dash-hero"><h1>Welcome, {user.firstName}</h1></div>

      <div className="admin-stat-groups">
        <section aria-label="Users" className="admin-stat-group admin-stat-group-accounts">
          <h2 className="admin-stat-group-title">Accounts</h2>
          <div className="stat-grid">
            <div className="admin-account-stat">
              <StatCard label="Registered" value={users.total} tone="brand" to="/admin/users" showArrow={false} />
            </div>
            <AccountStatCard label="Student" value={users.students} to="/admin/users?role=student" role="student" onAdd={(role) => setCreatingAccount({ role, lockRole: true })} />
            <AccountStatCard label="Staff and Employer" value={users.employers} to="/admin/employers" role="employer" onAdd={(role) => setCreatingAccount({ role, lockRole: true })} />
            <AccountStatCard label="Administrator" value={users.admins} to="/admin/users?role=admin" role="admin" onAdd={(role) => setCreatingAccount({ role, lockRole: true })} />
          </div>
        </section>

        <section aria-label="Postings" className="admin-stat-group admin-stat-group-postings">
          <h2 className="admin-stat-group-title">Postings</h2>
          <div className="stat-grid">
            <StatCard label="Job Postings" value={postings.jobs} tone="brand" to="/admin/postings?type=job" />
            <StatCard label="Internship" value={postings.internships} tone="brand" to="/admin/postings?type=internship" />
            <StatCard label="Open" value={postings.open} tone="accepted" to="/admin/postings?status=open" />
            <StatCard label="Closed" value={postings.closed} tone="neutral" to="/admin/postings?status=closed" />
          </div>
        </section>

        <section aria-label="Applications" className="admin-stat-group admin-stat-group-applications">
          <h2 className="admin-stat-group-title">Applications</h2>
          <div className="stat-grid admin-applications-stat-grid">
            <StatCard label="Total Applications" value={applications.total} to="/admin/applications" statusIndicator />
            <StatCard label="Pending" value={applications.pending} tone="pending" to="/admin/applications?status=pending" statusIndicator />
            <StatCard label="Shortlisted" value={applications.shortlisted} tone="shortlisted" to="/admin/applications?status=shortlisted" statusIndicator />
            <StatCard label="Accepted" value={applications.accepted} tone="accepted" to="/admin/applications?status=accepted" statusIndicator />
            <StatCard label="Rejected" value={applications.rejected} tone="rejected" to="/admin/applications?status=rejected" statusIndicator />
          </div>
        </section>
      </div>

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
          </dl>
        </section>

        <section className="card" aria-labelledby="top-h">
          <h2 id="top-h">Postings with the most applicants</h2>
          {topPostings.length ? (
            <ol className="top-postings-list">
              {topPostings.map((p) => (
                <li key={p.id}>
                  <Link to={`/admin/postings/${p.id}`}>{p.title}</Link>
                  <span>{p.organizationName || 'Organization not set'}</span>
                  <strong>{p.applicantCount ?? p.applicants ?? 0}</strong>
                </li>
              ))}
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

      {creatingAccount && (
        <CreateAccountModal
          defaultRole={creatingAccount.role}
          lockRole={creatingAccount.lockRole}
          onClose={() => setCreatingAccount(null)}
          onCreated={() => {
            setCreatingAccount(null);
            loadDashboard();
          }}
        />
      )}
    </>
  );
}

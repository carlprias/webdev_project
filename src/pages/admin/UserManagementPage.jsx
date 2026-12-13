import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Alert from '../../components/common/Alert';
import Button from '../../components/common/Button';
import Pagination from '../../components/common/Pagination';
import StatusBadge from '../../components/common/StatusBadge';
import { PageLoader } from '../../components/common/Spinner';
import CreateAccountModal from '../../components/admin/CreateAccountModal';
import UserDetailModal from '../../components/admin/UserDetailModal';
import { useAuth } from '../../contexts/AuthContext';
import useDebounce from '../../hooks/useDebounce';
import { adminService } from '../../services/adminService';
import { parseApiError } from '../../utils/errors';
import { ROLE_LABELS } from '../../utils/roles';

const STATUS_FILTERS = [
  { value: '', label: 'All statuses' },
  { value: 'active', label: 'Active' },
  { value: 'deactivated', label: 'Deactivated' },
  { value: 'suspended', label: 'Suspended' },
];

/** Used for both "Users" (all roles) and "Staff/Employers" (fixedRole = employer). */
export default function UserManagementPage({ title, description, fixedRole = '' }) {
  const { user: me } = useAuth();
  const [search, setSearch] = useState('');
  const [urlParams] = useSearchParams();
  const [role, setRole] = useState(fixedRole || urlParams.get('role') || '');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState('');
  const debouncedSearch = useDebounce(search);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await adminService.listUsers({ search: debouncedSearch || undefined, role: (fixedRole || role) || undefined, status: status || undefined, page, limit: 10 });
      setData(res);
    } catch (err) {
      setError(parseApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, role, status, page, fixedRole]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setPage(1); }, [debouncedSearch, role, status]);

  return (
    <>
      <div className="page-head page-head-row">
        <div><h1>{title}</h1><p>{description}</p></div>
        <Button onClick={() => setCreating(true)}>{fixedRole === 'employer' ? 'Create staff/employer' : 'Create account'}</Button>
      </div>
      <Alert type="success">{notice}</Alert>

      <div className="toolbar" role="search">
        <div className="field toolbar-search">
          <label htmlFor="user-search" className="sr-only">Search users</label>
          <input id="user-search" className="input" type="search" placeholder="Search by name, email or organization" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        {!fixedRole && (
          <div className="field">
            <label htmlFor="role-filter" className="sr-only">Filter by role</label>
            <select id="role-filter" className="select" value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="">All roles</option>
              {Object.entries(ROLE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </div>
        )}
        <div className="field">
          <label htmlFor="status-filter" className="sr-only">Filter by status</label>
          <select id="status-filter" className="select" value={status} onChange={(e) => setStatus(e.target.value)}>
            {STATUS_FILTERS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </div>
      </div>

      <Alert type="error">{error}</Alert>
      {loading && !data ? <PageLoader /> : (
        <div className="card table-card" aria-busy={loading}>
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Joined</th><th><span className="sr-only">Actions</span></th></tr>
              </thead>
              <tbody>
                {data?.users.map((u) => (
                  <tr key={u.id}>
                    <td><strong>{u.firstName} {u.lastName}</strong>{u.organizationName && <span className="cell-sub">{u.organizationName}</span>}</td>
                    <td>{u.email}</td>
                    <td>{(u.roles || [u.role]).map((r) => <span key={r} className={`badge badge-role badge-role-${r}`} style={{ marginRight: 4 }}>{ROLE_LABELS[r]}</span>)}</td>
                    <td><StatusBadge status={u.accountStatus} /></td>
                    <td>{new Date(u.createdAt).toLocaleDateString()}</td>
                    <td><Button variant="secondary" small onClick={() => setSelected(u.id)}>Manage</Button></td>
                  </tr>
                ))}
                {data && !data.users.length && <tr><td colSpan="6" className="empty-cell">No users match these filters.</td></tr>}
              </tbody>
            </table>
          </div>
          <Pagination pagination={data?.pagination} onPage={setPage} />
        </div>
      )}

      {selected && <UserDetailModal
        userId={selected}
        currentUserId={me.id}
        onClose={() => setSelected(null)}
        onChanged={load}
        onDeleted={() => { setSelected(null); setNotice('Account deleted.'); load(); }}
      />}
      {creating && (
        <CreateAccountModal
          defaultRole={fixedRole || 'employer'} lockRole={fixedRole === 'employer'}
          onClose={() => setCreating(false)}
          onCreated={() => { setNotice('Account created. The user can set a password from the Forgot password page.'); load(); }}
        />
      )}
    </>
  );
}

import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Alert from '../../components/common/Alert';
import Button from '../../components/common/Button';
import Pagination from '../../components/common/Pagination';
import { PageLoader } from '../../components/common/Spinner';
import useDebounce from '../../hooks/useDebounce';
import { adminService } from '../../services/adminService';
import { parseApiError } from '../../utils/errors';
import { actionLabel } from './AdminDashboard';

const time = (iso) => new Date(iso).toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' });

export default function ActivityLogPage() {
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get('q') || '');
  const debounced = useDebounce(search);
  const get = (k) => params.get(k) || '';
  const page = Math.max(1, parseInt(params.get('page'), 10) || 1);
  const [data, setData] = useState(null);
  const [actions, setActions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const setParam = useCallback((changes, keepPage = false) => {
    const next = new URLSearchParams(params);
    Object.entries(changes).forEach(([k, v]) => { if (v) next.set(k, v); else next.delete(k); });
    if (!keepPage) next.delete('page');
    setParams(next, { replace: true });
  }, [params, setParams]);
  useEffect(() => { if (debounced !== get('q')) setParam({ q: debounced }); }, [debounced]); // eslint-disable-line react-hooks/exhaustive-deps

  const qs = params.toString();
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const res = await adminService.activityLogs({ ...Object.fromEntries(new URLSearchParams(qs)), limit: 25 });
      setData(res); setActions(res.actions);
    } catch (err) { setError(parseApiError(err).message); } finally { setLoading(false); }
  }, [qs]);
  useEffect(() => { load(); }, [load]);

  const filtered = !!(get('q') || get('action') || get('from') || get('to') || get('userId'));
  return (
    <>
      <div className="page-head"><h1>Activity log</h1><p>Sign-ins, registrations, account changes, postings, applications and administrative actions.</p></div>
      <div className="toolbar" role="search">
        <div className="field toolbar-search">
          <label htmlFor="log-search" className="sr-only">Search the activity log</label>
          <input id="log-search" className="input" type="search" placeholder="Search by user, email, details or IP address" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="log-action" className="sr-only">Filter by action</label>
          <select id="log-action" className="select" value={get('action')} onChange={(e) => setParam({ action: e.target.value })}>
            <option value="">All actions</option>
            {actions.map((a) => <option key={a} value={a}>{actionLabel(a)}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="log-from">From</label>
          <input id="log-from" className="input" type="date" value={get('from')} max={get('to') || undefined} onChange={(e) => setParam({ from: e.target.value })} />
        </div>
        <div className="field">
          <label htmlFor="log-to">To</label>
          <input id="log-to" className="input" type="date" value={get('to')} min={get('from') || undefined} onChange={(e) => setParam({ to: e.target.value })} />
        </div>
      </div>
      {get('userId') && <p className="filter-chips"><span className="chip chip-plain">Showing one user <button type="button" aria-label="Clear user filter" onClick={() => setParam({ userId: '' })}>×</button></span></p>}
      {error && <><Alert type="error">{error}</Alert><Button variant="secondary" small onClick={load}>Try again</Button></>}
      {loading && !data ? <PageLoader /> : data && (
        <div className="card table-card" aria-busy={loading}>
          <div className="table-scroll">
            <table className="table">
              <thead><tr><th>When</th><th>User</th><th>Action</th><th>Details</th><th>IP address</th></tr></thead>
              <tbody>
                {data.logs.map((l) => (
                  <tr key={l.id}>
                    <td className="nowrap">{time(l.createdAt)}</td>
                    <td>{l.user ? <><strong>{l.user.name}</strong><span className="cell-sub">{l.user.email} · {l.user.role}</span></> : <span className="muted">System or unknown user</span>}</td>
                    <td><span className="chip chip-plain">{actionLabel(l.action)}</span></td>
                    <td>{l.description}</td>
                    <td>{l.ipAddress || <span className="muted">—</span>}</td>
                  </tr>
                ))}
                {!data.logs.length && <tr><td colSpan="5" className="empty-cell">{filtered ? 'No log entries match these filters.' : 'No activity has been recorded yet.'}</td></tr>}
              </tbody>
            </table>
          </div>
          <Pagination pagination={{ ...data.pagination, page }} onPage={(n) => setParam({ page: n === 1 ? '' : String(n) }, true)} />
        </div>
      )}
    </>
  );
}

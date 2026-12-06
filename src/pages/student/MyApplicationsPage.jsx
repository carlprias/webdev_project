import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Alert from '../../components/common/Alert';
import ApplicationStatusBadge from '../../components/common/ApplicationStatusBadge';
import Avatar from '../../components/common/Avatar';
import Button from '../../components/common/Button';
import Pagination from '../../components/common/Pagination';
import { PageLoader } from '../../components/common/Spinner';
import StatusTabs from '../../components/applications/StatusTabs';
import useDebounce from '../../hooks/useDebounce';
import { applicationService } from '../../services/applicationService';
import { fileUrls } from '../../services/profileService';
import { parseApiError } from '../../utils/errors';

const SORTS = [{ value: 'recent', label: 'Most recent' }, { value: 'oldest', label: 'Oldest' }, { value: 'updated', label: 'Recently updated' }, { value: 'title', label: 'Opportunity title' }];
const day = (iso) => new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });

export default function MyApplicationsPage() {
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get('q') || '');
  const debounced = useDebounce(search);
  const status = params.get('status') || '';
  const sort = params.get('sort') || 'recent';
  const page = Math.max(1, parseInt(params.get('page'), 10) || 1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const setParam = useCallback((changes, keepPage = false) => {
    const next = new URLSearchParams(params);
    Object.entries(changes).forEach(([k, v]) => { if (v) next.set(k, v); else next.delete(k); });
    if (!keepPage) next.delete('page');
    setParams(next, { replace: true });
  }, [params, setParams]);

  useEffect(() => { if (debounced !== (params.get('q') || '')) setParam({ q: debounced }); }, [debounced]); // eslint-disable-line react-hooks/exhaustive-deps

  const qs = params.toString();
  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try { setData(await applicationService.listMine({ ...Object.fromEntries(new URLSearchParams(qs)), limit: 10 })); }
    catch (err) { setError(parseApiError(err).message); }
    finally { setLoading(false); }
  }, [qs]);
  useEffect(() => { load(); }, [load]);

  const filtered = !!(status || params.get('q'));

  return (
    <>
      <div className="page-head"><h1>My applications</h1><p>Every application you have submitted and where it stands.</p></div>
      <StatusTabs value={status} counts={data?.counts} onChange={(v) => setParam({ status: v })} />
      <div className="toolbar" role="search">
        <div className="field toolbar-search">
          <label htmlFor="app-search" className="sr-only">Search applications</label>
          <input id="app-search" className="input" type="search" placeholder="Search by title, company or reference number" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="app-sort" className="sr-only">Sort by</label>
          <select id="app-sort" className="select" value={sort} onChange={(e) => setParam({ sort: e.target.value === 'recent' ? '' : e.target.value })}>
            {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </div>
      </div>

      {error && <><Alert type="error">{error}</Alert><Button variant="secondary" small onClick={load}>Try again</Button></>}
      {loading && !data ? <PageLoader /> : data && (
        <div className="card table-card" aria-busy={loading}>
          <div className="table-scroll">
            <table className="table">
              <thead><tr><th>Opportunity</th><th>Reference</th><th>Applied</th><th>Status</th><th>Last update</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {data.applications.map((a) => (
                  <tr key={a.id}>
                    <td>
                      <div className="cell-org">
                        <Avatar src={a.organization.hasLogo ? fileUrls.logo(a.organization.id) : null} name={a.organization.name} size={36} square />
                        <div><strong>{a.job.title}</strong><span className="cell-sub">{a.organization.name}</span></div>
                      </div>
                    </td>
                    <td><code className="ref">{a.reference}</code></td>
                    <td>{day(a.appliedAt)}</td>
                    <td><ApplicationStatusBadge status={a.status} /></td>
                    <td>{day(a.lastStatusUpdate)}</td>
                    <td>
                      <div className="row-actions">
                        <Link className="btn btn-secondary btn-sm" to={`/student/applications/${a.id}`} aria-label={`View details of application ${a.reference}`}>View details</Link>
                        <Link className="btn btn-ghost btn-sm" to={`/student/opportunities/${a.job.id}`} aria-label={`View posting: ${a.job.title}`}>View posting</Link>
                      </div>
                    </td>
                  </tr>
                ))}
                {!data.applications.length && (
                  <tr><td colSpan="6" className="empty-cell">
                    {filtered ? 'No applications match these filters.' : <>You have not applied to anything yet. <Link to="/student/opportunities">Browse opportunities</Link>.</>}
                  </td></tr>
                )}
              </tbody>
            </table>
          </div>
          <Pagination pagination={{ ...data.pagination, page }} onPage={(n) => setParam({ page: n === 1 ? '' : String(n) }, true)} />
        </div>
      )}
    </>
  );
}

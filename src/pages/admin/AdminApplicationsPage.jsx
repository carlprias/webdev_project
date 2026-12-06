import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Alert from '../../components/common/Alert';
import ApplicationStatusBadge from '../../components/common/ApplicationStatusBadge';
import Button from '../../components/common/Button';
import Pagination from '../../components/common/Pagination';
import { PageLoader } from '../../components/common/Spinner';
import StatusTabs from '../../components/applications/StatusTabs';
import useDebounce from '../../hooks/useDebounce';
import { adminService } from '../../services/adminService';
import { parseApiError } from '../../utils/errors';
import { STATUS_LABELS } from '../../utils/applicationStatus';

const SORTS = [{ value: 'recent', label: 'Newest first' }, { value: 'oldest', label: 'Oldest first' }, { value: 'updated', label: 'Recently updated' }, { value: 'name', label: 'Applicant name' }, { value: 'title', label: 'Opportunity title' }];
const day = (iso) => new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
const time = (iso) => new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });

function useUrlFilters() {
  const [params, setParams] = useSearchParams();
  const setParam = useCallback((changes, keepPage = false) => {
    const next = new URLSearchParams(params);
    Object.entries(changes).forEach(([k, v]) => { if (v) next.set(k, v); else next.delete(k); });
    if (!keepPage) next.delete('page');
    setParams(next, { replace: true });
  }, [params, setParams]);
  return [params, setParam];
}

function ApplicationsList({ params, setParam }) {
  const [search, setSearch] = useState(params.get('q') || '');
  const debounced = useDebounce(search);
  const status = params.get('status') || '';
  const sort = params.get('sort') || 'recent';
  const jobId = params.get('jobId') || '';
  const studentId = params.get('studentId') || '';
  const page = Math.max(1, parseInt(params.get('page'), 10) || 1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => { if (debounced !== (params.get('q') || '')) setParam({ q: debounced }); }, [debounced]); // eslint-disable-line react-hooks/exhaustive-deps
  const qs = params.toString();
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const p = Object.fromEntries(new URLSearchParams(qs)); delete p.view;
      setData(await adminService.listApplications({ ...p, limit: 10 }));
    } catch (err) { setError(parseApiError(err).message); } finally { setLoading(false); }
  }, [qs]);
  useEffect(() => { load(); }, [load]);

  const first = data?.applications[0];
  return (
    <>
      <StatusTabs value={status} counts={data?.counts} onChange={(v) => setParam({ status: v })} />
      {(jobId || studentId) && (
        <p className="filter-chips">
          {jobId && <span className="chip chip-plain">Opportunity: {first && String(first.job.id) === jobId ? first.job.title : `#${jobId}`} <button type="button" aria-label="Clear opportunity filter" onClick={() => setParam({ jobId: '' })}>×</button></span>}
          {studentId && <span className="chip chip-plain">Student: {first && String(first.applicant.id) === studentId ? first.applicant.name : `#${studentId}`} <button type="button" aria-label="Clear student filter" onClick={() => setParam({ studentId: '' })}>×</button></span>}
        </p>
      )}
      <div className="toolbar" role="search">
        <div className="field toolbar-search">
          <label htmlFor="aa-search" className="sr-only">Search applications</label>
          <input id="aa-search" className="input" type="search" placeholder="Search by applicant, email, opportunity, company or reference" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="aa-sort" className="sr-only">Sort by</label>
          <select id="aa-sort" className="select" value={sort} onChange={(e) => setParam({ sort: e.target.value === 'recent' ? '' : e.target.value })}>
            {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </div>
      </div>
      {error && <><Alert type="error">{error}</Alert><Button variant="secondary" small onClick={load}>Try again</Button></>}
      {loading && !data ? <PageLoader /> : data && (
        <div className="card table-card" aria-busy={loading}>
          <div className="table-scroll">
            <table className="table">
              <thead><tr><th>Applicant</th><th>Opportunity</th><th>Reference</th><th>Applied</th><th>Status</th><th>Last update</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {data.applications.map((a) => (
                  <tr key={a.id}>
                    <td><strong>{a.applicant.name}</strong><span className="cell-sub">{a.applicant.email}</span></td>
                    <td>{a.job.title}<span className="cell-sub">{a.organization.name}</span></td>
                    <td><code className="ref">{a.reference}</code></td>
                    <td>{day(a.appliedAt)}</td>
                    <td><ApplicationStatusBadge status={a.status} /></td>
                    <td>{day(a.lastStatusUpdate)}</td>
                    <td><Link className="btn btn-secondary btn-sm" to={`/admin/applications/${a.id}`} aria-label={`View application ${a.reference}`}>View</Link></td>
                  </tr>
                ))}
                {!data.applications.length && <tr><td colSpan="7" className="empty-cell">No applications match these filters.</td></tr>}
              </tbody>
            </table>
          </div>
          <Pagination pagination={{ ...data.pagination, page }} onPage={(n) => setParam({ page: n === 1 ? '' : String(n) }, true)} />
        </div>
      )}
    </>
  );
}

function StatusChanges({ params, setParam }) {
  const [search, setSearch] = useState(params.get('q') || '');
  const debounced = useDebounce(search);
  const status = params.get('status') || '';
  const kind = params.get('kind') || '';
  const page = Math.max(1, parseInt(params.get('page'), 10) || 1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => { if (debounced !== (params.get('q') || '')) setParam({ q: debounced }); }, [debounced]); // eslint-disable-line react-hooks/exhaustive-deps
  const qs = params.toString();
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const p = Object.fromEntries(new URLSearchParams(qs)); delete p.view; delete p.jobId; delete p.studentId; delete p.sort;
      setData(await adminService.statusChanges({ ...p, limit: 15 }));
    } catch (err) { setError(parseApiError(err).message); } finally { setLoading(false); }
  }, [qs]);
  useEffect(() => { load(); }, [load]);

  return (
    <>
      <div className="toolbar" role="search">
        <div className="field toolbar-search">
          <label htmlFor="sc-search" className="sr-only">Search status changes</label>
          <input id="sc-search" className="input" type="search" placeholder="Search by reference, applicant, opportunity or company" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="sc-kind" className="sr-only">Type of change</label>
          <select id="sc-kind" className="select" value={kind} onChange={(e) => setParam({ kind: e.target.value })}>
            <option value="">All changes</option><option value="decisions">Employer decisions</option><option value="submissions">Submissions and resubmissions</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="sc-status" className="sr-only">New status</label>
          <select id="sc-status" className="select" value={status} onChange={(e) => setParam({ status: e.target.value })}>
            <option value="">Any new status</option>
            {Object.entries(STATUS_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>
      </div>
      {error && <><Alert type="error">{error}</Alert><Button variant="secondary" small onClick={load}>Try again</Button></>}
      {loading && !data ? <PageLoader /> : data && (
        <div className="card table-card" aria-busy={loading}>
          <div className="table-scroll">
            <table className="table">
              <thead><tr><th>When</th><th>Application</th><th>Change</th><th>Changed by</th><th>Remarks</th></tr></thead>
              <tbody>
                {data.changes.map((c) => (
                  <tr key={c.id}>
                    <td>{time(c.changedAt)}</td>
                    <td><Link to={`/admin/applications/${c.application.id}`}><code className="ref">{c.application.reference}</code></Link><span className="cell-sub">{c.student} · {c.job.title}</span></td>
                    <td>{c.previousStatus ? <><ApplicationStatusBadge status={c.previousStatus} /> <span aria-label="to">→</span> </> : <span className="muted">Submitted · </span>}<ApplicationStatusBadge status={c.newStatus} /></td>
                    <td>{c.actor ? <>{c.actor.name}<span className="cell-sub">{c.actor.role}</span></> : <span className="muted">Unknown</span>}</td>
                    <td className="pre">{c.actor?.role === 'student' ? <span className="muted">—</span> : c.remarks || <span className="muted">—</span>}</td>
                  </tr>
                ))}
                {!data.changes.length && <tr><td colSpan="5" className="empty-cell">No status changes match these filters.</td></tr>}
              </tbody>
            </table>
          </div>
          <Pagination pagination={{ ...data.pagination, page }} onPage={(n) => setParam({ page: n === 1 ? '' : String(n) }, true)} />
        </div>
      )}
    </>
  );
}

export default function AdminApplicationsPage() {
  const [params, setParam] = useUrlFilters();
  const view = params.get('view') === 'changes' ? 'changes' : 'applications';
  return (
    <>
      <div className="page-head"><h1>Application monitoring</h1><p>Follow every application and every status change. Employers decide; you oversee.</p></div>
      <div className="category-tabs" role="group" aria-label="View">
        <button type="button" className={`tab${view === 'applications' ? ' active' : ''}`} aria-pressed={view === 'applications'} onClick={() => setParam({ view: '', q: '', status: '', kind: '' })}>Applications</button>
        <button type="button" className={`tab${view === 'changes' ? ' active' : ''}`} aria-pressed={view === 'changes'} onClick={() => setParam({ view: 'changes', q: '', status: '', kind: '', jobId: '', studentId: '' })}>Status changes</button>
      </div>
      {view === 'applications' ? <ApplicationsList params={params} setParam={setParam} /> : <StatusChanges params={params} setParam={setParam} />}
    </>
  );
}

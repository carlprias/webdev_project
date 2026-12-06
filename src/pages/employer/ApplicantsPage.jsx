import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Alert from '../../components/common/Alert';
import ApplicationStatusBadge from '../../components/common/ApplicationStatusBadge';
import Button from '../../components/common/Button';
import Pagination from '../../components/common/Pagination';
import { PageLoader } from '../../components/common/Spinner';
import StatusTabs from '../../components/applications/StatusTabs';
import useDebounce from '../../hooks/useDebounce';
import { applicationService } from '../../services/applicationService';
import { postingService } from '../../services/postingService';
import { parseApiError } from '../../utils/errors';

const SORTS = [{ value: 'recent', label: 'Newest first' }, { value: 'oldest', label: 'Oldest first' }, { value: 'name', label: 'Applicant name' }, { value: 'updated', label: 'Recently updated' }];
const day = (iso) => new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });

export default function ApplicantsPage() {
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get('q') || '');
  const debounced = useDebounce(search);
  const jobId = params.get('jobId') || '';
  const status = params.get('status') || '';
  const sort = params.get('sort') || 'recent';
  const page = Math.max(1, parseInt(params.get('page'), 10) || 1);
  const [postings, setPostings] = useState([]);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const setParam = useCallback((changes, keepPage = false) => {
    const next = new URLSearchParams(params);
    Object.entries(changes).forEach(([k, v]) => { if (v) next.set(k, v); else next.delete(k); });
    if (!keepPage) next.delete('page');
    setParams(next, { replace: true });
  }, [params, setParams]);

  useEffect(() => { postingService.list({ limit: 50, status: '' }).then((r) => setPostings(r.postings.filter((p) => p.postingStatus !== 'draft'))).catch(() => {}); }, []);
  useEffect(() => { if (debounced !== (params.get('q') || '')) setParam({ q: debounced }); }, [debounced]); // eslint-disable-line react-hooks/exhaustive-deps

  const qs = params.toString();
  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try { setData(await applicationService.list({ ...Object.fromEntries(new URLSearchParams(qs)), limit: 10 })); }
    catch (err) { setError(parseApiError(err).message); }
    finally { setLoading(false); }
  }, [qs]);
  useEffect(() => { load(); }, [load]);

  const filtered = !!(status || params.get('q') || jobId);

  return (
    <>
      <div className="page-head"><h1>Applicants</h1><p>Review and decide on applications to your postings.</p></div>
      <StatusTabs value={status} counts={data?.counts} onChange={(v) => setParam({ status: v })} />
      <div className="toolbar" role="search">
        <div className="field toolbar-search">
          <label htmlFor="applicant-search" className="sr-only">Search applicants</label>
          <input id="applicant-search" className="input" type="search" placeholder="Search by name, email or reference number" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="applicant-posting" className="sr-only">Filter by posting</label>
          <select id="applicant-posting" className="select" value={jobId} onChange={(e) => setParam({ jobId: e.target.value })}>
            <option value="">All postings</option>
            {postings.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="applicant-sort" className="sr-only">Sort by</label>
          <select id="applicant-sort" className="select" value={sort} onChange={(e) => setParam({ sort: e.target.value === 'recent' ? '' : e.target.value })}>
            {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </div>
      </div>

      {error && <><Alert type="error">{error}</Alert><Button variant="secondary" small onClick={load}>Try again</Button></>}
      {loading && !data ? <PageLoader /> : data && (
        <div className="card table-card" aria-busy={loading}>
          <div className="table-scroll">
            <table className="table">
              <thead><tr><th>Applicant</th><th>Contact number</th><th>Applied for</th><th>Date applied</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {data.applications.map((a) => (
                  <tr key={a.id}>
                    <td><strong>{a.applicant.name}</strong><span className="cell-sub">{a.applicant.email}</span></td>
                    <td>{a.applicant.contactNumber}</td>
                    <td>{a.job.title}<span className="cell-sub">{a.reference}</span></td>
                    <td>{day(a.appliedAt)}</td>
                    <td><ApplicationStatusBadge status={a.status} /></td>
                    <td><Link className="btn btn-secondary btn-sm" to={`/employer/applicants/${a.id}`} aria-label={`Review application of ${a.applicant.name}`}>Review</Link></td>
                  </tr>
                ))}
                {!data.applications.length && <tr><td colSpan="6" className="empty-cell">{filtered ? 'No applicants match these filters.' : 'No applications yet. They appear here as students apply to your postings.'}</td></tr>}
              </tbody>
            </table>
          </div>
          <Pagination pagination={{ ...data.pagination, page }} onPage={(n) => setParam({ page: n === 1 ? '' : String(n) }, true)} />
        </div>
      )}
    </>
  );
}

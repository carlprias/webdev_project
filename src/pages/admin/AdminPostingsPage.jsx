import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Alert from '../../components/common/Alert';
import Button from '../../components/common/Button';
import Pagination from '../../components/common/Pagination';
import PostingStatusBadge, { POSTING_STATUS_LABELS } from '../../components/common/PostingStatusBadge';
import { PageLoader } from '../../components/common/Spinner';
import PostingAdminActions from '../../components/admin/PostingAdminActions';
import useDebounce from '../../hooks/useDebounce';
import { adminService } from '../../services/adminService';
import { parseApiError } from '../../utils/errors';
import { EMPLOYMENT_LABELS, TYPE_LABELS, formatDate } from '../../utils/format';

const SORTS = [{ value: 'recent', label: 'Newest first' }, { value: 'oldest', label: 'Oldest first' }, { value: 'deadline', label: 'Deadline approaching' }, { value: 'applicants', label: 'Most applicants' }, { value: 'title', label: 'Title' }];
const DEADLINES = [{ value: '', label: 'Any deadline' }, { value: '7', label: 'Closing within 7 days' }, { value: '14', label: 'Closing within 14 days' }, { value: '30', label: 'Closing within 30 days' }];

export default function AdminPostingsPage() {
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get('q') || '');
  const [company, setCompany] = useState(params.get('company') || '');
  const dSearch = useDebounce(search); const dCompany = useDebounce(company);
  const get = (k) => params.get(k) || '';
  const page = Math.max(1, parseInt(params.get('page'), 10) || 1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const setParam = useCallback((changes, keepPage = false) => {
    const next = new URLSearchParams(params);
    Object.entries(changes).forEach(([k, v]) => { if (v) next.set(k, v); else next.delete(k); });
    if (!keepPage) next.delete('page');
    setParams(next, { replace: true });
  }, [params, setParams]);

  useEffect(() => { if (dSearch !== get('q')) setParam({ q: dSearch }); }, [dSearch]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (dCompany !== get('company')) setParam({ company: dCompany }); }, [dCompany]); // eslint-disable-line react-hooks/exhaustive-deps

  const qs = params.toString();
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setData(await adminService.listJobs({ ...Object.fromEntries(new URLSearchParams(qs)), limit: 10 })); }
    catch (err) { setError(parseApiError(err).message); }
    finally { setLoading(false); }
  }, [qs]);
  useEffect(() => { load(); }, [load]);

  const done = (message) => { setNotice(message); load(); };

  return (
    <>
      <div className="page-head"><h1>Job and internship management</h1><p>Every posting in the system, including drafts. Oversee, edit, close or remove them.</p></div>
      <Alert type="success">{notice}</Alert>

      <div className="toolbar" role="search">
        <div className="field toolbar-search">
          <label htmlFor="ap-search" className="sr-only">Search postings by title</label>
          <input id="ap-search" className="input" type="search" placeholder="Search by title" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="ap-company" className="sr-only">Filter by company</label>
          <input id="ap-company" className="input" type="search" placeholder="Company or office" value={company} onChange={(e) => setCompany(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="ap-type" className="sr-only">Filter by category</label>
          <select id="ap-type" className="select" value={get('type')} onChange={(e) => setParam({ type: e.target.value })}>
            <option value="">All categories</option><option value="job">Jobs</option><option value="internship">Internships</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="ap-status" className="sr-only">Filter by status</label>
          <select id="ap-status" className="select" value={get('status')} onChange={(e) => setParam({ status: e.target.value })}>
            <option value="">All statuses</option>
            {Object.entries(POSTING_STATUS_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="ap-deadline" className="sr-only">Monitor deadlines</label>
          <select id="ap-deadline" className="select" value={get('deadlineWithin')} onChange={(e) => setParam({ deadlineWithin: e.target.value })}>
            {DEADLINES.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="ap-sort" className="sr-only">Sort by</label>
          <select id="ap-sort" className="select" value={get('sort') || 'recent'} onChange={(e) => setParam({ sort: e.target.value === 'recent' ? '' : e.target.value })}>
            {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </div>
      </div>

      {error && <><Alert type="error">{error}</Alert><Button variant="secondary" small onClick={load}>Try again</Button></>}
      {loading && !data ? <PageLoader /> : data && (
        <div className="card table-card" aria-busy={loading}>
          <div className="table-scroll">
            <table className="table">
              <thead><tr><th>Posting</th><th>Status</th><th>Deadline</th><th>Applicants</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {data.postings.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <Link to={`/admin/postings/${p.id}`}><strong>{p.title}</strong></Link>
                      <span className="cell-sub">{p.organization.name} · {TYPE_LABELS[p.opportunityType]}{p.employmentType ? ` · ${EMPLOYMENT_LABELS[p.employmentType]}` : ''}</span>
                      {p.removalReason && <span className="cell-sub removal-note">Removed: {p.removalReason}</span>}
                    </td>
                    <td><PostingStatusBadge status={p.displayStatus} /></td>
                    <td>{p.deadline ? formatDate(p.deadline) : '—'}{p.displayStatus === 'open' && p.daysLeft !== null && p.daysLeft <= 7 && <span className="cell-sub deadline-urgent">{p.daysLeft === 0 ? 'Closes today' : `${p.daysLeft} day${p.daysLeft === 1 ? '' : 's'} left`}</span>}</td>
                    <td>{p.applicantCount > 0 ? <Link to={`/admin/applications?jobId=${p.id}`} aria-label={`View ${p.applicantCount} applications to ${p.title}`}>{p.applicantCount}</Link> : 0}{p.pendingCount > 0 && <span className="cell-sub">{p.pendingCount} pending</span>}</td>
                    <td><PostingAdminActions posting={p} onDone={done} /></td>
                  </tr>
                ))}
                {!data.postings.length && <tr><td colSpan="5" className="empty-cell">No postings match these filters.</td></tr>}
              </tbody>
            </table>
          </div>
          <Pagination pagination={{ ...data.pagination, page }} onPage={(n) => setParam({ page: n === 1 ? '' : String(n) }, true)} />
        </div>
      )}
    </>
  );
}

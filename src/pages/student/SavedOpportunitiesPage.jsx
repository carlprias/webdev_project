import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Alert from '../../components/common/Alert';
import Pagination from '../../components/common/Pagination';
import { PageLoader } from '../../components/common/Spinner';
import JobCard from '../../components/jobs/JobCard';
import { studentService } from '../../services/profileService';
import { parseApiError } from '../../utils/errors';

const FILTERS = [['all', 'All saved'], ['open', 'Still open'], ['closed', 'Closed']];

export default function SavedOpportunitiesPage() {
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setData(await studentService.listSaved({ status, page, limit: 10 })); } catch (e) { setError(parseApiError(e).message); } finally { setLoading(false); }
  }, [status, page]);
  useEffect(() => { load(); }, [load]);

  return (
    <>
      <div className="page-head"><h1>Saved opportunities</h1><p>Openings you bookmarked. Closed ones stay here so you can see what happened.</p></div>
      <div className="tabs" role="tablist" aria-label="Filter saved opportunities">
        {FILTERS.map(([v, l]) => <button key={v} type="button" role="tab" aria-selected={status === v} className={`tab${status === v ? ' active' : ''}`} onClick={() => { setStatus(v); setPage(1); }}>{l}</button>)}
      </div>
      <Alert type="error">{error}</Alert>
      {loading && !data ? <PageLoader /> : data && (
        data.jobs.length ? (
          <div aria-busy={loading}>
            <div className="card-list">{data.jobs.map((j) => <JobCard key={j.id} job={j} basePath="/student/opportunities" onSaveChange={(saved) => { if (!saved) load(); }} />)}</div>
            <Pagination pagination={data.pagination} onPage={setPage} />
          </div>
        ) : (
          <div className="empty-state">
            <h2>{status === 'all' ? 'Nothing saved yet' : 'No saved opportunities here'}</h2>
            <p className="muted">Use the Save button on any opportunity to keep it for later.</p>
            <Link className="btn btn-primary" to="/student/opportunities">Browse opportunities</Link>
          </div>
        )
      )}
    </>
  );
}

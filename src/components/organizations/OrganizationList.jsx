import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Alert from '../common/Alert';
import Avatar from '../common/Avatar';
import Pagination from '../common/Pagination';
import { PageLoader } from '../common/Spinner';
import useDebounce from '../../hooks/useDebounce';
import { organizationService } from '../../services/organizationService';
import { fileUrls } from '../../services/profileService';
import { parseApiError } from '../../utils/errors';

/** Directory of organizations. `basePath` is /organizations (public) or /student/organizations. */
export default function OrganizationList({ basePath }) {
  const [q, setQ] = useState('');
  const [hiring, setHiring] = useState(false);
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const dq = useDebounce(q);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setData(await organizationService.list({ q: dq || undefined, hasOpenings: hiring ? 'true' : undefined, page, limit: 12 })); }
    catch (e) { setError(parseApiError(e).message); } finally { setLoading(false); }
  }, [dq, hiring, page]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { setPage(1); }, [dq, hiring]);

  return (
    <>
      <div className="toolbar" role="search">
        <div className="field toolbar-search">
          <label htmlFor="org-q" className="sr-only">Search organizations</label>
          <input id="org-q" className="input" type="search" placeholder="Search organizations by name" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <label className="checkbox"><input type="checkbox" checked={hiring} onChange={(e) => setHiring(e.target.checked)} /> Only organizations with open positions</label>
      </div>
      <Alert type="error">{error}</Alert>
      {loading && !data ? <PageLoader /> : data && (data.organizations.length ? (
        <div aria-busy={loading}>
          <div className="org-grid">
            {data.organizations.map((o) => (
              <article key={o.id} className="card org-card">
                <Avatar src={o.hasLogo ? fileUrls.logo(o.id) : null} name={o.name} size={56} square />
                <h3><Link to={`${basePath}/${o.id}`}>{o.name}</Link></h3>
                {o.address && <p className="muted">{o.address}</p>}
                {o.description && <p className="job-desc">{o.description}</p>}
                <p><span className={`badge ${o.openPostings ? 'badge-posting-open' : 'badge-posting-closed'}`}>{o.openPostings} open position{o.openPostings === 1 ? '' : 's'}</span></p>
              </article>
            ))}
          </div>
          <Pagination pagination={data.pagination} onPage={setPage} />
        </div>
      ) : <div className="empty-state"><p className="muted">No organizations match your search.</p></div>)}
    </>
  );
}

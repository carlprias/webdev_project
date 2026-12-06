import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Alert from '../common/Alert';
import Avatar from '../common/Avatar';
import { PageLoader } from '../common/Spinner';
import JobCard from '../jobs/JobCard';
import { organizationService } from '../../services/organizationService';
import { fileUrls } from '../../services/profileService';
import { parseApiError } from '../../utils/errors';

export default function OrganizationDetails({ id, basePath, jobsPath }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [notFound, setNotFound] = useState(false);
  useEffect(() => {
    setData(null); setError(''); setNotFound(false);
    organizationService.get(id).then(setData).catch((e) => { const p = parseApiError(e); if (p.status === 404) setNotFound(true); else setError(p.message); });
  }, [id]);

  if (notFound) return <div className="empty-state"><h1>Organization not found</h1><p className="muted">It may no longer be active.</p><Link className="btn btn-primary" to={basePath}>All organizations</Link></div>;
  if (error) return <Alert type="error">{error}</Alert>;
  if (!data) return <PageLoader />;
  const { organization: o, openings } = data;
  return (
    <article>
      <p><Link to={basePath}>← All organizations</Link></p>
      <header className="opportunity-head card">
        <Avatar src={o.hasLogo ? fileUrls.logo(o.id) : null} name={o.name} size={72} square />
        <div>
          <h1>{o.name}</h1>
          {o.address && <p className="muted">{o.address}</p>}
          {o.contactPerson && <p className="muted">Contact person: {o.contactPerson}</p>}
        </div>
      </header>
      <section className="detail-block"><h2>About</h2><p className="pre">{o.description || 'This organization has not added a description yet.'}</p></section>
      <section className="detail-block" aria-labelledby="open-h">
        <h2 id="open-h">Open positions ({openings.length})</h2>
        {openings.length ? <div className="card-list">{openings.map((j) => <JobCard key={j.id} job={j} basePath={jobsPath} />)}</div> : <p className="muted">There are no open positions right now.</p>}
      </section>
    </article>
  );
}

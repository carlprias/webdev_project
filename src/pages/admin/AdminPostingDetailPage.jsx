import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import Alert from '../../components/common/Alert';
import PostingStatusBadge from '../../components/common/PostingStatusBadge';
import { PageLoader } from '../../components/common/Spinner';
import PostingAdminActions from '../../components/admin/PostingAdminActions';
import { adminService } from '../../services/adminService';
import { parseApiError } from '../../utils/errors';
import { ARRANGEMENT_LABELS, EMPLOYMENT_LABELS, TYPE_LABELS, formatDate } from '../../utils/format';

const Block = ({ title, text }) => (text ? <section className="detail-block"><h2>{title}</h2><p className="pre">{text}</p></section> : null);

export default function AdminPostingDetailPage() {
  const { id } = useParams();
  const location = useLocation();
  const [p, setP] = useState(null);
  const [error, setError] = useState('');
  const [notFound, setNotFound] = useState(false);
  const [notice, setNotice] = useState(location.state?.notice || '');

  const load = useCallback(() => {
    adminService.getJob(id).then((r) => setP(r.posting)).catch((e) => { const x = parseApiError(e); if (x.status === 404) setNotFound(true); else setError(x.message); });
  }, [id]);
  useEffect(() => { setP(null); setNotFound(false); load(); }, [load]);

  if (notFound) return <div className="empty-state"><h1>Posting not found</h1><Link className="btn btn-primary" to="/admin/postings">Back to postings</Link></div>;
  if (error) return <Alert type="error">{error}</Alert>;
  if (!p) return <PageLoader />;

  const facts = [
    ['Category', TYPE_LABELS[p.opportunityType]], ['Employment type', EMPLOYMENT_LABELS[p.employmentType]], ['Location', p.workLocation],
    ['Work arrangement', p.workArrangement ? ARRANGEMENT_LABELS[p.workArrangement] : null], ['Salary or allowance', p.salaryOrAllowance], ['Internship duration', p.internshipDuration],
    ['Available positions', p.availablePositions], ['Applications open', p.openingDate && formatDate(p.openingDate)], ['Deadline', p.deadline && formatDate(p.deadline)],
    ['Created', formatDate(p.createdAt.slice(0, 10))],
  ].filter(([, v]) => v !== null && v !== undefined && v !== '');

  return (
    <>
      <p><Link to="/admin/postings">← Back to postings</Link></p>
      <header className="opportunity-head card">
        <div style={{ flex: 1 }}>
          <ul className="chips"><li className="chip chip-plain">{TYPE_LABELS[p.opportunityType]}</li><li><PostingStatusBadge status={p.displayStatus} /></li></ul>
          <h1>{p.title}</h1>
          <p className="job-org">{p.organization.name} · <a href={`mailto:${p.organization.contactEmail}`}>{p.organization.contactEmail}</a></p>
          <p className="muted">{p.applicantCount} applicant{p.applicantCount === 1 ? '' : 's'}{p.pendingCount ? ` (${p.pendingCount} pending)` : ''} · <Link to={`/admin/applications?jobId=${p.id}`}>View applications</Link></p>
        </div>
      </header>
      <Alert type="success">{notice}</Alert>
      {p.removal && <Alert type="error">Removed on {formatDate(p.removal.removedAt.slice(0, 10))}{p.removal.removedBy ? ` by ${p.removal.removedBy}` : ''}. Reason: {p.removal.reason}</Alert>}

      <section className="card section-card" aria-labelledby="manage-h">
        <h2 id="manage-h">Manage this posting</h2>
        <PostingAdminActions posting={p} compact onDone={(m) => { setNotice(m); load(); }} />
      </section>

      <div className="opportunity-layout">
        <div className="opportunity-main">
          <Block title="Description" text={p.description} />
          <Block title="Responsibilities" text={p.responsibilities} />
          <Block title="Qualifications" text={p.qualifications} />
          <Block title="Educational requirements" text={p.educationalRequirements} />
          {p.requiredSkills.length > 0 && <section className="detail-block"><h2>Required skills</h2><ul className="chips chips-skills">{p.requiredSkills.map((s) => <li className="chip chip-skill" key={s}>{s}</li>)}</ul></section>}
          {p.requiredDocuments.length > 0 && <section className="detail-block"><h2>Required documents</h2><ul className="plain-list">{p.requiredDocuments.map((d) => <li key={d}>{d}</li>)}</ul></section>}
        </div>
        <aside className="opportunity-side"><div className="card"><h2>At a glance</h2><dl className="facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></div></aside>
      </div>
    </>
  );
}

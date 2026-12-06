import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Alert from '../../components/common/Alert';
import Button from '../../components/common/Button';
import { PageLoader } from '../../components/common/Spinner';
import StatCard from '../../components/dashboard/StatCard';
import { BarList, PeriodSelect, StatusBars, TrendChart, hoursText } from '../../components/charts/Charts';
import { analyticsService } from '../../services/analyticsService';
import { parseApiError } from '../../utils/errors';

export default function EmployerAnalyticsPage() {
  const [days, setDays] = useState(30);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    setError('');
    analyticsService.employer(days).then((d) => { if (active) setData(d); }).catch((e) => { if (active) setError(parseApiError(e).message); });
    return () => { active = false; };
  }, [days]);

  const exportCsv = async () => {
    setExporting(true); setError(''); setNotice('');
    try { const name = await analyticsService.exportApplicants({}); setNotice(`Downloaded ${name}.`); } catch (e) { setError(parseApiError(e).message); } finally { setExporting(false); }
  };

  if (!data && !error) return <PageLoader />;
  const t = data?.totals;
  return (
    <>
      <div className="page-head page-head-row">
        <div><h1>Analytics</h1><p>How your postings are performing. Only your own postings are counted.</p></div>
        <div className="toolbar" style={{ margin: 0 }}>
          <PeriodSelect value={days} onChange={setDays} />
          <Button variant="secondary" loading={exporting} onClick={exportCsv}>Export applicants (CSV)</Button>
        </div>
      </div>
      <Alert type="error">{error}</Alert>
      <Alert type="success">{notice}</Alert>
      {data && (
        <>
          <section aria-label="Summary" className="stat-grid">
            <StatCard label="Applications received" value={t.total} tone="brand" />
            <StatCard label="Shortlist rate" value={`${t.shortlistRate}%`} tone="shortlisted" />
            <StatCard label="Acceptance rate" value={`${t.acceptanceRate}%`} tone="accepted" />
            <StatCard label="Awaiting a decision" value={t.pending} tone="pending" to="/employer/applicants?status=pending" />
            <StatCard label="Average time to first decision" value={hoursText(data.averageDecisionHours)} />
          </section>

          <div className="dash-columns">
            <section className="card" aria-labelledby="trend-h">
              <h2 id="trend-h">Applications per day</h2>
              <TrendChart data={data.applicationsPerDay} label="Applications per day" />
            </section>
            <section className="card" aria-labelledby="funnel-h">
              <h2 id="funnel-h">Application outcomes</h2>
              <StatusBars counts={t} />
            </section>
          </div>

          <section className="dash-section" aria-labelledby="perf-h">
            <div className="dash-section-head"><h2 id="perf-h">Posting performance</h2><p className="muted">All time, published postings.</p></div>
            <div className="card table-card"><div className="table-scroll"><table className="table">
              <thead><tr><th>Posting</th><th>Status</th><th>Applicants</th><th>Pending</th><th>Shortlisted</th><th>Accepted</th><th>Rejected</th><th>Saved by</th></tr></thead>
              <tbody>
                {data.postings.map((p) => (
                  <tr key={p.id}>
                    <td><Link to={`/employer/applicants?jobId=${p.id}`}><strong>{p.title}</strong></Link></td>
                    <td><span className={`badge badge-posting-${p.status}`}>{p.status[0].toUpperCase() + p.status.slice(1)}</span></td>
                    <td>{p.applicants}</td><td>{p.pending}</td><td>{p.shortlisted}</td><td>{p.accepted}</td><td>{p.rejected}</td><td>{p.saves}</td>
                  </tr>))}
                {!data.postings.length && <tr><td colSpan="8" className="empty-cell">Publish a posting to see how it performs.</td></tr>}
              </tbody>
            </table></div></div>
          </section>

          <section className="card" aria-labelledby="skills-h">
            <h2 id="skills-h">Most common applicant skills</h2>
            <p className="muted">Counts only. No applicant is identified here.</p>
            <BarList label="Applicant skills" items={data.topApplicantSkills.map((s) => ({ label: s.skill, value: s.applicants }))} empty="Skills appear once students with skills on their profile apply." />
          </section>
        </>
      )}
    </>
  );
}

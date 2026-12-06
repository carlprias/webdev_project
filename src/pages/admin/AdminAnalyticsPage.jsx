import { useEffect, useState } from 'react';
import Alert from '../../components/common/Alert';
import Button from '../../components/common/Button';
import { PageLoader } from '../../components/common/Spinner';
import StatCard from '../../components/dashboard/StatCard';
import { BarList, PeriodSelect, StatusBars, TrendChart, hoursText } from '../../components/charts/Charts';
import { analyticsService } from '../../services/analyticsService';
import { parseApiError } from '../../utils/errors';
import { EMPLOYMENT_LABELS } from '../../utils/format';

const REPORTS = [['users', 'Users'], ['postings', 'Postings'], ['applications', 'Applications'], ['activity', 'Activity log']];

export default function AdminAnalyticsPage() {
  const [days, setDays] = useState(30);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [busy, setBusy] = useState('');

  useEffect(() => {
    let active = true;
    setError('');
    analyticsService.admin(days).then((d) => { if (active) setData(d); }).catch((e) => { if (active) setError(parseApiError(e).message); });
    return () => { active = false; };
  }, [days]);

  const download = async (type) => {
    if (from && to && from > to) { setError('The "from" date must not be after the "to" date.'); return; }
    setBusy(type); setError(''); setNotice('');
    try { const name = await analyticsService.exportReport(type, { from: from || undefined, to: to || undefined }); setNotice(`Downloaded ${name}.`); }
    catch (e) { setError(parseApiError(e).message); } finally { setBusy(''); }
  };

  if (!data && !error) return <PageLoader />;
  const t = data?.totals;
  return (
    <>
      <div className="page-head page-head-row">
        <div><h1>Analytics and reports</h1><p>Trends across the whole portal, and CSV exports for record keeping.</p></div>
        <PeriodSelect value={days} onChange={setDays} />
      </div>
      <Alert type="error">{error}</Alert>
      <Alert type="success">{notice}</Alert>
      {data && (
        <>
          <section aria-label="Summary" className="stat-grid">
            <StatCard label="New users" value={t.newUsers} tone="brand" />
            <StatCard label="New applications" value={t.newApplications} tone="brand" />
            <StatCard label="New postings" value={t.newPostings} tone="brand" />
            <StatCard label="Acceptance rate" value={`${t.acceptanceRate}%`} tone="accepted" />
            <StatCard label="Average time to first decision" value={hoursText(data.averageDecisionHours)} />
          </section>

          <div className="dash-columns">
            <section className="card" aria-labelledby="a-h"><h2 id="a-h">Applications per day</h2><TrendChart data={data.applicationsPerDay} label="Applications per day" /></section>
            <section className="card" aria-labelledby="o-h"><h2 id="o-h">Application outcomes</h2><StatusBars counts={t.applications} /></section>
          </div>
          <div className="dash-columns">
            <section className="card" aria-labelledby="u-h"><h2 id="u-h">New users per day</h2><TrendChart data={data.newUsersPerDay} label="New users per day" color="var(--success)" /></section>
            <section className="card" aria-labelledby="p-h"><h2 id="p-h">New postings per day</h2><TrendChart data={data.postingsPerDay} label="New postings per day" color="var(--pending)" /></section>
          </div>

          <div className="dash-columns">
            <section className="card" aria-labelledby="mix-h">
              <h2 id="mix-h">Postings in this period</h2>
              <BarList label="Postings by category" items={[{ label: 'Internships', value: data.postingsByCategory.internship }, { label: 'Jobs', value: data.postingsByCategory.job }]} />
              <h3 style={{ marginTop: 16 }}>By employment type</h3>
              <BarList label="Postings by employment type" items={Object.entries(data.postingsByEmploymentType).map(([k, v]) => ({ label: EMPLOYMENT_LABELS[k] || k, value: v }))} empty="No postings in this period." />
            </section>
            <section className="card" aria-labelledby="emp-h">
              <h2 id="emp-h">Most active employers</h2>
              <BarList label="Employers by applicants" items={data.topEmployers.map((e) => ({ label: e.name, value: e.applicants, hint: `· ${e.responseRate}% reviewed` }))} empty="No applications in this period." />
            </section>
          </div>

          <div className="dash-columns">
            <section className="card" aria-labelledby="d-h"><h2 id="d-h">Skills employers ask for</h2><p className="muted">Across currently open postings.</p><BarList label="Skills in demand" items={data.skillsInDemand.map((s) => ({ label: s.skill, value: s.postings }))} /></section>
            <section className="card" aria-labelledby="s-h"><h2 id="s-h">Skills students have</h2><p className="muted">Across active student profiles.</p><BarList label="Student skills" items={data.studentSkills.map((s) => ({ label: s.skill, value: s.students }))} /></section>
          </div>

          <section className="card stack" aria-labelledby="rep-h" style={{ marginTop: 24 }}>
            <h2 id="rep-h">Download reports (CSV)</h2>
            <p className="muted">Optionally limit a report to a date range (by joined, created or applied date). Downloads are recorded in the activity log.</p>
            <div className="toolbar" style={{ margin: 0 }}>
              <div className="field"><label htmlFor="rep-from">From</label><input id="rep-from" className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
              <div className="field"><label htmlFor="rep-to">To</label><input id="rep-to" className="input" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></div>
            </div>
            <div className="hero-actions" style={{ margin: 0 }}>
              {REPORTS.map(([k, l]) => <Button key={k} variant="secondary" loading={busy === k} disabled={!!busy && busy !== k} onClick={() => download(k)}>{l}</Button>)}
            </div>
          </section>
        </>
      )}
    </>
  );
}

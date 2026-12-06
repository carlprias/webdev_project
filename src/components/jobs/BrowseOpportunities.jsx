import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Alert from '../common/Alert';
import Button from '../common/Button';
import Pagination from '../common/Pagination';
import { PageLoader } from '../common/Spinner';
import JobCard from './JobCard';
import useSlashFocus from '../../hooks/useSlashFocus';
import { jobService } from '../../services/jobService';
import { parseApiError } from '../../utils/errors';
import { ARRANGEMENT_LABELS, EMPLOYMENT_LABELS } from '../../utils/format';

const FORM_ID = 'opportunity-search';
const CATEGORY_TABS = [{ value: '', label: 'All opportunities' }, { value: 'internship', label: 'Internships' }, { value: 'job', label: 'Jobs' }];
const SORTS = [
  { value: 'recent', label: 'Most recent' },
  { value: 'oldest', label: 'Oldest' },
  { value: 'deadline', label: 'Deadline approaching' },
  { value: 'alphabetical', label: 'Alphabetical' },
];
const POSTED = [{ value: '', label: 'Any time' }, { value: '1', label: 'Past 24 hours' }, { value: '7', label: 'Past week' }, { value: '30', label: 'Past month' }];
const DEADLINE = [{ value: '', label: 'Any deadline' }, { value: '3', label: 'Within 3 days' }, { value: '7', label: 'Within a week' }, { value: '14', label: 'Within 2 weeks' }, { value: '30', label: 'Within a month' }];
const STATUS = [{ value: 'open', label: 'Open for applications' }, { value: 'closed', label: 'Closed or expired' }, { value: 'all', label: 'All postings' }];

const FILTER_KEYS = ['q', 'location', 'type', 'employmentType', 'arrangement', 'postedWithin', 'deadlineWithin', 'status', 'skills', 'company', 'sort'];

/** Search and filter UI shared by the public page and the student area. State lives in the URL so results can be shared and the back button works. */
export default function BrowseOpportunities({ basePath }) {
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [formKey, setFormKey] = useState(0);
  const searchRef = useRef(null);
  useSlashFocus(searchRef);

  const get = (k, fallback = '') => params.get(k) || fallback;
  const list = (k) => (params.get(k) ? params.get(k).split(',') : []);
  const page = Math.max(1, parseInt(params.get('page'), 10) || 1);

  const setFilters = useCallback((changes, { keepPage = false } = {}) => {
    const next = new URLSearchParams(params);
    Object.entries(changes).forEach(([k, v]) => {
      const empty = v === '' || v === null || v === undefined || (Array.isArray(v) && !v.length);
      if (empty) next.delete(k); else next.set(k, Array.isArray(v) ? v.join(',') : v);
    });
    if (!keepPage) next.delete('page');
    setParams(next, { replace: true });
  }, [params, setParams]);

  const queryString = params.toString();
  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const p = Object.fromEntries(new URLSearchParams(queryString));
      setData(await jobService.list({ ...p, limit: 10 }));
    } catch (err) {
      setError(parseApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [queryString]);

  useEffect(() => { load(); }, [load]);

  const submitSearch = (e) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setFilters({ q: String(f.get('q') || '').trim(), location: String(f.get('location') || '').trim(), skills: String(f.get('skills') || '').trim(), company: String(f.get('company') || '').trim() });
  };

  const toggle = (key, value) => {
    const cur = list(key);
    setFilters({ [key]: cur.includes(value) ? cur.filter((v) => v !== value) : [...cur, value] });
  };

  const clearAll = () => { setParams(new URLSearchParams(), { replace: true }); setFormKey((k) => k + 1); };
  const hasFilters = FILTER_KEYS.some((k) => k !== 'sort' && params.get(k) && !(k === 'status' && params.get(k) === 'open'));

  // Applied filters as removable chips. The category tabs already show the type, so it is not repeated here.
  const chips = [];
  if (get('q')) chips.push({ key: 'q', label: `\u201c${get('q')}\u201d`, text: true });
  if (get('location')) chips.push({ key: 'location', label: `In ${get('location')}`, text: true });
  list('employmentType').forEach((v) => chips.push({ key: 'employmentType', value: v, label: EMPLOYMENT_LABELS[v] || v }));
  list('arrangement').forEach((v) => chips.push({ key: 'arrangement', value: v, label: ARRANGEMENT_LABELS[v] || v }));
  if (get('postedWithin')) chips.push({ key: 'postedWithin', label: POSTED.find((o) => o.value === get('postedWithin'))?.label || get('postedWithin') });
  if (get('deadlineWithin')) chips.push({ key: 'deadlineWithin', label: DEADLINE.find((o) => o.value === get('deadlineWithin'))?.label || get('deadlineWithin') });
  if (get('status') && get('status') !== 'open') chips.push({ key: 'status', label: STATUS.find((o) => o.value === get('status'))?.label || get('status') });
  if (get('skills')) chips.push({ key: 'skills', label: `Skills: ${get('skills')}`, text: true });
  if (get('company')) chips.push({ key: 'company', label: `Company: ${get('company')}`, text: true });
  const removeChip = (c) => {
    if (c.value) setFilters({ [c.key]: list(c.key).filter((v) => v !== c.value) });
    else setFilters({ [c.key]: '' });
    if (c.text) setFormKey((k) => k + 1);
  };

  return (
    <div className="browse">
      <form id={FORM_ID} key={formKey} className="search-bar" role="search" onSubmit={submitSearch}>
        <div className="field">
          <label htmlFor="s-q" className="sr-only">Keywords</label>
          <input id="s-q" name="q" ref={searchRef} className="input" type="search" placeholder="Job title, company, skill or keyword" defaultValue={get('q')} />
          <kbd className="kbd-hint" aria-hidden="true">/</kbd>
        </div>
        <div className="field">
          <label htmlFor="s-loc" className="sr-only">Location</label>
          <input id="s-loc" name="location" className="input" type="search" placeholder="Location" defaultValue={get('location')} />
        </div>
        <Button type="submit">Search</Button>
      </form>

      <div className="category-tabs" role="group" aria-label="Category">
        {CATEGORY_TABS.map((t) => (
          <button key={t.value} type="button" className={`tab${get('type') === t.value ? ' active' : ''}`} aria-pressed={get('type') === t.value} onClick={() => setFilters({ type: t.value })}>{t.label}</button>
        ))}
      </div>

      {chips.length > 0 && (
        <ul className="filter-chips" aria-label="Applied filters">
          {chips.map((c) => (
            <li key={`${c.key}-${c.value || ''}`} className="chip">
              {c.label}
              <button type="button" aria-label={`Remove filter: ${c.label}`} onClick={() => removeChip(c)}>&times;</button>
            </li>
          ))}
        </ul>
      )}

      <div className="browse-layout">
        <aside className={`filters${showFilters ? ' open' : ''}`} aria-label="Filters">
          <div className="filters-head">
            <h2>Filters</h2>
            {hasFilters && <Button variant="ghost" small onClick={clearAll}>Clear all</Button>}
          </div>

          <fieldset className="filter-group">
            <legend>Employment type</legend>
            {Object.entries(EMPLOYMENT_LABELS).map(([v, l]) => (
              <label className="checkbox" key={v}><input type="checkbox" checked={list('employmentType').includes(v)} onChange={() => toggle('employmentType', v)} /> {l}</label>
            ))}
          </fieldset>
          <fieldset className="filter-group">
            <legend>Work arrangement</legend>
            {Object.entries(ARRANGEMENT_LABELS).map(([v, l]) => (
              <label className="checkbox" key={v}><input type="checkbox" checked={list('arrangement').includes(v)} onChange={() => toggle('arrangement', v)} /> {l}</label>
            ))}
          </fieldset>

          <div className="field">
            <label htmlFor="f-posted">Date posted</label>
            <select id="f-posted" className="select" value={get('postedWithin')} onChange={(e) => setFilters({ postedWithin: e.target.value })}>
              {POSTED.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="f-deadline">Application deadline</label>
            <select id="f-deadline" className="select" value={get('deadlineWithin')} onChange={(e) => setFilters({ deadlineWithin: e.target.value })}>
              {DEADLINE.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="f-status">Posting status</label>
            <select id="f-status" className="select" value={get('status', 'open')} onChange={(e) => setFilters({ status: e.target.value === 'open' ? '' : e.target.value })}>
              {STATUS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="f-skills">Skills</label>
            <input id="f-skills" name="skills" form={FORM_ID} className="input" placeholder="e.g. SQL, React" defaultValue={get('skills')} key={`sk${formKey}`} />
          </div>
          <div className="field">
            <label htmlFor="f-company">Company or office</label>
            <input id="f-company" name="company" form={FORM_ID} className="input" defaultValue={get('company')} key={`co${formKey}`} />
          </div>
          <Button type="submit" form={FORM_ID} variant="secondary" block small>Apply text filters</Button>
        </aside>

        <section className="results" aria-labelledby="results-heading" aria-busy={loading}>
          <div className="results-head">
            <h2 id="results-heading" aria-live="polite">{data ? `${data.pagination.total} ${data.pagination.total === 1 ? 'opportunity' : 'opportunities'}` : 'Opportunities'}</h2>
            <div className="results-tools">
              <Button variant="secondary" small className="filter-toggle" aria-expanded={showFilters} onClick={() => setShowFilters((s) => !s)}>{showFilters ? 'Hide filters' : 'Show filters'}</Button>
              <div className="field sort-field">
                <label htmlFor="sort" className="sr-only">Sort by</label>
                <select id="sort" className="select" value={get('sort', 'recent')} onChange={(e) => setFilters({ sort: e.target.value === 'recent' ? '' : e.target.value })}>
                  {SORTS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </div>
            </div>
          </div>

          {error && (
            <>
              <Alert type="error">{error}</Alert>
              <Button variant="secondary" small onClick={load}>Try again</Button>
            </>
          )}
          {loading && !data && <PageLoader />}
          {data && (
            <div className={loading ? 'results-list is-loading' : 'results-list'}>
              {data.jobs.map((job) => <JobCard key={job.id} job={job} basePath={basePath} />)}
              {!data.jobs.length && (
                <div className="empty-state">
                  <h3>No opportunities match your search</h3>
                  <p className="muted">Try different keywords, or remove some filters.</p>
                  {hasFilters && <Button variant="secondary" onClick={clearAll}>Clear all filters</Button>}
                </div>
              )}
              {data.jobs.length > 0 && <Pagination pagination={{ ...data.pagination, page }} onPage={(p) => setFilters({ page: p === 1 ? '' : String(p) }, { keepPage: true })} />}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

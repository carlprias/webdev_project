import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import Alert from '../../components/common/Alert';
import Button from '../../components/common/Button';
import ConfirmDialog from '../../components/common/ConfirmDialog';
import Modal from '../../components/common/Modal';
import Pagination from '../../components/common/Pagination';
import { PageLoader } from '../../components/common/Spinner';
import TextField from '../../components/forms/TextField';
import useDebounce from '../../hooks/useDebounce';
import { postingService } from '../../services/postingService';
import { parseApiError } from '../../utils/errors';
import { EMPLOYMENT_LABELS, TYPE_LABELS, formatDate } from '../../utils/format';
import { localToday } from '../../utils/validation';

const STATUS_LABELS = { draft: 'Draft', scheduled: 'Scheduled', open: 'Open', closed: 'Closed', removed: 'Removed' };
const STATUS_FILTERS = [{ value: '', label: 'All statuses' }, ...Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label }))];
const addDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export default function ManagePostingsPage() {
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get('search') || '');
  const debounced = useDebounce(search);
  const status = params.get('status') || '';
  const type = params.get('type') || '';
  const page = Math.max(1, parseInt(params.get('page'), 10) || 1);

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(location.state?.notice || '');
  const [dialog, setDialog] = useState(null); // { kind, posting }
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState('');
  const [newDeadline, setNewDeadline] = useState(addDays(14));

  const setParam = useCallback((changes, keepPage = false) => {
    const next = new URLSearchParams(params);
    Object.entries(changes).forEach(([k, v]) => { if (v) next.set(k, v); else next.delete(k); });
    if (!keepPage) next.delete('page');
    setParams(next, { replace: true });
  }, [params, setParams]);

  useEffect(() => { if (debounced !== (params.get('search') || '')) setParam({ search: debounced }); }, [debounced]); // eslint-disable-line react-hooks/exhaustive-deps

  const qs = params.toString();
  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const p = Object.fromEntries(new URLSearchParams(qs));
      setData(await postingService.list({ ...p, limit: 10 }));
    } catch (err) {
      setError(parseApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [qs]);
  useEffect(() => { load(); }, [load]);

  const close = () => { setDialog(null); setDialogError(''); setBusy(false); };

  const act = async (fn, okText) => {
    setBusy(true);
    setDialogError('');
    try {
      await fn();
      setNotice(okText);
      close();
      load();
    } catch (err) {
      const parsed = parseApiError(err);
      setDialogError(parsed.fieldErrors.deadline || parsed.message);
      setBusy(false);
    }
  };

  const reopen = (p) => {
    const expired = p.deadline && p.deadline < localToday();
    if (expired) { setNewDeadline(addDays(14)); setDialog({ kind: 'reopen-date', posting: p }); } else setDialog({ kind: 'reopen', posting: p });
  };

  return (
    <>
      <div className="page-head page-head-row">
        <div><h1>Manage postings</h1><p>Create, publish, close and review your job and internship openings.</p></div>
        <Link className="btn btn-primary" to="/employer/postings/new">Create posting</Link>
      </div>
      <Alert type="success">{notice}</Alert>

      <div className="toolbar" role="search">
        <div className="field toolbar-search">
          <label htmlFor="posting-search" className="sr-only">Search postings</label>
          <input id="posting-search" className="input" type="search" placeholder="Search by title" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="posting-status" className="sr-only">Filter by status</label>
          <select id="posting-status" className="select" value={status} onChange={(e) => setParam({ status: e.target.value })}>
            {STATUS_FILTERS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="posting-type" className="sr-only">Filter by category</label>
          <select id="posting-type" className="select" value={type} onChange={(e) => setParam({ type: e.target.value })}>
            <option value="">All categories</option>
            <option value="job">Jobs</option>
            <option value="internship">Internships</option>
          </select>
        </div>
      </div>

      <Alert type="error">{error}</Alert>
      {loading && !data ? <PageLoader /> : (
        <div className="card table-card" aria-busy={loading}>
          <div className="table-scroll">
            <table className="table">
              <thead><tr><th>Posting</th><th>Status</th><th>Deadline</th><th>Applicants</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {data?.postings.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <strong>{p.title}</strong>
                      <span className="cell-sub">{TYPE_LABELS[p.opportunityType]}{p.employmentType ? ` · ${EMPLOYMENT_LABELS[p.employmentType]}` : ''}</span>
                      {p.displayStatus === 'removed' && <span className="cell-sub removal-note">Removed by an administrator{p.removalReason ? `: ${p.removalReason}` : ''}</span>}
                    </td>
                    <td><span className={`badge badge-posting-${p.displayStatus}`}>{STATUS_LABELS[p.displayStatus]}</span></td>
                    <td>{p.deadline ? formatDate(p.deadline) : '—'}</td>
                    <td>{p.applicantCount > 0 ? <Link to={`/employer/applicants?jobId=${p.id}`} aria-label={`View ${p.applicantCount} applicants of ${p.title}`}>{p.applicantCount}</Link> : 0}{p.pendingCount > 0 && <span className="cell-sub">{p.pendingCount} pending</span>}</td>
                    <td>
                      {p.displayStatus === 'removed' ? <span className="muted">No actions available</span> : <div className="row-actions">
                        <Link className="btn btn-secondary btn-sm" to={`/employer/postings/${p.id}/edit`} aria-label={`Edit ${p.title}`}>Edit</Link>
                        {p.postingStatus === 'draft' && <Button small onClick={() => setDialog({ kind: 'publish', posting: p })} aria-label={`Publish ${p.title}`}>Publish</Button>}
                        {p.postingStatus === 'open' && <Button variant="secondary" small onClick={() => setDialog({ kind: 'close', posting: p })} aria-label={`Close ${p.title}`}>Close</Button>}
                        {p.postingStatus === 'closed' && <Button small onClick={() => reopen(p)} aria-label={`Reopen ${p.title}`}>Reopen</Button>}
                        {p.postingStatus !== 'draft' && p.displayStatus !== 'scheduled' && <Link className="btn btn-ghost btn-sm" to={`/opportunities/${p.id}`} aria-label={`View ${p.title} as students see it`}>View</Link>}
                        {p.applicantCount === 0 && <Button variant="ghost" small className="btn-danger-text" onClick={() => setDialog({ kind: 'delete', posting: p })} aria-label={`Delete ${p.title}`}>Delete</Button>}
                      </div>}
                    </td>
                  </tr>
                ))}
                {data && !data.postings.length && (
                  <tr><td colSpan="5" className="empty-cell">{status || type || search ? 'No postings match these filters.' : <>You have no postings yet. <Link to="/employer/postings/new">Create your first posting</Link>.</>}</td></tr>
                )}
              </tbody>
            </table>
          </div>
          <Pagination pagination={data?.pagination} onPage={(n) => setParam({ page: n === 1 ? '' : String(n) }, true)} />
        </div>
      )}

      {dialog?.kind === 'publish' && (
        <ConfirmDialog title="Publish posting" confirmLabel="Publish" busy={busy} onCancel={close} onConfirm={() => act(() => postingService.setStatus(dialog.posting.id, 'open'), 'Posting published.')}>
          <p>Publish <strong>{dialog.posting.title}</strong>? Students will be able to find it and apply.</p>
          {dialogError && <Alert type="error">{dialogError} <Link to={`/employer/postings/${dialog.posting.id}/edit`}>Edit the posting</Link></Alert>}
        </ConfirmDialog>
      )}
      {dialog?.kind === 'close' && (
        <ConfirmDialog title="Close posting" confirmLabel="Close posting" busy={busy} onCancel={close} onConfirm={() => act(() => postingService.setStatus(dialog.posting.id, 'closed'), 'Posting closed.')}>
          <p>Close <strong>{dialog.posting.title}</strong>? Students will no longer be able to apply. Existing applications are kept and you can reopen it later.</p>
          {dialogError && <Alert type="error">{dialogError}</Alert>}
        </ConfirmDialog>
      )}
      {dialog?.kind === 'reopen' && (
        <ConfirmDialog title="Reopen posting" confirmLabel="Reopen" busy={busy} onCancel={close} onConfirm={() => act(() => postingService.setStatus(dialog.posting.id, 'open'), 'Posting reopened.')}>
          <p>Reopen <strong>{dialog.posting.title}</strong> for applications until {formatDate(dialog.posting.deadline)}?</p>
          {dialogError && <Alert type="error">{dialogError}</Alert>}
        </ConfirmDialog>
      )}
      {dialog?.kind === 'reopen-date' && (
        <Modal title="Reopen posting" onClose={close}>
          <div className="stack">
            <p><strong>{dialog.posting.title}</strong> passed its deadline on {formatDate(dialog.posting.deadline)}. Choose a new deadline to reopen it.</p>
            <TextField label="New application deadline" type="date" min={localToday()} value={newDeadline} onChange={(e) => setNewDeadline(e.target.value)} />
            {dialogError && <Alert type="error">{dialogError}</Alert>}
            <div className="dialog-actions">
              <Button variant="secondary" onClick={close} disabled={busy}>Cancel</Button>
              <Button loading={busy} disabled={!newDeadline} onClick={() => act(() => postingService.setStatus(dialog.posting.id, 'open', newDeadline), 'Posting reopened with the new deadline.')}>Reopen</Button>
            </div>
          </div>
        </Modal>
      )}
      {dialog?.kind === 'delete' && (
        <ConfirmDialog title="Delete posting" confirmLabel="Delete" danger busy={busy} onCancel={close} onConfirm={() => act(() => postingService.remove(dialog.posting.id), 'Posting deleted.')}>
          <p>Permanently delete <strong>{dialog.posting.title}</strong>? This cannot be undone.</p>
          {dialogError && <Alert type="error">{dialogError}</Alert>}
        </ConfirmDialog>
      )}
    </>
  );
}

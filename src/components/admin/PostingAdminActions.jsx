import { useState } from 'react';
import { Link } from 'react-router-dom';
import Alert from '../common/Alert';
import Button from '../common/Button';
import ConfirmDialog from '../common/ConfirmDialog';
import Modal from '../common/Modal';
import TextAreaField from '../forms/TextAreaField';
import TextField from '../forms/TextField';
import { adminService } from '../../services/adminService';
import { postingService } from '../../services/postingService';
import { parseApiError } from '../../utils/errors';
import { formatDate } from '../../utils/format';
import { localToday } from '../../utils/validation';

const addDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/**
 * Edit / close / reopen / remove / restore / permanently delete one posting.
 * Used on both the postings list and the posting detail page.
 */
export default function PostingAdminActions({ posting, onDone, compact = false }) {
  const [dialog, setDialog] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reason, setReason] = useState('');
  const [deadline, setDeadline] = useState(addDays(14));
  const close = () => { setDialog(null); setError(''); setReason(''); setBusy(false); };

  const act = async (fn, message) => {
    setBusy(true);
    setError('');
    try { await fn(); close(); onDone(message); }
    catch (err) { const p = parseApiError(err); setError(p.fieldErrors.reason || p.fieldErrors.deadline || p.message); setBusy(false); }
  };

  const s = posting.displayStatus;
  const removed = s === 'removed';
  const name = posting.title;
  const expired = posting.deadline && posting.deadline < localToday();

  return (
    <>
      <div className="row-actions">
        {!compact && <Link className="btn btn-ghost btn-sm" to={`/admin/postings/${posting.id}`}>View</Link>}
        <Link className="btn btn-secondary btn-sm" to={`/admin/postings/${posting.id}/edit`} aria-label={`Edit ${name}`}>Edit</Link>
        {!removed && posting.postingStatus === 'open' && <Button variant="secondary" small onClick={() => setDialog('close')} aria-label={`Close ${name}`}>Close</Button>}
        {!removed && posting.postingStatus === 'closed' && <Button variant="secondary" small onClick={() => setDialog(expired ? 'reopen-date' : 'reopen')} aria-label={`Reopen ${name}`}>Reopen</Button>}
        {!removed && <Button variant="ghost" small className="btn-danger-text" onClick={() => setDialog('remove')} aria-label={`Remove ${name}`}>Remove</Button>}
        {removed && <Button small onClick={() => setDialog('restore')} aria-label={`Restore ${name}`}>Restore</Button>}
        <Button variant="ghost" small className="btn-danger-text" onClick={() => setDialog('delete')} aria-label={`Delete permanently ${name}`}>Delete permanently</Button>
      </div>

      {dialog === 'close' && (
        <ConfirmDialog title="Close posting" confirmLabel="Close posting" busy={busy} onCancel={close} onConfirm={() => act(() => postingService.setStatus(posting.id, 'closed'), 'Posting closed.')}>
          <p>Close <strong>{name}</strong>? Students can no longer apply. Applications are kept.</p>
          {error && <Alert type="error">{error}</Alert>}
        </ConfirmDialog>
      )}
      {dialog === 'reopen' && (
        <ConfirmDialog title="Reopen posting" confirmLabel="Reopen" busy={busy} onCancel={close} onConfirm={() => act(() => postingService.setStatus(posting.id, 'open'), 'Posting reopened.')}>
          <p>Reopen <strong>{name}</strong> until {formatDate(posting.deadline)}?</p>
          {error && <Alert type="error">{error}</Alert>}
        </ConfirmDialog>
      )}
      {dialog === 'reopen-date' && (
        <Modal title="Reopen posting" onClose={close}>
          <div className="stack">
            <p><strong>{name}</strong> passed its deadline on {formatDate(posting.deadline)}. Choose a new deadline.</p>
            <TextField label="New application deadline" type="date" min={localToday()} value={deadline} onChange={(e) => setDeadline(e.target.value)} />
            {error && <Alert type="error">{error}</Alert>}
            <div className="dialog-actions">
              <Button variant="secondary" onClick={close} disabled={busy}>Cancel</Button>
              <Button loading={busy} disabled={!deadline} onClick={() => act(() => postingService.setStatus(posting.id, 'open', deadline), 'Posting reopened with the new deadline.')}>Reopen</Button>
            </div>
          </div>
        </Modal>
      )}
      {dialog === 'remove' && (
        <Modal title="Remove posting" onClose={close}>
          <div className="stack">
            <p>Remove <strong>{name}</strong>? It disappears from students and the employer can no longer change it. Applications already received are kept, and you can restore the posting later.</p>
            <TextAreaField label="Reason (shown to the employer)" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} hint={`${reason.trim().length}/500 characters, at least 5`} />
            {error && <Alert type="error">{error}</Alert>}
            <div className="dialog-actions">
              <Button variant="secondary" onClick={close} disabled={busy}>Cancel</Button>
              <Button className="btn-danger" loading={busy} disabled={reason.trim().length < 5 || reason.length > 500} onClick={() => act(() => adminService.removeJob(posting.id, reason), 'Posting removed. The employer was told why.')}>Remove posting</Button>
            </div>
          </div>
        </Modal>
      )}
      {dialog === 'restore' && (
        <ConfirmDialog title="Restore posting" confirmLabel="Restore" busy={busy} onCancel={close} onConfirm={() => act(() => adminService.restoreJob(posting.id), 'Posting restored. It stays closed until it is reopened.')}>
          <p>Restore <strong>{name}</strong>? It becomes visible again but stays closed until it is reopened.</p>
          {error && <Alert type="error">{error}</Alert>}
        </ConfirmDialog>
      )}
      {dialog === 'delete' && (
        <ConfirmDialog title="Delete posting permanently?" confirmLabel="Delete permanently" danger busy={busy} onCancel={close} onConfirm={() => act(() => adminService.deleteJob(posting.id), 'Posting permanently deleted.')}>
          <p>Delete <strong>{name}</strong> permanently? Its applications, submitted documents, and saved opportunities will also be deleted. This cannot be undone.</p>
          {error && <Alert type="error">{error}</Alert>}
        </ConfirmDialog>
      )}
    </>
  );
}

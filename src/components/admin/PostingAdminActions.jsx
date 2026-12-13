import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Alert from '../common/Alert';
import Button from '../common/Button';
import ConfirmDialog from '../common/ConfirmDialog';
import Icon from '../common/Icon';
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
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPosition, setMenuPosition] = useState({ top: 0, left: 0 });
  const menuRef = useRef(null);
  const menuButtonRef = useRef(null);
  const close = () => { setDialog(null); setError(''); setReason(''); setBusy(false); };
  const showDialog = (action) => { setMenuOpen(false); setDialog(action); };

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onDown = (event) => {
      if (!menuRef.current?.contains(event.target) && !menuButtonRef.current?.contains(event.target)) setMenuOpen(false);
    };
    const onKey = (event) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    };
    const closeOnViewportChange = () => setMenuOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', closeOnViewportChange, true);
    window.addEventListener('resize', closeOnViewportChange);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', closeOnViewportChange, true);
      window.removeEventListener('resize', closeOnViewportChange);
    };
  }, [menuOpen]);

  useEffect(() => {
    if (menuOpen) menuRef.current?.querySelector('[role="menuitem"]')?.focus();
  }, [menuOpen]);

  const moveMenuFocus = (event) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    const items = [...(menuRef.current?.querySelectorAll('[role="menuitem"]') || [])];
    if (!items.length) return;
    event.preventDefault();
    const current = items.indexOf(document.activeElement);
    const next = event.key === 'Home' ? 0
      : event.key === 'End' ? items.length - 1
        : (current + (event.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length;
    items[next]?.focus();
  };
  const toggleMenu = () => {
    if (menuOpen) { setMenuOpen(false); return; }
    const rect = menuButtonRef.current.getBoundingClientRect();
    const menuHeight = 140;
    const top = rect.bottom + menuHeight + 4 > window.innerHeight
      ? Math.max(8, rect.top - menuHeight - 4)
      : rect.bottom + 4;
    const left = Math.max(8, Math.min(rect.right - 150, window.innerWidth - 158));
    setMenuPosition({ top, left });
    setMenuOpen(true);
  };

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
        <Button variant="ghost" small className="posting-action-icon btn-danger-text" onClick={() => showDialog('delete')} aria-label={`Delete permanently ${name}`} title="Delete permanently">
          <Icon name="trash" />
        </Button>
        <div className="posting-action-menu">
          <button
            ref={menuButtonRef}
            type="button"
            className="btn btn-ghost btn-sm posting-action-icon"
            aria-label={`More actions for ${name}`}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={toggleMenu}
          >
            <Icon name="more-horizontal" />
          </button>
          {menuOpen && (
            <div className="posting-action-dropdown" role="menu" aria-label={`Actions for ${name}`} ref={menuRef} onKeyDown={moveMenuFocus} style={menuPosition}>
              <Link role="menuitem" to={`/admin/postings/${posting.id}/edit`} onClick={() => setMenuOpen(false)}>Edit</Link>
              {!removed && posting.postingStatus === 'open' && <button type="button" role="menuitem" onClick={() => showDialog('close')}>Close</button>}
              {!removed && posting.postingStatus === 'closed' && <button type="button" role="menuitem" onClick={() => showDialog(expired ? 'reopen-date' : 'reopen')}>Reopen</button>}
              {!removed && <button type="button" role="menuitem" className="posting-action-danger" onClick={() => showDialog('remove')}>Remove</button>}
              {removed && <button type="button" role="menuitem" onClick={() => showDialog('restore')}>Restore</button>}
            </div>
          )}
        </div>
        {!compact && <Link className="btn btn-ghost btn-sm" to={`/admin/postings/${posting.id}`}>View</Link>}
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

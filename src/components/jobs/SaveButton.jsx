import { useEffect, useState } from 'react';
import Icon from '../common/Icon';
import { studentService } from '../../services/profileService';

/** Bookmark toggle. Only rendered for students (the API sends `saved` only to them). Updates at once and rolls back on failure. */
export default function SaveButton({ jobId, saved: initial, title = '', onChange }) {
  const [saved, setSaved] = useState(!!initial);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState('');
  useEffect(() => { setSaved(!!initial); }, [initial]);

  const toggle = async () => {
    if (busy) return;
    const next = !saved;
    setBusy(true); setFailed(''); setSaved(next);
    try {
      if (next) await studentService.saveJob(jobId); else await studentService.unsaveJob(jobId);
      onChange?.(next);
    } catch (e) {
      setSaved(!next);
      setFailed(e.response?.data?.message || 'Could not update your saved list.');
    } finally { setBusy(false); }
  };

  return (
    <span className="save-wrap">
      <button type="button" className={`btn btn-sm btn-secondary save-btn${saved ? ' is-saved' : ''}`} aria-pressed={saved} disabled={busy} onClick={toggle}
        aria-label={`${saved ? 'Remove from saved' : 'Save'}${title ? `: ${title}` : ''}`}>
        <Icon name="bookmark" size={15} fill={saved ? 'currentColor' : 'none'} />
        {saved ? 'Saved' : 'Save'}
      </button>
      {failed && <span className="field-error" role="alert">{failed}</span>}
    </span>
  );
}

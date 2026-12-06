import { useEffect, useState } from 'react';
import Alert from '../common/Alert';
import Button from '../common/Button';
import Modal from '../common/Modal';
import StatusBadge from '../common/StatusBadge';
import { PageLoader } from '../common/Spinner';
import PersonalInfoForm from '../forms/PersonalInfoForm';
import SelectField from '../forms/SelectField';
import TextField from '../forms/TextField';
import { adminService } from '../../services/adminService';
import { parseApiError } from '../../utils/errors';
import { ROLE_LABELS } from '../../utils/roles';

const STATUS_OPTIONS = [
  { value: 'active', label: 'Active' },
  { value: 'deactivated', label: 'Deactivated' },
  { value: 'suspended', label: 'Suspended' },
];
const ROLE_OPTIONS = Object.entries(ROLE_LABELS).map(([value, label]) => ({ value, label }));

export default function UserDetailModal({ userId, currentUserId, onClose, onChanged }) {
  const [user, setUser] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [status, setStatus] = useState('');
  const [role, setRole] = useState('');
  const [org, setOrg] = useState('');
  const [message, setMessage] = useState({ type: '', text: '' });
  const [busy, setBusy] = useState('');

  const apply = (res) => { setUser(res.user); setStatus(res.user.accountStatus); setRole(res.user.role); onChanged(); };

  useEffect(() => {
    adminService.getUser(userId)
      .then((r) => { setUser(r.user); setStatus(r.user.accountStatus === 'pending_verification' ? 'active' : r.user.accountStatus); setRole(r.user.role); })
      .catch((e) => setLoadError(parseApiError(e).message));
  }, [userId]);

  const run = async (key, fn, okText) => {
    setBusy(key);
    setMessage({ type: '', text: '' });
    try {
      const res = await fn();
      apply(res);
      setMessage({ type: 'success', text: okText || res.message });
    } catch (err) {
      setMessage({ type: 'error', text: parseApiError(err).message });
    } finally {
      setBusy('');
    }
  };

  const isSelf = user && String(user.id) === String(currentUserId);
  const needsOrg = role === 'employer' && user && user.role !== 'employer' && !user.organizationName;

  return (
    <Modal title={user ? `${user.firstName} ${user.lastName}` : 'User'} onClose={onClose} wide>
      {loadError && <Alert type="error">{loadError}</Alert>}
      {!user && !loadError && <PageLoader />}
      {user && (
        <div className="stack">
          <dl className="detail-grid">
            <div><dt>Email</dt><dd>{user.email}</dd></div>
            <div><dt>Roles</dt><dd>{(user.roles || [user.role]).map((role) => <span key={role} className="badge badge-role" style={{ marginRight: 4 }}>{ROLE_LABELS[role]}</span>)}</dd></div>
            {user.employerStatus && <div><dt>Employer access</dt><dd><span className={`employer-app-status ${user.employerStatus === 'approved' ? 'approved' : user.employerStatus === 'pending' ? 'pending' : 'rejected'}`}>{user.employerStatus === 'approved' ? 'Approved' : user.employerStatus === 'pending' ? 'Pending verification' : 'Rejected'}</span></dd></div>}
            <div><dt>Status</dt><dd><StatusBadge status={user.accountStatus} /></dd></div>
            <div><dt>Email verified</dt><dd>{user.emailVerified ? 'Yes' : 'No'}</dd></div>
            {user.organizationName && <div><dt>Organization</dt><dd>{user.organizationName}</dd></div>}
            <div><dt>Last sign-in</dt><dd>{user.lastLoginAt ? new Date(user.lastLoginAt).toLocaleString() : 'Never'}</dd></div>
          </dl>

          <Alert type={message.type || 'info'}>{message.text}</Alert>

          <section className="modal-section">
            <h3>Account controls</h3>
            {isSelf && <Alert type="info">This is your own account. You cannot change its status, role or verification.</Alert>}
            <div className="control-row">
              <SelectField label="Account status" options={STATUS_OPTIONS} placeholder="Select status" value={status} onChange={(e) => setStatus(e.target.value)} disabled={isSelf} />
              <Button small loading={busy === 'status'} disabled={isSelf || !status || status === user.accountStatus} onClick={() => run('status', () => adminService.setStatus(user.id, status))}>Apply status</Button>
            </div>
            <div className="control-row">
              <SelectField label="Account role" options={ROLE_OPTIONS} placeholder="Select role" value={role} onChange={(e) => setRole(e.target.value)} disabled={isSelf} />
              <Button small loading={busy === 'role'} disabled={isSelf || !role || role === user.role} onClick={() => run('role', () => adminService.setRole(user.id, role, org))}>Apply role</Button>
            </div>
            {needsOrg && <TextField label="Organization name for the new employer" value={org} onChange={(e) => setOrg(e.target.value)} />}
            <div className="control-row">
              <p style={{ margin: 0 }}>Email is currently <strong>{user.emailVerified ? 'verified' : 'not verified'}</strong>.</p>
              <Button variant="secondary" small loading={busy === 'verify'} disabled={isSelf} onClick={() => run('verify', () => adminService.setVerification(user.id, !user.emailVerified))}>
                {user.emailVerified ? 'Mark as unverified' : 'Mark as verified'}
              </Button>
            </div>
            <p className="field-hint">Deactivating, suspending, or changing the role of an account signs that user out everywhere.</p>
          </section>

          <section className="modal-section">
            <h3>Edit information</h3>
            <PersonalInfoForm
              key={user.id}
              initial={user}
              submit={(payload) => adminService.updateUser(user.id, payload)}
              onSaved={(res) => { setUser(res.user); onChanged(); }}
            />
          </section>
        </div>
      )}
    </Modal>
  );
}

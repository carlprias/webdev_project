import { useEffect, useState } from 'react';
import Alert from '../common/Alert';
import Button from '../common/Button';
import ConfirmDialog from '../common/ConfirmDialog';
import Modal from '../common/Modal';
import StatusBadge from '../common/StatusBadge';
import { PageLoader } from '../common/Spinner';
import AdminUserInfoForm from './AdminUserInfoForm';
import TextField from '../forms/TextField';
import { adminService } from '../../services/adminService';
import { parseApiError } from '../../utils/errors';
import { ROLE_LABELS } from '../../utils/roles';

export default function UserDetailModal({ userId, currentUserId, onClose, onChanged, onDeleted }) {
  const [user, setUser] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [message, setMessage] = useState({ type: '', text: '' });
  const [busy, setBusy] = useState('');
  const [pendingStatus, setPendingStatus] = useState('');
  const [pendingDelete, setPendingDelete] = useState(false);
  const [selectedRole, setSelectedRole] = useState('');
  const [pendingRole, setPendingRole] = useState('');
  const [organizationName, setOrganizationName] = useState('');
  const [roleError, setRoleError] = useState('');

  const apply = (res) => { setUser(res.user); setSelectedRole(res.user.role); onChanged(); };

  useEffect(() => {
    adminService.getUser(userId)
      .then((r) => { setUser(r.user); setSelectedRole(r.user.role); })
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
  const statusAction = async () => {
    if (!pendingStatus) return;
    await run(pendingStatus, () => adminService.setStatus(user.id, pendingStatus), `Account ${pendingStatus === 'active' ? 'activated' : pendingStatus === 'deactivated' ? 'deactivated' : 'suspended'}.`);
    setPendingStatus('');
  };
  const requestRoleChange = () => {
    setRoleError('');
    if (selectedRole === 'employer' && !user.organizationName && !organizationName.trim()) {
      setRoleError('Organization name is required when assigning the employer role.');
      return;
    }
    setPendingRole(selectedRole);
  };
  const roleAction = async () => {
    if (!pendingRole) return;
    await run('role', () => adminService.setRole(user.id, pendingRole, organizationName.trim() || undefined), `Role changed to ${ROLE_LABELS[pendingRole]}. The user must sign in again.`);
    setPendingRole('');
  };
  const deleteAction = async () => {
    if (!user) return;
    setBusy('delete');
    setMessage({ type: '', text: '' });
    try {
      await adminService.deleteUser(user.id);
      onDeleted?.();
    } catch (err) {
      setMessage({ type: 'error', text: parseApiError(err).message });
      setPendingDelete(false);
    } finally {
      setBusy('');
    }
  };

  return (
    <>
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
            {user.organizationName && <div><dt>Organization</dt><dd>{user.organizationName}</dd></div>}
            <div><dt>Last sign-in</dt><dd>{user.lastLoginAt ? new Date(user.lastLoginAt).toLocaleString() : 'Never'}</dd></div>
          </dl>

          <Alert type={message.type || 'info'}>{message.text}</Alert>

          <section className="modal-section">
            <h3>Account role</h3>
            <div className="control-row">
              <label className="field">
                <span>Role</span>
                <select
                  className="select"
                  value={selectedRole}
                  disabled={isSelf || busy}
                  onChange={(event) => { setSelectedRole(event.target.value); setRoleError(''); }}
                >
                  {Object.entries(ROLE_LABELS).map(([role, label]) => <option key={role} value={role}>{label}</option>)}
                </select>
              </label>
              {selectedRole === 'employer' && !user.organizationName && (
                <TextField label="Organization name" value={organizationName} onChange={(event) => { setOrganizationName(event.target.value); setRoleError(''); }} error={roleError} />
              )}
              <Button variant="secondary" small disabled={isSelf || busy || selectedRole === user.role} onClick={requestRoleChange}>Change role</Button>
            </div>
            <p className="field-hint">Role changes are confirmed and sign the user out everywhere. Employers with postings cannot be changed to another role.</p>
          </section>

          <section className="modal-section">
            <h3>Account controls</h3>
            {isSelf && <Alert type="info">This is your own account. You cannot change its status or role, or delete it.</Alert>}
            <div className="control-row">
              <Button variant="secondary" small loading={busy === 'active'} disabled={isSelf || busy || user.accountStatus === 'active'} onClick={() => setPendingStatus('active')}>Activate</Button>
              <Button variant="secondary" small loading={busy === 'deactivated'} disabled={isSelf || busy || user.accountStatus === 'deactivated'} onClick={() => setPendingStatus('deactivated')}>Deactivate</Button>
              <Button variant="danger" small loading={busy === 'suspended'} disabled={isSelf || busy || user.accountStatus === 'suspended'} onClick={() => setPendingStatus('suspended')}>Suspend</Button>
              <Button variant="danger" small disabled={isSelf || busy} onClick={() => setPendingDelete(true)}>Delete account</Button>
            </div>
            <p className="field-hint">Status changes are confirmed before they take effect. Accounts that own postings cannot be deleted.</p>
          </section>

          <section className="modal-section">
            <h3>Edit information</h3>
            <AdminUserInfoForm
              key={user.id}
              initial={user}
              submit={(payload) => adminService.updateUser(user.id, payload)}
              onSaved={(res) => { setUser(res.user); onChanged(); }}
            />
          </section>
        </div>
      )}
    </Modal>
      {pendingStatus && (
        <ConfirmDialog
          title={`${pendingStatus === 'active' ? 'Activate' : pendingStatus === 'deactivated' ? 'Deactivate' : 'Suspend'} account`}
          confirmLabel={pendingStatus === 'active' ? 'Activate' : pendingStatus === 'deactivated' ? 'Deactivate' : 'Suspend'}
          danger={pendingStatus !== 'active'}
          busy={busy === pendingStatus}
          onCancel={() => setPendingStatus('')}
          onConfirm={statusAction}
        >
          <p>{pendingStatus === 'active'
            ? <>Activate <strong>{user?.firstName} {user?.lastName}</strong> and restore account access?</>
            : <>{pendingStatus === 'deactivated' ? 'Deactivate' : 'Suspend'} <strong>{user?.firstName} {user?.lastName}</strong>? This will sign the user out everywhere.</>}</p>
        </ConfirmDialog>
      )}
      {pendingRole && (
        <ConfirmDialog
          title="Change account role"
          confirmLabel="Change role"
          busy={busy === 'role'}
          onCancel={() => setPendingRole('')}
          onConfirm={roleAction}
        >
          <p>Change <strong>{user?.firstName} {user?.lastName}</strong> from <strong>{ROLE_LABELS[user?.role]}</strong> to <strong>{ROLE_LABELS[pendingRole]}</strong>? The user will be signed out everywhere.</p>
        </ConfirmDialog>
      )}
      {pendingDelete && (
        <ConfirmDialog
          title="Delete account"
          confirmLabel="Delete account"
          danger
          busy={busy === 'delete'}
          onCancel={() => setPendingDelete(false)}
          onConfirm={deleteAction}
        >
          <p>Delete <strong>{user?.firstName} {user?.lastName}</strong> permanently? Their profile, applications, and uploaded files will be removed. This cannot be undone.</p>
        </ConfirmDialog>
      )}
    </>
  );
}

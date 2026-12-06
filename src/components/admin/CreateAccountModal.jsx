import Alert from '../common/Alert';
import Modal from '../common/Modal';
import PersonalInfoForm from '../forms/PersonalInfoForm';
import { adminService } from '../../services/adminService';

const ROLE_CHOICES = [{ value: 'employer', label: 'Staff / Employer' }, { value: 'admin', label: 'Administrator' }];

export default function CreateAccountModal({ defaultRole = 'employer', lockRole = false, onClose, onCreated }) {
  const extras = [
    { name: 'email', label: 'Email address', type: 'email', required: true, hint: 'We email instructions for choosing a password.' },
    ...(lockRole ? [] : [{ name: 'role', label: 'Account type', options: ROLE_CHOICES, required: true, defaultValue: defaultRole }]),
    { name: 'organizationName', label: 'Organization or office name', required: true, showWhen: (f) => (lockRole ? defaultRole : f.role) === 'employer' },
  ];
  return (
    <Modal title={lockRole ? 'Create staff/employer account' : 'Create account'} onClose={onClose} wide>
      <Alert type="info">You do not set a password. The new user receives an email explaining how to choose one.</Alert>
      <PersonalInfoForm
        initial={{ role: defaultRole }}
        extras={extras}
        submitLabel="Create account"
        submit={(values) => adminService.createUser({ ...values, role: lockRole ? defaultRole : values.role })}
        onSaved={() => onCreated()}
        resetOnSuccess
      />
    </Modal>
  );
}

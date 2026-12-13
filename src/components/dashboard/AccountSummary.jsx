import { ROLE_LABELS } from '../../utils/roles';

const SEX = { male: 'Male', female: 'Female' };

export default function AccountSummary({ user }) {
  const fullName = [user.firstName, user.middleName, user.lastName].filter(Boolean).join(' ');
  return (
    <section className="card" aria-labelledby="account-heading">
      <h2 id="account-heading">Your account</h2>
      <dl className="detail-grid">
        <div><dt>Name</dt><dd>{fullName}</dd></div>
        <div><dt>Email</dt><dd>{user.email}</dd></div>
        <div><dt>Role</dt><dd><span className={`badge badge-role badge-role-${user.role}`}>{ROLE_LABELS[user.role]}</span></dd></div>
        <div><dt>Contact number</dt><dd>{user.contactNumber}</dd></div>
        <div><dt>Address</dt><dd>{user.address}, {user.city}</dd></div>
        <div><dt>Sex</dt><dd>{SEX[user.sex]}</dd></div>
      </dl>
    </section>
  );
}

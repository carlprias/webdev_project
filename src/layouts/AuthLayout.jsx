import { Outlet } from 'react-router-dom';
import Logo from '../components/common/Logo';

export default function AuthLayout() {
  return (
    <div className="auth-shell">
      <aside className="auth-aside">
        <Logo />
        <div>
          <h2>One sign-in for the whole campus.</h2>
          <p>Students, partner companies, campus offices and administrators all use the same page. Your account decides what you see.</p>
          <ul className="auth-points">
            <li>A one-time code is emailed on every sign-in</li>
            <li>Track each application from submission to decision</li>
            <li>Postings and applicants stay with the office that owns them</li>
          </ul>
        </div>
        <p style={{ margin: 0, fontSize: '.85rem' }}>Campus Internship and Job Portal</p>
      </aside>
      <main className="auth-main">
        <div style={{ width: '100%', display: 'grid', justifyItems: 'center' }}>
          <div className="auth-mobile-logo"><Logo /></div>
          <Outlet />
        </div>
      </main>
    </div>
  );
}

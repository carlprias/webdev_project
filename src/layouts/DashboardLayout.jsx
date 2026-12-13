import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import Logo from '../components/common/Logo';
import Button from '../components/common/Button';
import Icon from '../components/common/Icon';
import NotificationBadge from '../components/notifications/NotificationBadge';
import { NotificationProvider } from '../contexts/NotificationContext';
import { useAuth } from '../contexts/AuthContext';
import { ROLE_LABELS, dashboardFor } from '../utils/roles';

function NavIcon({ name }) {
  const props = { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true };
  switch (name) {
    case 'check':
      return <svg {...props}><circle cx="12" cy="12" r="9" /><path d="m8 12 2.5 2.5L16.5 9" /></svg>;
    case 'dashboard':
      return <svg {...props}><rect x="3" y="3" width="7" height="9" rx="1" /><rect x="14" y="3" width="7" height="5" rx="1" /><rect x="14" y="12" width="7" height="9" rx="1" /><rect x="3" y="16" width="7" height="5" rx="1" /></svg>;
    case 'search':
      return <svg {...props}><circle cx="11" cy="11" r="7" /><path d="m21 21-4.35-4.35" /></svg>;
    case 'bookmark':
      return <svg {...props}><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" /></svg>;
    case 'building':
      return <svg {...props}><path d="M3 21h18" /><path d="M5 21V7l8-4v18" /><path d="M19 21V11l-6-4" /><path d="M9 9v.01M9 13v.01M9 17v.01" /></svg>;
    case 'folder':
      return <svg {...props}><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" /></svg>;
    case 'bell':
      return <svg {...props}><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.73 21a2 2 0 0 1-3.46 0" /></svg>;
    case 'user':
      return <svg {...props}><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></svg>;
    case 'file':
      return <svg {...props}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="8" y1="13" x2="16" y2="13" /><line x1="8" y1="17" x2="13" y2="17" /></svg>;
    case 'settings':
      return <svg {...props}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" /></svg>;
    case 'plus':
      return <svg {...props}><rect x="3" y="3" width="18" height="18" rx="2" /><line x1="12" y1="8" x2="12" y2="16" /><line x1="8" y1="12" x2="16" y2="12" /></svg>;
    case 'users':
      return <svg {...props}><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></svg>;
    case 'chart':
      return <svg {...props}><line x1="18" y1="20" x2="18" y2="10" /><line x1="12" y1="20" x2="12" y2="4" /><line x1="6" y1="20" x2="6" y2="14" /></svg>;
    case 'activity':
      return <svg {...props}><polyline points="22 12 18 12 15 21 9 3 6 12 2 12" /></svg>;
    case 'sliders':
      return <svg {...props}><line x1="4" y1="21" x2="4" y2="14" /><line x1="4" y1="10" x2="4" y2="3" /><line x1="12" y1="21" x2="12" y2="12" /><line x1="12" y1="8" x2="12" y2="3" /><line x1="20" y1="21" x2="20" y2="16" /><line x1="20" y1="12" x2="20" y2="3" /><line x1="1" y1="14" x2="7" y2="14" /><line x1="9" y1="8" x2="15" y2="8" /><line x1="17" y1="16" x2="23" y2="16" /></svg>;
    default:
      return null;
  }
}

const NAV = {
  student: [
    { to: '/student/opportunities', label: 'Browse opportunities', icon: 'search' },
    { to: '/student/saved', label: 'Saved opportunities', icon: 'bookmark' },
    { to: '/student/organizations', label: 'Organizations', icon: 'building' },
    { to: '/student/applications', label: 'My applications', icon: 'folder' },
    { to: '/student/notifications', label: 'Notifications', icon: 'bell', badge: true },
    { to: '/student/profile', label: 'My profile', icon: 'user' },
    { to: '/student/documents', label: 'My documents', icon: 'file' },
    { to: '/student/settings', label: 'Account settings', icon: 'settings' },
    { to: '/for-employers', label: 'Be an Employer', icon: 'building', highlight: true },
  ],
  employer: [
    { to: '/employer/dashboard', label: 'Dashboard', icon: 'dashboard' },
    { to: '/employer/postings', label: 'Manage postings', icon: 'folder' },
    { to: '/employer/postings/new', label: 'Create posting', icon: 'plus' },
    { to: '/employer/applicants', label: 'Applicants', icon: 'users' },
    { to: '/employer/analytics', label: 'Analytics', icon: 'chart' },
    { to: '/employer/notifications', label: 'Notifications', icon: 'bell', badge: true },
    { to: '/employer/organization', label: 'Organization profile', icon: 'building' },
    { to: '/employer/settings', label: 'Account settings', icon: 'settings' },
  ],
  admin: [
    { to: '/admin/dashboard', label: 'Dashboard', icon: 'dashboard' },
    { to: '/admin/users', label: 'Users', icon: 'users' },
    { to: '/admin/employers', label: 'Staff and employers', icon: 'building' },
    { to: '/admin/employer-applications', label: 'Employer applications', icon: 'check' },
    { to: '/admin/postings', label: 'Jobs and internships', icon: 'folder' },
    { to: '/admin/applications', label: 'Applications', icon: 'file' },
    { to: '/admin/analytics', label: 'Analytics and reports', icon: 'chart' },
    { to: '/admin/activity', label: 'Activity log', icon: 'activity' },
    { to: '/admin/system', label: 'System settings', icon: 'sliders' },
    { to: '/admin/settings', label: 'Account settings', icon: 'settings' },
  ],
};

export default function DashboardLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);
  // Desktop only: collapse the sidebar to an icon rail. The choice is remembered between visits.
  const [rail, setRail] = useState(() => {
    try { return localStorage.getItem('sidebar-rail') === '1'; } catch { return false; }
  });
  const toggleRail = () => setRail((r) => {
    const next = !r;
    try { localStorage.setItem('sidebar-rail', next ? '1' : '0'); } catch { /* the choice just will not persist */ }
    return next;
  });

  useEffect(() => { setOpen(false); setMenuOpen(false); }, [location.pathname]);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onDown = (e) => { if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setMenuOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [menuOpen]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const activeRole = location.pathname.startsWith('/employer/') && (user.roles || []).includes('employer') ? 'employer' : user.role;
  const navItems = [...(NAV[activeRole] || [])];
  if (activeRole === 'student' && (user.roles || []).includes('employer')) navItems.push({ to: '/employer/dashboard', label: 'Employer Dashboard', icon: 'building' });
  if (activeRole === 'employer') navItems.push(
    { to: '/student/opportunities', label: 'Browse opportunities', icon: 'search', highlight: true },
    { to: '/student/saved', label: 'Saved opportunities', icon: 'bookmark' },
    { to: '/student/organizations', label: 'Organizations', icon: 'building' },
    { to: '/student/applications', label: 'My applications', icon: 'folder' },
    { to: '/student/documents', label: 'My documents', icon: 'file' }
  );

  const signOut = async () => {
    setSigningOut(true);
    try {
      await logout();
      navigate('/login', { replace: true, state: { notice: 'You have been signed out.' } });
    } finally {
      setSigningOut(false);
    }
  };

  const notificationsPath = navItems.find((i) => i.badge)?.to;

  return (
    <NotificationProvider enabled={!!notificationsPath}>
      <div className={`app-shell${rail ? ' is-rail' : ''}`}>
        <aside id="dashboard-sidebar" className={`sidebar${open ? ' open' : ''}`} aria-label="Sidebar">
          <div className="sidebar-head">
            <Logo to={dashboardFor(activeRole)} />
            <button
              className="sidebar-close"
              type="button"
              aria-label="Close menu"
              onClick={() => setOpen(false)}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>
          </div>

          <nav className="side-nav" aria-label="Main">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) => `side-link${isActive ? ' active' : ''}${item.highlight ? ' side-link-highlight' : ''}`}
                title={rail ? item.label : undefined}
                onClick={() => setOpen(false)}
              >
                <span className="side-link-icon"><NavIcon name={item.icon} /></span>
                <span className="side-link-label">{item.label}</span>
                {item.badge && <NotificationBadge />}
              </NavLink>
            ))}
          </nav>

          <button type="button" className="side-collapse" onClick={toggleRail} aria-label={rail ? 'Expand sidebar' : 'Collapse sidebar'} aria-expanded={!rail} title={rail ? 'Expand sidebar' : undefined}>
            <Icon name="panel-left" size={18} />
            <span className="side-collapse-label">Collapse</span>
          </button>

          <div className="side-user">
            <strong>{user.firstName} {user.lastName}</strong>
            <span>{ROLE_LABELS[activeRole]}</span>
            <Button variant="secondary" block small loading={signingOut} onClick={signOut}>Sign out</Button>
          </div>
        </aside>

        <div className={`scrim${open ? ' open' : ''}`} onClick={() => setOpen(false)} aria-hidden="true" />

        <div className="app-main">
          <header className="topbar">
            <div className="topbar-left">
              <button
                className="side-nav-trigger"
                type="button"
                aria-label={open ? 'Close menu' : 'Open menu'}
                aria-expanded={open}
                aria-controls="dashboard-sidebar"
                onClick={() => setOpen((prev) => !prev)}
              >
                <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
                  <path d="M3 5h14M3 10h14M3 15h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
                <span className="nav-toggle-label">Menu</span>
              </button>
              <Logo to={dashboardFor(activeRole)} />
            </div>

            <div className="topbar-actions">
              <div className="user-menu" ref={menuRef}>
                <button
                  type="button"
                  className="topbar-user"
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  title={`${user.firstName} ${user.lastName} (${ROLE_LABELS[activeRole]})`}
                  onClick={() => setMenuOpen((o) => !o)}
                >
                  <span className="topbar-user-avatar" aria-hidden="true">{(user.firstName || '?')[0].toUpperCase()}</span>
                  <span className="topbar-user-name">{user.firstName} {user.lastName}</span>
                  <Icon name="chevron" size={16} className="user-menu-chevron" />
                </button>
                {menuOpen && (
                  <div className="user-menu-panel" role="menu">
                    <div className="user-menu-head"><strong>{user.firstName} {user.lastName}</strong><span>{ROLE_LABELS[activeRole]}</span></div>
                    {activeRole === 'student' && <Link role="menuitem" className="user-menu-item" to="/student/profile"><Icon name="user" size={17} />My profile</Link>}
                    <Link role="menuitem" className="user-menu-item" to={`/${activeRole}/settings`}><Icon name="settings" size={17} />Account settings</Link>
                  </div>
                )}
              </div>
              {notificationsPath && (
                <NavLink to={notificationsPath} className="topbar-bell" aria-label="Notifications">
                  <NavIcon name="bell" />
                  <span className="topbar-bell-label">Alerts</span>
                  <NotificationBadge />
                </NavLink>
              )}
              <button
                type="button"
                className="topbar-logout"
                onClick={signOut}
                disabled={signingOut}
                aria-label="Log out"
              >
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                  <polyline points="16 17 21 12 16 7" />
                  <line x1="21" y1="12" x2="9" y2="12" />
                </svg>
                <span className="topbar-logout-label">{signingOut ? 'Logging out...' : 'Log out'}</span>
              </button>
            </div>
          </header>

          <main className="app-content"><Outlet /></main>
        </div>
      </div>
    </NotificationProvider>
  );
}

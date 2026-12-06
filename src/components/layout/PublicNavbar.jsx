import { useEffect, useState } from 'react';
import { NavLink, Link } from 'react-router-dom';
import Logo from '../common/Logo';
import { useAuth } from '../../contexts/AuthContext';
import { dashboardFor } from '../../utils/roles';

export default function PublicNavbar() {
  const [open, setOpen] = useState(false);
  const { user } = useAuth();
  const [scrolled, setScrolled] = useState(false);
  const close = () => setOpen(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  const linkClass = ({ isActive }) => `nav-link${isActive ? ' active' : ''}`;

  return (
    <header className={`navbar${scrolled ? ' scrolled' : ''}`}>
      <div className="container navbar-inner">
        <Logo />
        <button className="nav-toggle" type="button" aria-expanded={open} aria-controls="primary-nav" aria-label="Toggle navigation" onClick={() => setOpen((o) => !o)}>
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M3 5h14M3 10h14M3 15h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
        </button>
        <nav id="primary-nav" className={`nav-links${open ? ' open' : ''}`} aria-label="Primary">
          <NavLink to="/" end className={linkClass} onClick={close}>Home</NavLink>
          <NavLink to="/opportunities" className={linkClass} onClick={close}>Browse Jobs</NavLink>
          <Link to="/#job-categories" className="nav-link" onClick={close}>Job Categories</Link>
          <NavLink to="/organizations" className={linkClass} onClick={close}>Organizations</NavLink>
          <NavLink to="/about" className={linkClass} onClick={close}>About</NavLink>
          <NavLink to="/help" className={linkClass} onClick={close}>Contact Us</NavLink>
          {user ? (
            <Link to={dashboardFor(user.role)} className="btn btn-primary btn-sm" onClick={close}>Go to dashboard</Link>
          ) : (
            <>
              <NavLink to="/login" className={linkClass} onClick={close}>Sign in</NavLink>
              <Link to="/register" className="btn btn-primary btn-sm" onClick={close}>Create account</Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}

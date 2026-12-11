import { Link, NavLink, Outlet } from 'react-router-dom';
import Logo from '../components/common/Logo';
import Footer from '../components/layout/Footer';
import { useAuth } from '../contexts/AuthContext';

export default function EmployerPublicLayout() {
  const { user } = useAuth();
  const hasEmployerAccess = (user?.roles || [user?.role]).includes('employer');
  const applyPath = !user ? '/register' : hasEmployerAccess ? '/employer/dashboard' : '/student/employer-site/register';
  const postJobPath = hasEmployerAccess ? '/employer/postings/new' : applyPath;
  return (
    <div className="public-shell employer-public-shell">
      <header className="navbar employer-public-navbar">
        <div className="container navbar-inner">
          <Logo to="/for-employers" />
          <nav className="employer-public-links" aria-label="Employer navigation">
            <NavLink to="/for-employers" end>Home</NavLink>
            <a href="/for-employers#benefits">Find Students</a>
            <Link to={postJobPath}>Post a Job</Link>
            <a href="/for-employers#how-it-works">How It Works</a>
            <NavLink to="/about">About Us</NavLink>
            {user ? <Link className="btn btn-secondary btn-sm" to={hasEmployerAccess ? '/employer/dashboard' : '/student/opportunities'}>{hasEmployerAccess ? 'Dashboard' : 'Browse opportunities'}</Link> : <Link to="/login">Login</Link>}
            <Link className="btn btn-primary btn-sm" to={applyPath}>Register as Employer</Link>
          </nav>
        </div>
      </header>
      <main className="public-main"><Outlet /></main>
      <Footer />
    </div>
  );
}

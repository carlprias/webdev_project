import { Link } from 'react-router-dom';
import Logo from '../common/Logo';
import { useAuth } from '../../contexts/AuthContext';

export default function Footer() {
  const { user } = useAuth();
  return (
    <footer className="footer">
      <div className="container">
        <div className="footer-grid">
          <div className="footer-brand">
            <Logo />
            <p>Internships and jobs from partner companies and campus offices, with every application tracked from submission to decision.</p>
          </div>
          <nav aria-label="Footer" className="footer-nav" style={{ display: 'contents' }}>
            <div>
              <h2>Explore</h2>
              <ul className="footer-col">
                <li><Link to="/opportunities">Find opportunities</Link></li>
                <li><Link to="/organizations">Companies and offices</Link></li>
              </ul>
            </div>
            <div>
              <h2>Account</h2>
              <ul className="footer-col">
                {user ? (
                  <li><Link to="/">Home</Link></li>
                ) : (
                  <>
                    <li><Link to="/login">Sign in</Link></li>
                    <li><Link to="/register">Create account</Link></li>
                  </>
                )}
              </ul>
            </div>
            <div>
              <h2>About</h2>
              <ul className="footer-col">
                <li><Link to="/about">About the system</Link></li>
                <li><Link to="/help">Help</Link></li>
                <li><Link to="/privacy">Privacy and terms</Link></li>
              </ul>
            </div>
          </nav>
        </div>
        <div className="footer-base">
          <p>Campus Internship and Job Portal</p>
          <p>&copy; {new Date().getFullYear()} All rights reserved.</p>
        </div>
      </div>
    </footer>
  );
}

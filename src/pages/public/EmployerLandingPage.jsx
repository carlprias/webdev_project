import { Link } from 'react-router-dom';
import Icon from '../../components/common/Icon';
import { useAuth } from '../../contexts/AuthContext';

const BENEFITS = [
  ['users', 'Reach student job seekers', 'Connect with motivated students looking for internships, part-time and entry-level roles.'],
  ['plus', 'Post and manage openings', 'Create job listings and keep your recruitment activity in one workspace.'],
  ['folder', 'Track every application', 'Review resumes, application details and submitted applicant selfies for your own postings.'],
  ['check', 'Move candidates forward', 'Shortlist applicants and update their application status from one place.'],
];
const STEPS = [
  'Sign in with your student account',
  'Submit company information for verification',
  'Post internships and job opportunities',
  'Receive and review student applications',
  'Shortlist candidates and update their status',
];

export default function EmployerLandingPage() {
  const { user } = useAuth();
  const hasEmployerAccess = (user?.roles || [user?.role]).includes('employer');
  const startPath = !user ? '/register' : hasEmployerAccess ? '/employer/dashboard' : '/student/employer-site/register';
  const postJobPath = hasEmployerAccess ? '/employer/postings/new' : startPath;
  const startText = !user ? 'Create a Student Account' : hasEmployerAccess ? 'Open Employer Dashboard' : 'Get Started as an Employer';
  return (
    <>
      <section className="employer-public-hero">
        <div className="container employer-public-hero-inner">
          <div className="employer-public-hero-copy">
            <span className="employer-site-eyebrow">Campus hiring, made simpler</span>
            <h1>Find the right student talent for your business.</h1>
            <p>Connect with motivated and qualified students looking for part-time jobs, internships and entry-level opportunities. Build your team through a campus community they already trust.</p>
            <div className="hero-actions">
              <Link className="btn btn-primary btn-lg" to={postJobPath}>Post a Job</Link>
              <a className="btn btn-secondary btn-lg" href="#how-it-works">Explore How It Works</a>
            </div>
            <p className="employer-public-note">Employer access uses your existing student account and is enabled after company verification.</p>
          </div>
          <div className="employer-public-visual" aria-hidden="true">
            <div className="employer-visual-card employer-visual-main"><span className="employer-visual-icon"><Icon name="building" size={26} /></span><strong>Campus talent</strong><span>Internships · Part-time · Entry-level</span><div className="employer-visual-progress"><i /><i /><i /></div></div>
            <div className="employer-visual-card employer-visual-float"><Icon name="users" size={19} /><span>Applicant pipeline</span><strong>Review and shortlist</strong></div>
          </div>
        </div>
      </section>

      <section className="lp-section" id="benefits">
        <div className="container">
          <div className="section-head"><h2>Why hire through our platform?</h2><p className="muted">A straightforward way to meet students and manage campus recruitment.</p></div>
          <div className="employer-benefits employer-benefit-grid">
            {BENEFITS.map(([icon, title, copy]) => <article key={title}><Icon name={icon} size={23} /><strong>{title}</strong><span>{copy}</span></article>)}
          </div>
        </div>
      </section>

      <section className="lp-section tint" id="how-it-works">
        <div className="container">
          <div className="section-head"><h2>How it works for employers</h2><p className="muted">Start with your student account, then unlock employer tools after verification.</p></div>
          <ol className="flow employer-flow">{STEPS.map((step) => <li key={step}><strong>{step}</strong></li>)}</ol>
        </div>
      </section>

      <section className="lp-section">
        <div className="container">
          <div className="employer-dashboard-preview">
            <div><span className="employer-site-eyebrow">Your recruitment workspace</span><h2>Keep hiring organized from first post to final decision.</h2><p className="muted">Manage company details, postings and applications in the portal you already use.</p></div>
            <ul className="plain-list">
              {['Post new jobs and internships', 'Manage listings and company information', 'View applicants and their resumes', 'Review application selfies privately', 'Shortlist and update application status', 'Track notifications and hiring activity'].map((item) => <li key={item}><Icon name="check" size={18} /> {item}</li>)}
            </ul>
          </div>
          <div className="employer-public-cta"><h2>Looking to hire talented students?</h2><p>Join the platform and connect with qualified student job seekers.</p><Link className="btn btn-primary btn-lg" to={startPath}>{startText}</Link></div>
        </div>
      </section>
    </>
  );
}

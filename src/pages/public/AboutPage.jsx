import { Link } from 'react-router-dom';

export default function AboutPage() {
  return (
    <>
      <div className="page-banner">
        <div className="container">
          <h1>About the portal</h1>
          <p className="muted" style={{ marginBottom: 0 }}>A central place for campus internships and jobs.</p>
        </div>
      </div>
      <div className="container section">
        <div className="prose">
          <h2 style={{ marginTop: 0 }}>What it does</h2>
          <p>The Campus Internship and Job Portal connects students with openings from partner companies and campus offices. Employers publish postings with their requirements and deadlines. Students apply online, upload their documents, and track each application until a decision is made.</p>

          <h2>Who uses it</h2>
          <p><strong>Students</strong> create an account on the registration page, browse openings, and manage their applications.</p>
          <p><strong>Staff and employers</strong> publish openings, review the applicants for their own postings, and update each application’s status. These accounts are created by an administrator.</p>
          <p><strong>Administrators</strong> manage accounts, oversee postings and applications across the campus, and review the activity log.</p>

          <h2>How sign-in works</h2>
          <p>There is a single sign-in page for everyone. You enter your email and password, then a one-time code that we email to you. Codes expire quickly and work once. Your role is stored on your account, so you never choose it when you sign in, and you cannot give yourself a higher role when you register.</p>

          <h2>How applications are tracked</h2>
          <p>Each application starts as <em>Pending</em> and can become <em>Shortlisted</em>, <em>Accepted</em> or <em>Rejected</em>. Every change is recorded with who made it and when, and the student is notified.</p>

          <p style={{ marginTop: 32 }}>
            <Link className="btn btn-primary" to="/register">Create an account</Link>{' '}
            <Link className="btn btn-secondary" to="/login">Sign in</Link>
          </p>
        </div>
      </div>
    </>
  );
}

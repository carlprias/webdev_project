import { Link } from 'react-router-dom';

const FAQ = [
  ['How do I create an account?', 'Students who are at least 18 years old can create an account with their date of birth and sign in right away using their email and password. After signing in, they can apply for verified employer access from Be an Employer.'],
  ['How do I sign in?', 'Enter the email address and password you used to create your account. Sign-in does not require an email code.'],
  ['I did not receive my password-reset code.', 'Password-reset codes are sent by email. Check your spam folder, then use Resend code after the countdown. If it still does not arrive, contact your campus administrator.'],
  ['How do I apply?', 'Open an opportunity and choose Apply now. Choose a resume, attach any required documents, add an optional cover letter, provide consent and capture or upload a selfie, then review and submit. You receive a reference number.'],
  ['Can I apply twice to the same posting?', 'No. If you made a mistake, ask an administrator to allow one resubmission.'],
  ['What do the application statuses mean?', 'Pending: received and waiting. Shortlisted: the employer wants to consider you further. Accepted or Rejected: the employer made a decision. You are notified of every change.'],
  ['What is the document library?', 'My documents lets you store certificates and letters once and attach them to several applications. Submitted applications keep their own copy.'],
  ['How do I save an opportunity?', 'Use the Save button on any opportunity. Your saved list is under Saved opportunities.'],
  ['How do I reset my password?', 'Choose Forgot password on the sign-in page and follow the emailed code.'],
];

export default function HelpPage() {
  return (
    <>
      <div className="page-banner"><div className="container"><h1>Help</h1><p className="muted" style={{ marginBottom: 0 }}>Answers to common questions.</p></div></div>
      <div className="container section"><div className="prose">
        {FAQ.map(([q, a]) => <section key={q}><h2 style={{ marginTop: 0 }}>{q}</h2><p>{a}</p></section>)}
        <p><Link className="btn btn-primary" to="/opportunities">Browse opportunities</Link></p>
      </div></div>
    </>
  );
}

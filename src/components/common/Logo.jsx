import { Link } from 'react-router-dom';

export function LogoMark({ className = 'logo-mark' }) {
  return (
    <svg className={className} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="7" fill="#0F2547" />
      <path d="M9 21V11h6.2a3.3 3.3 0 0 1 0 6.6H12.5" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="22.5" cy="21" r="2.2" fill="#0E9F8E" />
    </svg>
  );
}

export default function Logo({ to = '/' }) {
  return (
    <Link to={to} className="logo" aria-label="Campus Internship and Job Portal home">
      <LogoMark />
      <span className="logo-text">
        Campus Portal
        <small>Internships and jobs</small>
      </span>
    </Link>
  );
}

export default function Spinner({ large = false, label = 'Loading' }) {
  return <span className={`spinner${large ? ' spinner-lg' : ''}`} role="status" aria-label={label} />;
}

export function PageLoader() {
  return <div className="page-loader"><Spinner large /></div>;
}

/** Placeholder rows that match the shape of a job card while a list loads. */
export function JobCardSkeletons({ count = 3 }) {
  return (
    <div className="card-list" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <div className="skeleton-card" key={i}>
          <span className="skeleton skeleton-logo" />
          <span className="skeleton-lines">
            <span className="skeleton skeleton-line" style={{ width: '55%' }} />
            <span className="skeleton skeleton-line" style={{ width: '30%' }} />
            <span className="skeleton skeleton-line" style={{ width: '80%' }} />
          </span>
        </div>
      ))}
    </div>
  );
}

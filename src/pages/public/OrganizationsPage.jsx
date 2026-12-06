import OrganizationList from '../../components/organizations/OrganizationList';

export default function OrganizationsPage({ student = false }) {
  const list = <OrganizationList basePath={student ? '/student/organizations' : '/organizations'} />;
  if (student) return <><div className="page-head"><h1>Organizations</h1><p>Companies and campus offices that post openings.</p></div>{list}</>;
  return (
    <>
      <div className="page-banner"><div className="container"><h1>Organizations</h1><p className="muted" style={{ marginBottom: 0 }}>Companies and campus offices that post openings.</p></div></div>
      <div className="container section">{list}</div>
    </>
  );
}

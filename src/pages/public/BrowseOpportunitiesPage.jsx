import BrowseOpportunities from '../../components/jobs/BrowseOpportunities';

export default function BrowseOpportunitiesPage() {
  return (
    <>
      <div className="page-banner">
        <div className="container">
          <h1>Browse opportunities</h1>
          <p className="muted" style={{ marginBottom: 0 }}>Internships and jobs from partner companies and campus offices.</p>
        </div>
      </div>
      <div className="container section" style={{ paddingTop: 32 }}>
        <BrowseOpportunities basePath="/opportunities" />
      </div>
    </>
  );
}

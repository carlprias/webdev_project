import BrowseOpportunities from '../../components/jobs/BrowseOpportunities';

export default function StudentBrowsePage() {
  return (
    <>
      <div className="page-head"><h1>Browse opportunities</h1><p>Search internships and jobs, then open one to read the details.</p></div>
      <BrowseOpportunities basePath="/student/opportunities" />
    </>
  );
}

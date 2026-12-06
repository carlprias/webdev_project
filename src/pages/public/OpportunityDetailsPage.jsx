import { useParams } from 'react-router-dom';
import OpportunityDetails from '../../components/jobs/OpportunityDetails';

export default function OpportunityDetailsPage() {
  const { id } = useParams();
  return <div className="container section" style={{ paddingTop: 32 }}><OpportunityDetails id={id} basePath="/opportunities" /></div>;
}

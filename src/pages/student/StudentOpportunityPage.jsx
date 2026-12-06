import { useParams } from 'react-router-dom';
import OpportunityDetails from '../../components/jobs/OpportunityDetails';

export default function StudentOpportunityPage() {
  const { id } = useParams();
  return <OpportunityDetails id={id} basePath="/student/opportunities" />;
}

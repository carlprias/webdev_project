import { useParams } from 'react-router-dom';
import OrganizationDetails from '../../components/organizations/OrganizationDetails';

export default function OrganizationDetailPage({ student = false }) {
  const { id } = useParams();
  const body = <OrganizationDetails id={id} basePath={student ? '/student/organizations' : '/organizations'} jobsPath={student ? '/student/opportunities' : '/opportunities'} />;
  return student ? body : <div className="container section" style={{ paddingTop: 32 }}>{body}</div>;
}

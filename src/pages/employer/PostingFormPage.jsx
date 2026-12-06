import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Alert from '../../components/common/Alert';
import { PageLoader } from '../../components/common/Spinner';
import PostingForm from '../../components/jobs/PostingForm';
import { adminService } from '../../services/adminService';
import { postingService } from '../../services/postingService';
import { parseApiError } from '../../utils/errors';

/** One page for "Create posting", "Edit posting" (employers) and "Edit posting" (administrators, `admin` prop). */
export default function PostingFormPage({ admin = false }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const [posting, setPosting] = useState(null);
  const [error, setError] = useState('');
  const editing = !!id;
  const back = admin ? `/admin/postings/${id}` : '/employer/postings';

  useEffect(() => {
    if (!editing) return;
    const load = admin ? adminService.getJob(id) : postingService.get(id);
    load.then((r) => setPosting(r.posting)).catch((e) => setError(parseApiError(e).message));
  }, [id, editing, admin]);

  if (error) return <><Alert type="error">{error}</Alert><Link to={admin ? '/admin/postings' : '/employer/postings'}>Back to postings</Link></>;
  if (editing && !posting) return <PageLoader />;

  const removal = posting && (admin ? posting.removal : posting.removedAt && { reason: posting.removalReason });
  if (removal && !admin) {
    return (
      <>
        <p><Link to="/employer/postings">← Back to postings</Link></p>
        <div className="page-head"><h1>Posting removed</h1></div>
        <Alert type="error">An administrator removed this posting{removal.reason ? `: ${removal.reason}` : ''}. It cannot be edited or reopened. Contact an administrator if you think this was a mistake.</Alert>
      </>
    );
  }

  const submit = async (payload) => {
    const res = editing ? await postingService.update(id, payload) : await postingService.create(payload);
    const notice = payload.publish ? 'Posting published. Students can now find and apply to it.' : editing ? 'Changes saved.' : 'Draft saved. Publish it when it is ready.';
    navigate(admin ? `/admin/postings/${id}` : '/employer/postings', { state: { notice } });
    return res;
  };

  return (
    <>
      <p><Link to={back}>← Back</Link></p>
      <div className="page-head">
        <h1>{editing ? 'Edit posting' : 'Create posting'}</h1>
        <p>{admin ? 'You are editing this posting as an administrator.' : editing ? 'Update the details students see.' : 'Save a draft any time. Publishing requires every required field.'}</p>
      </div>
      {admin && removal && <Alert type="info">This posting is currently removed. Restore it from its detail page to make it visible again.</Alert>}
      <PostingForm posting={posting} submit={submit} lockCategory={!!posting && posting.applicantCount > 0} />
    </>
  );
}

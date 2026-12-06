import { useEffect, useRef, useState } from 'react';
import Alert from '../../components/common/Alert';
import Button from '../../components/common/Button';
import FileReviewModal from '../../components/common/FileReviewModal';
import ConfirmDialog from '../../components/common/ConfirmDialog';
import { PageLoader } from '../../components/common/Spinner';
import TextField from '../../components/forms/TextField';
import { studentService, fileUrls } from '../../services/profileService';
import { checkFile } from '../../utils/applications';
import { parseApiError } from '../../utils/errors';
import { useAuth } from '../../contexts/AuthContext';

const size = (b) => (b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

export default function DocumentsPage() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [profile, setProfile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [label, setLabel] = useState('');
  const [file, setFile] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [toDelete, setToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const input = useRef(null);

  const load = () => Promise.all([studentService.listDocuments(), studentService.getProfile()])
    .then(([documents, result]) => { setData(documents); setProfile(result.profile); })
    .catch((e) => setError(parseApiError(e).message));
  useEffect(() => { load(); }, []);

  const add = async (e) => {
    e.preventDefault();
    const fe = {};
    if (label.trim().length < 2) fe.label = 'Describe the document, for example "Transcript of records".';
    if (!file) fe.file = 'Choose a file.'; else if (checkFile(file)) fe.file = checkFile(file);
    setFieldErrors(fe); setError(''); setNotice('');
    if (Object.keys(fe).length) return;
    setBusy(true);
    try {
      await studentService.addDocument(file, label.trim());
      setNotice('Document added to your library.'); setLabel(''); setFile(null); if (input.current) input.current.value = '';
      await load();
    } catch (err) {
      const p = parseApiError(err);
      setError(p.message); setFieldErrors(p.fieldErrors || {});
    } finally { setBusy(false); }
  };

  const confirmDelete = async () => {
    setDeleting(true);
    try {
      if (toDelete.kind === 'resume') await studentService.deleteResume();
      else {
        const documentId = toDelete.id;
        const linked = (profile?.certifications || []).some((c) => Number(c.certificateDocumentId) === Number(documentId));
        if (linked) await studentService.updateProfile({
          skills: profile.skills, educationalBackground: profile.educationalBackground,
          workExperience: profile.workExperience,
          certifications: profile.certifications.map((c) => Number(c.certificateDocumentId) === Number(documentId) ? { ...c, certificateDocumentId: null } : c),
        });
        await studentService.deleteDocument(documentId);
      }
      setNotice(`"${toDelete.label}" was deleted.`); setToDelete(null); await load();
    }
    catch (err) { setError(parseApiError(err).message); setToDelete(null); }
    finally { setDeleting(false); }
  };

  if (!data && !error) return <PageLoader />;
  return (
    <>
      <div className="page-head"><h1>My documents</h1><p>Keep certificates, letters and transcripts here and attach them to applications in one click. Submitted applications keep their own copy, so deleting a document here never changes an application.</p></div>
      <Alert type="success">{notice}</Alert>
      <Alert type="error">{error}</Alert>

      <section className="dash-section" aria-labelledby="profile-files-h">
        <div className="dash-section-head"><h2 id="profile-files-h">Profile files</h2></div>
        {(() => {
          const certFiles = (profile?.certifications || []).filter((c) => c.certificateDocumentId);
          const hasFiles = profile?.hasResume || certFiles.length;
          return hasFiles ? <div className="card table-card"><div className="table-scroll"><table className="table">
            <thead><tr><th>File</th><th>Type</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {profile?.hasResume && <tr><td><strong>Resume / CV</strong></td><td>Profile resume</td><td className="row-actions">
                <Button variant="secondary" small onClick={() => setPreview({ title: 'Review resume', url: fileUrls.resume(user.id, true), fileName: `resume.${profile.resumeExtension || ''}` })}>Review</Button>
                <a className="btn btn-secondary btn-sm" href={fileUrls.resume(user.id)}>Download</a>
                <Button variant="secondary" small onClick={() => setToDelete({ kind: 'resume', label: 'Resume / CV' })}>Delete</Button>
              </td></tr>}
              {certFiles.map((c) => <tr key={c.certificateDocumentId}><td><strong>{c.name}</strong></td><td>Certificate picture</td><td className="row-actions">
                <Button variant="secondary" small onClick={() => setPreview({ title: `Review ${c.name}`, url: fileUrls.libraryDocument(c.certificateDocumentId, true), fileName: `${c.name}.png` })}>Review</Button>
                <a className="btn btn-secondary btn-sm" href={fileUrls.libraryDocument(c.certificateDocumentId)}>Download</a>
                <Button variant="secondary" small onClick={() => setToDelete({ kind: 'certificate', id: c.certificateDocumentId, label: c.name })}>Delete</Button>
              </td></tr>)}
            </tbody>
          </table></div></div> : <p className="muted">No resume or certificate pictures have been uploaded to your profile.</p>;
        })()}
      </section>

      <form className="card stack" onSubmit={add} noValidate aria-label="Add a document">
        <h2>Add a document</h2>
        <TextField label="What is this document?" value={label} maxLength={100} onChange={(e) => setLabel(e.target.value)} error={fieldErrors.label} hint="This label is shown to employers, so use the name they ask for." />
        <div className={`field${fieldErrors.file ? ' has-error' : ''}`}>
          <span className="label" id="doc-file-l">File</span>
          <div className="upload-row">
            <input id="doc-file" ref={input} className="sr-only" type="file" accept=".pdf,.doc,.docx,.jpg,.jpeg,.png" aria-labelledby="doc-file-l" onChange={(e) => setFile(e.target.files?.[0] || null)} />
            <label htmlFor="doc-file" className="btn btn-secondary btn-sm">Choose file</label>
            <span className="upload-name">{file ? file.name : 'No file chosen'}</span>
          </div>
          {fieldErrors.file ? <p className="field-error">{fieldErrors.file}</p> : <p className="field-hint">PDF, DOC, DOCX, JPG or PNG, up to 5 MB. You can keep up to {data?.limit ?? 20} documents.</p>}
        </div>
        <div><Button type="submit" loading={busy}>Add to library</Button></div>
      </form>

      <section className="dash-section" aria-labelledby="lib-h" style={{ marginTop: 24 }}>
        <div className="dash-section-head"><h2 id="lib-h">Your library</h2><p className="muted">{data?.documents.length ?? 0} of {data?.limit ?? 20}</p></div>
        {data?.documents.length ? (
          <div className="card table-card"><div className="table-scroll"><table className="table">
            <thead><tr><th>Document</th><th>File</th><th>Size</th><th>Added</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>{data.documents.map((d) => (
              <tr key={d.id}>
                <td><strong>{d.label}</strong></td><td>{d.name}</td><td>{size(d.size)}</td><td>{new Date(d.createdAt).toLocaleDateString()}</td>
                <td className="row-actions">
                  <Button variant="secondary" small onClick={() => setPreview({ title: `Review ${d.label}`, url: fileUrls.libraryDocument(d.id, true), fileName: d.name })}>Review</Button>
                  <a className="btn btn-secondary btn-sm" href={fileUrls.libraryDocument(d.id)} aria-label={`Download ${d.label}`}>Download</a>
                  <Button variant="secondary" small onClick={() => setToDelete({ ...d, kind: 'library' })} aria-label={`Delete ${d.label}`}>Delete</Button>
                </td>
              </tr>))}</tbody>
          </table></div></div>
        ) : <div className="empty-state"><p className="muted">Your library is empty. Add your first document above.</p></div>}
      </section>

      {toDelete && (
        <ConfirmDialog title="Delete this file?" danger confirmLabel="Delete" busy={deleting} onConfirm={confirmDelete} onCancel={() => setToDelete(null)}>
          <p>"{toDelete.label}" will be removed from your profile and document library. Applications you already submitted keep their copy.</p>
        </ConfirmDialog>
      )}
      {preview && <FileReviewModal title={preview.title} url={preview.url} fileName={preview.fileName} onClose={() => setPreview(null)} />}
    </>
  );
}

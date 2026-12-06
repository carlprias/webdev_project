import { fileUrls } from '../../services/profileService';

/** Downloads go through authenticated endpoints; the server decides who may open each file. */
export default function DocumentList({ application, onDeleteSelfie }) {
  return (
    <ul className="doc-list">
      {application.hasResume && (
        <li><span>Resume</span><a className="btn btn-secondary btn-sm" href={fileUrls.applicationResume(application.id)}>Download</a></li>
      )}
      {application.documents.map((d) => (
        <li key={d.id}>
          <span>{d.type}<span className="muted"> · {d.name}</span>{d.type === 'Applicant selfie' && <img className="application-selfie-thumb" src={fileUrls.applicationDocument(application.id, d.id, true)} alt="Selfie submitted with this application" />}</span>
          <a className="btn btn-secondary btn-sm" href={fileUrls.applicationDocument(application.id, d.id)}>Download</a>
          {d.type === 'Applicant selfie' && onDeleteSelfie && <button className="btn btn-ghost btn-sm" type="button" onClick={() => onDeleteSelfie(d.id)}>Delete selfie</button>}
        </li>
      ))}
      {!application.hasResume && !application.documents.length && <li className="muted">No documents were attached.</li>}
    </ul>
  );
}

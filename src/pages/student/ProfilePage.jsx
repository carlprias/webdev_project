import { useEffect, useState } from 'react';
import Alert from '../../components/common/Alert';
import Avatar from '../../components/common/Avatar';
import Button from '../../components/common/Button';
import ConfirmDialog from '../../components/common/ConfirmDialog';
import FileReviewModal from '../../components/common/FileReviewModal';
import { PageLoader } from '../../components/common/Spinner';
import FileUploadField from '../../components/forms/FileUploadField';
import PersonalInfoForm from '../../components/forms/PersonalInfoForm';
import RepeatableSection from '../../components/forms/RepeatableSection';
import TagInput from '../../components/forms/TagInput';
import { useAuth } from '../../contexts/AuthContext';
import { accountService, fileUrls, studentService } from '../../services/profileService';
import { parseApiError } from '../../utils/errors';

const EDU_FIELDS = [
  { name: 'institution', label: 'School or institution', required: true, span2: true },
  { name: 'degree', label: 'Degree or level' },
  { name: 'fieldOfStudy', label: 'Field of study' },
  { name: 'startYear', label: 'Start year', type: 'number', min: 1950, max: 2100 },
  { name: 'endYear', label: 'End year (or expected)', type: 'number', min: 1950, max: 2100 },
];
const EXP_FIELDS = [
  { name: 'company', label: 'Company or office', required: true },
  { name: 'position', label: 'Position', required: true },
  { name: 'startDate', label: 'Start date', type: 'date' },
  { name: 'endDate', label: 'End date', type: 'date', disabledWhen: (i) => i.current },
  { name: 'current', label: 'I currently work here', type: 'checkbox' },
  { name: 'description', label: 'What you did', type: 'textarea', span2: true, maxLength: 1000 },
];
const CERT_FIELDS = [
  { name: 'name', label: 'Certification or achievement', required: true, span2: true },
  { name: 'issuer', label: 'Issued by' },
  { name: 'yearIssued', label: 'Year', type: 'number', min: 1950, max: 2100 },
];

export default function StudentProfilePage() {
  const { user, setUser } = useAuth();
  const [profile, setProfile] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saved, setSaved] = useState('');
  const [saving, setSaving] = useState(false);
  const [photoVersion, setPhotoVersion] = useState(Date.now());
  const [reviewResume, setReviewResume] = useState(false);
  const [confirmResumeDelete, setConfirmResumeDelete] = useState(false);
  const [deletingResume, setDeletingResume] = useState(false);
  const [confirmProfileSave, setConfirmProfileSave] = useState(false);

  useEffect(() => {
    studentService.getProfile().then((r) => setProfile(r.profile)).catch((e) => setLoadError(parseApiError(e).message));
  }, []);

  if (loadError) return <Alert type="error">{loadError}</Alert>;
  if (!profile) return <PageLoader />;

  const set = (field) => (value) => { setProfile((p) => ({ ...p, [field]: value })); setSaved(''); };
  const fullName = `${user.firstName} ${user.lastName}`;

  const deleteResume = async () => {
    setDeletingResume(true);
    try {
      const r = await studentService.deleteResume();
      setProfile(r.profile);
      setConfirmResumeDelete(false);
      setSaved(r.message || 'Resume deleted.');
    } catch (e) { setFormError(parseApiError(e).message); }
    finally { setDeletingResume(false); }
  };

  const save = async (e, confirmed = false) => {
    e?.preventDefault();
    if (!confirmed) { setConfirmProfileSave(true); return; }
    setSaving(true);
    setFormError('');
    setSaved('');
    setErrors({});
    try {
      const res = await studentService.updateProfile({
        skills: profile.skills,
        educationalBackground: profile.educationalBackground,
        workExperience: profile.workExperience,
        certifications: profile.certifications,
      });
      setProfile(res.profile);
      setSaved('Profile saved.');
    } catch (err) {
      const parsed = parseApiError(err);
      setFormError(parsed.message);
      setErrors(parsed.fieldErrors);
    } finally {
      setSaving(false);
      setConfirmProfileSave(false);
    }
  };

  return (
    <>
      <div className="page-head"><h1>My profile</h1><p>Employers see the parts of your profile relevant to recruitment when you apply.</p></div>

      <section className="card profile-header">
        <button type="button" className="profile-photo-button" onClick={() => document.getElementById('profile-photo-picker')?.click()} aria-label="Choose a profile photo">
          <Avatar src={profile.hasPhoto ? fileUrls.photo(user.id, photoVersion) : null} name={fullName} size={88} />
        </button>
        <div className="profile-header-body">
          <h2>{fullName}</h2>
          <p className="muted">{user.email}</p>
          <FileUploadField
            inputId="profile-photo-picker"
            cropImage
            label="Profile photo"
            accept=".jpg,.jpeg,.png,.webp" extensions={['.jpg', '.jpeg', '.png', '.webp']} maxMB={2}
            hint="JPG, PNG or WebP, up to 2 MB."
            uploadLabel="Upload photo"
            onUpload={async (file) => { const r = await studentService.uploadPhoto(file); setProfile(r.profile); setPhotoVersion(Date.now()); return r.message; }}
          />
        </div>
      </section>

      <section className="card section-card" aria-labelledby="personal-h">
        <h2 id="personal-h">Personal and contact information</h2>
        <PersonalInfoForm
          initial={user}
          submit={accountService.updateProfile}
          onSaved={(res) => setUser(res.user)}
        />
      </section>

      <section className="card section-card" aria-labelledby="resume-h">
        <h2 id="resume-h">Resume / CV</h2>
        {profile.hasResume ? (
          <p>A resume is on file. <button type="button" className="link-button" onClick={() => setReviewResume(true)}>Review</button> · <a href={fileUrls.resume(user.id)}>Download</a> · <button type="button" className="link-button danger-link" onClick={() => setConfirmResumeDelete(true)}>Delete</button></p>
        ) : (
          <p className="muted">No resume uploaded yet. You will need one to apply for openings.</p>
        )}
        <FileUploadField
          label={profile.hasResume ? 'Replace resume' : 'Upload resume'}
          allowReviewSelected
          accept=".pdf,.doc,.docx" extensions={['.pdf', '.doc', '.docx']} maxMB={5}
          hint="PDF, DOC or DOCX, up to 5 MB. Only you, administrators and employers you apply to can open it."
          uploadLabel="Upload resume"
          onUpload={async (file) => { const r = await studentService.uploadResume(file); setProfile(r.profile); return r.message; }}
        />
      </section>

      <form onSubmit={save} noValidate>
        <section className="card section-card">
          <h2>Education, skills and experience</h2>
          <Alert type="error">{formError}</Alert>
          <Alert type="success">{saved}</Alert>

          <RepeatableSection
            title="Educational background" prefix="educationalBackground" items={profile.educationalBackground}
            onChange={set('educationalBackground')} fields={EDU_FIELDS} max={10} errors={errors}
            listError={errors.educationalBackground}
            emptyItem={{ institution: '', degree: '', fieldOfStudy: '', startYear: '', endYear: '' }}
            addLabel="Add education" emptyText="Add your school, degree and years attended."
            itemTitle={(it, i) => it.institution || `Education ${i + 1}`}
          />
          <TagInput label="Skills and competencies" value={profile.skills} onChange={set('skills')} error={errors.skills} hint="Press Enter or comma after each skill. Used to match you with openings." />
          <RepeatableSection
            title="Work experience" prefix="workExperience" items={profile.workExperience}
            onChange={set('workExperience')} fields={EXP_FIELDS} max={15} errors={errors}
            listError={errors.workExperience}
            emptyItem={{ company: '', position: '', startDate: '', endDate: '', current: false, description: '' }}
            addLabel="Add experience" emptyText="Optional. Add internships, part-time jobs or campus roles."
            itemTitle={(it, i) => (it.position && it.company ? `${it.position}, ${it.company}` : `Experience ${i + 1}`)}
          />
          <RepeatableSection
            title="Certifications and achievements" prefix="certifications" items={profile.certifications}
            onChange={set('certifications')} fields={CERT_FIELDS} max={15} errors={errors}
            listError={errors.certifications}
            emptyItem={{ name: '', issuer: '', yearIssued: '' }}
            addLabel="Add certification" emptyText="Optional. Add certificates, awards or honors."
            itemTitle={(it, i) => it.name || `Certification ${i + 1}`}
            renderItemExtra={(item, i, setField) => <CertificatePicture item={item} index={i} setField={setField} />}
          />
          <div className="form-actions" style={{ maxWidth: 240 }}>
            <Button type="submit" loading={saving}>Save profile</Button>
          </div>
        </section>
      </form>
      {reviewResume && <FileReviewModal title="Review current resume" url={fileUrls.resume(user.id, true)} fileName={`resume.${profile.resumeExtension || ''}`} onClose={() => setReviewResume(false)} />}
      {confirmProfileSave && (
        <ConfirmDialog title="Save profile" confirmLabel="Save profile" busy={saving} onCancel={() => setConfirmProfileSave(false)} onConfirm={() => save(null, true)}>
          <p>Save the changes to your profile?</p>
        </ConfirmDialog>
      )}
      {confirmResumeDelete && <ConfirmDialog title="Delete your resume?" danger confirmLabel="Delete resume" busy={deletingResume} onConfirm={deleteResume} onCancel={() => setConfirmResumeDelete(false)}>
        <p>This removes the resume from your profile. You can upload another one later.</p>
      </ConfirmDialog>}
    </>
  );
}

function CertificatePicture({ item, index, setField }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reviewing, setReviewing] = useState(false);
  const upload = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setError('');
    if (!item.name.trim()) { setError('Enter the certification name before uploading its picture.'); event.target.value = ''; return; }
    if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 5 * 1024 * 1024) {
      setError('Choose a JPG, PNG or WebP picture up to 5 MB.'); event.target.value = ''; return;
    }
    setBusy(true);
    try {
      const r = await studentService.addDocument(file, `Certificate - ${item.name}`);
      setField('certificateDocumentId', r.document.id);
    } catch (e) { setError(parseApiError(e).message); }
    finally { setBusy(false); event.target.value = ''; }
  };
  return <div className="field certificate-picture">
    <span className="label">Certificate picture</span>
    <div className="upload-row">
      <label className="btn btn-secondary btn-sm" htmlFor={`certificate-picture-${index}`}>{busy ? 'Uploading…' : 'Upload picture'}</label>
      <input id={`certificate-picture-${index}`} className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" onChange={upload} disabled={busy} />
      {item.certificateDocumentId
        ? <button type="button" className="link-button" onClick={() => setReviewing(true)}>Review uploaded certificate</button>
        : <span className="upload-name">No picture uploaded</span>}
    </div>
    {error && <p className="field-error">{error}</p>}
    <p className="field-hint">JPG, PNG or WebP, up to 5 MB.</p>
    {reviewing && <FileReviewModal title={`Review ${item.name}`} url={fileUrls.libraryDocument(item.certificateDocumentId, true)} fileName={`${item.name}.png`} onClose={() => setReviewing(false)} />}
  </div>;
}

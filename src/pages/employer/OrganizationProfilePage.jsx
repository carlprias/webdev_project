import { useEffect, useState } from 'react';
import Alert from '../../components/common/Alert';
import Avatar from '../../components/common/Avatar';
import Button from '../../components/common/Button';
import ConfirmDialog from '../../components/common/ConfirmDialog';
import { PageLoader } from '../../components/common/Spinner';
import FileUploadField from '../../components/forms/FileUploadField';
import TextField from '../../components/forms/TextField';
import { useAuth } from '../../contexts/AuthContext';
import { employerService, fileUrls } from '../../services/profileService';
import { parseApiError } from '../../utils/errors';

export default function OrganizationProfilePage() {
  const { user } = useAuth();
  const [profile, setProfile] = useState(null);
  const [form, setForm] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saved, setSaved] = useState('');
  const [saving, setSaving] = useState(false);
  const [logoVersion, setLogoVersion] = useState(Date.now());
  const [confirmSave, setConfirmSave] = useState(false);

  const toForm = (p) => ({
    organizationName: p.organizationName || '', organizationDescription: p.organizationDescription || '',
    organizationAddress: p.organizationAddress || '', contactPerson: p.contactPerson || '',
    businessEmail: p.businessEmail || '', businessPhone: p.businessPhone || '',
    industry: p.industry || '', website: p.website || '',
  });

  useEffect(() => {
    employerService.getProfile()
      .then((r) => { setProfile(r.profile); setForm(toForm(r.profile)); })
      .catch((e) => setLoadError(parseApiError(e).message));
  }, []);

  if (loadError) return <Alert type="error">{loadError}</Alert>;
  if (!profile) return <PageLoader />;

  const update = (name) => (e) => { setForm((f) => ({ ...f, [name]: e.target.value })); setSaved(''); setErrors((er) => ({ ...er, [name]: undefined })); };

  const save = async (e, confirmed = false) => {
    e?.preventDefault();
    setFormError('');
    setSaved('');
    if (!form.organizationName.trim()) { setErrors({ organizationName: 'Organization name is required.' }); return; }
    if (!confirmed) { setConfirmSave(true); return; }
    setSaving(true);
    try {
      const res = await employerService.updateProfile(form);
      setProfile(res.profile);
      setForm(toForm(res.profile));
      setErrors({});
      setSaved(res.message);
    } catch (err) {
      const parsed = parseApiError(err);
      setFormError(parsed.message);
      setErrors(parsed.fieldErrors);
    } finally {
      setSaving(false);
      setConfirmSave(false);
    }
  };

  return (
    <>
      <div className="page-head"><h1>Organization profile</h1><p>Students see this information on your postings.</p></div>

      <section className="card profile-header">
        <Avatar src={profile.hasLogo ? fileUrls.logo(user.id, logoVersion) : null} name={profile.organizationName} size={88} square />
        <div className="profile-header-body">
          <h2>{profile.organizationName}</h2>
          <FileUploadField
            label="Organization logo"
            accept=".jpg,.jpeg,.png,.webp" extensions={['.jpg', '.jpeg', '.png', '.webp']} maxMB={2}
            hint="JPG, PNG or WebP, up to 2 MB."
            uploadLabel="Upload logo"
            onUpload={async (file) => { const r = await employerService.uploadLogo(file); setProfile(r.profile); setLogoVersion(Date.now()); return r.message; }}
          />
        </div>
      </section>

      <section className="card section-card">
        <h2>Organization details</h2>
        <Alert type="error">{formError}</Alert>
        <Alert type="success">{saved}</Alert>
        <form onSubmit={save} noValidate>
          <div className="form-grid">
            <TextField className="span-2" label="Organization or office name" value={form.organizationName} onChange={update('organizationName')} error={errors.organizationName} />
            <div className="field span-2">
              <label htmlFor="org-desc">Description <span className="optional">(optional)</span></label>
              <textarea id="org-desc" className="input textarea" rows={5} maxLength={3000} value={form.organizationDescription} onChange={update('organizationDescription')} />
              {errors.organizationDescription && <p className="field-error">{errors.organizationDescription}</p>}
            </div>
            <TextField className="span-2" label="Address" optional value={form.organizationAddress} onChange={update('organizationAddress')} error={errors.organizationAddress} />
            <TextField label="Contact person" optional value={form.contactPerson} onChange={update('contactPerson')} error={errors.contactPerson} />
            <TextField label="Business email" type="email" optional value={form.businessEmail} onChange={update('businessEmail')} error={errors.businessEmail} />
            <TextField label="Business phone" type="tel" optional value={form.businessPhone} onChange={update('businessPhone')} error={errors.businessPhone} />
            <TextField label="Industry" optional value={form.industry} onChange={update('industry')} error={errors.industry} />
            <TextField label="Business website" type="url" optional value={form.website} onChange={update('website')} error={errors.website} />
            <div className="field">
              <span className="label">Student account contact</span>
              <p style={{ margin: 0 }}>{user.email}<br />{user.contactNumber}</p>
              <p className="field-hint">Your student account contact information stays unchanged.</p>
            </div>
          </div>
          <div className="form-actions" style={{ maxWidth: 240 }}>
            <Button type="submit" loading={saving}>Save organization</Button>
          </div>
        </form>
      </section>
      {confirmSave && (
        <ConfirmDialog title="Save organization" confirmLabel="Save organization" busy={saving} onCancel={() => setConfirmSave(false)} onConfirm={() => save(null, true)}>
          <p>Save the changes to your organization profile?</p>
        </ConfirmDialog>
      )}
    </>
  );
}

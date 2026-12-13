import { useEffect, useState } from 'react';
import Alert from '../../components/common/Alert';
import Avatar from '../../components/common/Avatar';
import Button from '../../components/common/Button';
import ConfirmDialog from '../../components/common/ConfirmDialog';
import { PageLoader } from '../../components/common/Spinner';
import FileUploadField from '../../components/forms/FileUploadField';
import SelectField from '../../components/forms/SelectField';
import TextField from '../../components/forms/TextField';
import { useAuth } from '../../contexts/AuthContext';
import { employerService, fileUrls } from '../../services/profileService';
import { parseApiError } from '../../utils/errors';
import { listBarangays, listCities, listProvinces } from '../../services/philippineLocationService';

const addressParts = (address = '') => String(address || '').split(',').map((part) => part.trim()).filter(Boolean);
const trimLastAddressPart = (address) => addressParts(address).slice(0, -1).join(', ');

export default function OrganizationProfilePage() {
  const { user } = useAuth();
  const [profile, setProfile] = useState(null);
  const [form, setForm] = useState(null);
  const [provinces, setProvinces] = useState([]);
  const [cities, setCities] = useState([]);
  const [barangays, setBarangays] = useState([]);
  const [provinceCode, setProvinceCode] = useState('');
  const [cityCode, setCityCode] = useState('');
  const [provinceLoading, setProvinceLoading] = useState(true);
  const [cityLoading, setCityLoading] = useState(false);
  const [barangayLoading, setBarangayLoading] = useState(false);
  const [locationError, setLocationError] = useState('');
  const [locationRetry, setLocationRetry] = useState(0);
  const [loadError, setLoadError] = useState('');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saved, setSaved] = useState('');
  const [saving, setSaving] = useState(false);
  const [logoVersion, setLogoVersion] = useState(Date.now());
  const [confirmSave, setConfirmSave] = useState(false);

  const toForm = (p) => {
    const parts = addressParts(p.organizationAddress);
    const hasCityAndProvince = parts.length >= 2;
    return {
      organizationName: p.organizationName || '',
      organizationDescription: p.organizationDescription || '',
      addressLine: hasCityAndProvince ? parts.slice(0, -2).join(', ') : p.organizationAddress || '',
      barangay: '',
      city: hasCityAndProvince ? parts[parts.length - 2] : '',
      province: hasCityAndProvince ? parts[parts.length - 1] : '',
      contactPerson: p.contactPerson || '',
      businessEmail: p.businessEmail || '',
      businessPhone: p.businessPhone || '',
      industry: p.industry || '',
      website: p.website || '',
    };
  };

  useEffect(() => {
    employerService.getProfile()
      .then((r) => { setProfile(r.profile); setForm(toForm(r.profile)); })
      .catch((e) => setLoadError(parseApiError(e).message));
  }, []);

  useEffect(() => {
    if (!profile) return undefined;
    const controller = new AbortController();
    setProvinceLoading(true);
    setLocationError('');
    listProvinces(controller.signal)
      .then((items) => {
        setProvinces(items);
        const provinceName = form?.province ?? toForm(profile).province;
        const match = items.find((item) => item.name.toLowerCase() === provinceName.toLowerCase());
        if (match) {
          setProvinceCode(match.code);
          setForm((current) => ({ ...current, province: match.name }));
        }
      })
      .catch((error) => { if (error.name !== 'AbortError') setLocationError('Location options could not be loaded. Check your connection and retry.'); })
      .finally(() => { if (!controller.signal.aborted) setProvinceLoading(false); });
    return () => controller.abort();
  }, [profile?.organizationAddress, locationRetry]);

  const selectedProvince = provinces.find((item) => item.code === provinceCode);
  useEffect(() => {
    if (!selectedProvince) {
      setCities([]);
      setCityCode('');
      setCityLoading(false);
      return undefined;
    }
    const controller = new AbortController();
    setCityLoading(true);
    setLocationError('');
    listCities(selectedProvince, controller.signal)
      .then((items) => {
        setCities(items);
        const match = items.find((item) => item.name.toLowerCase() === (form?.city || '').toLowerCase());
        if (match) {
          setCityCode(match.code);
          setForm((current) => ({ ...current, city: match.name }));
        }
      })
      .catch((error) => { if (error.name !== 'AbortError') setLocationError('Location options could not be loaded. Check your connection and retry.'); })
      .finally(() => { if (!controller.signal.aborted) setCityLoading(false); });
    return () => controller.abort();
  }, [selectedProvince?.code, selectedProvince?.parentType, locationRetry]);

  useEffect(() => {
    if (!cityCode) {
      setBarangays([]);
      setBarangayLoading(false);
      return undefined;
    }
    const controller = new AbortController();
    setBarangayLoading(true);
    setLocationError('');
    listBarangays(cityCode, controller.signal)
      .then((items) => {
        setBarangays(items);
        const parts = addressParts(form?.addressLine);
        const match = items.find((item) => item.name.toLowerCase() === (parts[parts.length - 1] || '').toLowerCase());
        if (match) {
          setForm((current) => ({ ...current, barangay: match.name, addressLine: trimLastAddressPart(current.addressLine) }));
        }
      })
      .catch((error) => { if (error.name !== 'AbortError') setLocationError('Location options could not be loaded. Check your connection and retry.'); })
      .finally(() => { if (!controller.signal.aborted) setBarangayLoading(false); });
    return () => controller.abort();
  }, [cityCode, profile?.organizationAddress, locationRetry]);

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
      const { addressLine, barangay, city, province, ...details } = form;
      const organizationAddress = [addressLine, barangay, city, province].map((part) => part.trim()).filter(Boolean).join(', ');
      const res = await employerService.updateProfile({ ...details, organizationAddress });
      setProfile(res.profile);
      setForm(toForm(res.profile));
      setErrors({});
      setSaved(res.message);
    } catch (err) {
      const parsed = parseApiError(err);
      setFormError(parsed.message);
      setErrors({ ...parsed.fieldErrors, addressLine: parsed.fieldErrors.organizationAddress });
    } finally {
      setSaving(false);
      setConfirmSave(false);
    }
  };

  const selectProvince = (event) => {
    const selected = provinces.find((item) => item.code === event.target.value);
    setProvinceCode(selected?.code || '');
    setCityCode('');
    setForm((current) => ({ ...current, province: selected?.name || '', city: '', barangay: '' }));
    setErrors((current) => ({ ...current, province: undefined, city: undefined, barangay: undefined }));
  };

  const selectCity = (event) => {
    const selected = cities.find((item) => item.code === event.target.value);
    setCityCode(selected?.code || '');
    setForm((current) => ({ ...current, city: selected?.name || '', barangay: '' }));
    setErrors((current) => ({ ...current, city: undefined, barangay: undefined }));
  };

  const selectBarangay = (event) => {
    const selected = barangays.find((item) => item.code === event.target.value);
    setForm((current) => ({ ...current, barangay: selected?.name || '' }));
    if (errors.barangay) setErrors((current) => ({ ...current, barangay: undefined }));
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
          {locationError && (
            <>
              <Alert type="error">{locationError}</Alert>
              <Button type="button" variant="secondary" small onClick={() => setLocationRetry((retry) => retry + 1)}>Retry location options</Button>
            </>
          )}
          <div className="form-grid">
            <TextField className="span-2" label="Organization or office name" value={form.organizationName} onChange={update('organizationName')} error={errors.organizationName} />
            <div className="field span-2">
              <label htmlFor="org-desc">Description <span className="optional">(optional)</span></label>
              <textarea id="org-desc" className="input textarea" rows={5} maxLength={3000} value={form.organizationDescription} onChange={update('organizationDescription')} />
              {errors.organizationDescription && <p className="field-error">{errors.organizationDescription}</p>}
            </div>
            <TextField className="span-2" label="Street/building address" optional value={form.addressLine} onChange={update('addressLine')} error={errors.addressLine} />
            <SelectField label="Province" options={provinces.map(({ code, name }) => ({ value: code, label: name }))} value={provinceCode} onChange={selectProvince} error={errors.province} disabled={provinceLoading} />
            <SelectField label="City/Municipality" options={cities.map(({ code, name }) => ({ value: code, label: name }))} value={cityCode} onChange={selectCity} error={errors.city} disabled={!provinceCode || cityLoading} placeholder={provinceCode ? 'Select…' : 'Select province first'} />
            <SelectField label="Barangay" options={barangays.map(({ code, name }) => ({ value: code, label: name }))} value={barangays.find((item) => item.name === form.barangay)?.code || ''} onChange={selectBarangay} error={errors.barangay} disabled={!cityCode || barangayLoading} placeholder={cityCode ? 'Select…' : 'Select city/municipality first'} />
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

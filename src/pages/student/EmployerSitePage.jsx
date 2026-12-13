import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Alert from '../../components/common/Alert';
import Button from '../../components/common/Button';
import Icon from '../../components/common/Icon';
import { PageLoader } from '../../components/common/Spinner';
import SelectField from '../../components/forms/SelectField';
import TextField from '../../components/forms/TextField';
import { useAuth } from '../../contexts/AuthContext';
import { authService } from '../../services/authService';
import { employerApplicationService } from '../../services/profileService';
import { listCities, listProvinces } from '../../services/philippineLocationService';
import { parseApiError } from '../../utils/errors';

const initial = { organizationName: '', contactPerson: '', businessEmail: '', businessPhone: '', province: '', city: '', streetAddress: '', industry: '', organizationDescription: '', website: '' };
const fields = [
  ['organizationName', 'Company or business name', 'text'], ['contactPerson', 'Employer full name', 'text'],
  ['businessEmail', 'Business email address', 'email'], ['businessPhone', 'Contact number', 'tel'],
  ['industry', 'Business industry or category', 'text'],
];

export default function EmployerSitePage({ register = false }) {
  const { user, setUser } = useAuth();
  const navigate = useNavigate();
  const [application, setApplication] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [form, setForm] = useState({ ...initial, contactPerson: `${user.firstName} ${user.lastName}`, businessEmail: user.email, businessPhone: user.contactNumber || '' });
  const [logo, setLogo] = useState(null);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [provinces, setProvinces] = useState([]);
  const [cities, setCities] = useState([]);
  const [provinceCode, setProvinceCode] = useState('');
  const [cityCode, setCityCode] = useState('');
  const [provinceLoading, setProvinceLoading] = useState(true);
  const [cityLoading, setCityLoading] = useState(false);
  const [locationError, setLocationError] = useState('');
  const [locationRetry, setLocationRetry] = useState(0);

  useEffect(() => {
    employerApplicationService.mine()
      .then(async (result) => {
        setApplication(result.application);
        if (result.application?.status === 'approved') {
          const session = await authService.me();
          setUser(session.user);
        }
      })
      .catch((error) => setLoadError(parseApiError(error).message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!register) return undefined;
    const controller = new AbortController();
    setProvinceLoading(true);
    setLocationError('');
    listProvinces(controller.signal)
      .then(setProvinces)
      .catch((error) => { if (error.name !== 'AbortError') setLocationError('Location options could not be loaded. Check your connection and retry.'); })
      .finally(() => { if (!controller.signal.aborted) setProvinceLoading(false); });
    return () => controller.abort();
  }, [locationRetry, register]);

  const selectedProvince = provinces.find((item) => item.code === provinceCode);
  useEffect(() => {
    if (!selectedProvince) {
      setCities([]);
      setCityLoading(false);
      return undefined;
    }
    const controller = new AbortController();
    setCityLoading(true);
    setLocationError('');
    listCities(selectedProvince, controller.signal)
      .then(setCities)
      .catch((error) => { if (error.name !== 'AbortError') setLocationError('Location options could not be loaded. Check your connection and retry.'); })
      .finally(() => { if (!controller.signal.aborted) setCityLoading(false); });
    return () => controller.abort();
  }, [selectedProvince?.code, selectedProvince?.parentType, locationRetry]);

  if (loading) return <PageLoader />;
  if (loadError) return <Alert type="error">{loadError}</Alert>;

  const update = (field) => (event) => {
    setForm((current) => ({ ...current, [field]: event.target.value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  };
  const selectProvince = (event) => {
    const selected = provinces.find((item) => item.code === event.target.value);
    setProvinceCode(selected?.code || '');
    setCityCode('');
    setForm((current) => ({ ...current, province: selected?.name || '', city: '' }));
    setErrors((current) => ({ ...current, province: undefined, city: undefined }));
  };
  const selectCity = (event) => {
    const selected = cities.find((item) => item.code === event.target.value);
    setCityCode(selected?.code || '');
    setForm((current) => ({ ...current, city: selected?.name || '' }));
    setErrors((current) => ({ ...current, city: undefined }));
  };
  const submit = async (event) => {
    event.preventDefault();
    const next = {};
    for (const [name, label] of fields) if (!form[name].trim()) next[name] = `${label} is required.`;
    if (!form.province) next.province = 'Province is required.';
    if (!form.city) next.city = 'City/Municipality is required.';
    if (!form.streetAddress.trim()) next.streetAddress = 'Building/Unit, Street is required.';
    if (!form.organizationDescription.trim()) next.organizationDescription = 'Company description is required.';
    if (form.businessEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.businessEmail)) next.businessEmail = 'Enter a valid business email address.';
    setErrors(next);
    setFormError('');
    if (Object.keys(next).length) return;
    setSaving(true);
    try {
      const result = await employerApplicationService.submit({
        ...form,
        organizationAddress: [form.streetAddress, form.city, form.province].join(', '),
      }, logo);
      setApplication(result.application);
      navigate('/student/employer-site', { replace: true });
    } catch (error) {
      const parsed = parseApiError(error);
      setFormError(parsed.message);
      setErrors(parsed.fieldErrors);
    } finally {
      setSaving(false);
    }
  };

  if (application?.status === 'approved') {
    return <section className="employer-site-hero"><span className="employer-site-icon"><Icon name="building" size={28} /></span><span className="employer-app-status approved">Approved employer</span><h1>Your employer portal is ready</h1><p>Your account is now an employer account. You can manage postings and still apply to other organizations’ opportunities.</p><Link className="btn btn-primary" to="/employer/dashboard">Open Employer Dashboard</Link></section>;
  }
  if (application?.status === 'pending') {
    return <section className="employer-site-hero"><span className="employer-site-icon"><Icon name="building" size={28} /></span><span className="employer-app-status pending">Pending verification</span><h1>Application submitted</h1><p>We received your application for <strong>{application.organizationName}</strong>. An administrator will review the company details. Your student opportunities and applications remain available while you wait.</p><Link to="/student/opportunities">Browse opportunities</Link></section>;
  }
  if (application?.status === 'rejected' && !register) {
    return <section className="employer-site-hero"><span className="employer-site-icon"><Icon name="building" size={28} /></span><span className="employer-app-status rejected">Application needs changes</span><h1>Update your employer application</h1><p>Your previous application was not approved yet. {application.reviewNote ? `Reviewer note: ${application.reviewNote}` : 'Update the company details and submit them again for verification.'}</p><Link className="btn btn-primary" to="/student/employer-site/register">Update and resubmit</Link></section>;
  }

  if (register) return (
    <>
      <div className="page-head"><Link to="/student/employer-site">← Employer Site</Link><h1>Register as an employer</h1><p>Apply using your existing student account. Employer access begins after verification.</p></div>
      <section className="card section-card employer-form-card">
        <Alert type="error">{formError}</Alert>
        {locationError && (
          <>
            <Alert type="error">{locationError}</Alert>
            <Button type="button" variant="secondary" small onClick={() => setLocationRetry((retry) => retry + 1)}>Retry location options</Button>
          </>
        )}
        <form onSubmit={submit} noValidate>
          <div className="form-grid">
            {fields.slice(0, 4).map(([name, label, type]) => <TextField key={name} label={label} type={type} value={form[name]} onChange={update(name)} error={errors[name]} autoComplete={type === 'email' ? 'email' : undefined} />)}
            <SelectField label="Province" options={provinces.map(({ code, name }) => ({ value: code, label: name }))} value={provinceCode} onChange={selectProvince} error={errors.province} disabled={provinceLoading} />
            <SelectField label="City/Municipality" options={cities.map(({ code, name }) => ({ value: code, label: name }))} value={cityCode} onChange={selectCity} error={errors.city} disabled={!provinceCode || cityLoading} placeholder={provinceCode ? 'Select…' : 'Select province first'} />
            <TextField label="Building/Unit, Street" autoComplete="street-address" value={form.streetAddress} onChange={update('streetAddress')} error={errors.streetAddress} />
            {fields.slice(4).map(([name, label, type]) => <TextField key={name} label={label} type={type} value={form[name]} onChange={update(name)} error={errors[name]} autoComplete={type === 'email' ? 'email' : undefined} />)}
            <div className="field">
              <label htmlFor="employer-website">Business website <span className="optional">(optional)</span></label>
              <div className="input-wrap"><input id="employer-website" className="input" type="url" value={form.website} onChange={update('website')} aria-invalid={!!errors.website} /></div>
              {errors.website && <p className="field-error">{errors.website}</p>}
            </div>
            <div className="field">
              <label htmlFor="employer-logo">Company logo <span className="optional">(optional)</span></label>
              <div className="input-wrap"><input id="employer-logo" className="input" type="file" accept=".jpg,.jpeg,.png,.webp" onChange={(event) => setLogo(event.target.files?.[0] || null)} /></div>
              <p className="field-hint">JPG, PNG or WebP, up to 2 MB.</p>
            </div>
            <div className="field span-2">
              <label htmlFor="employer-description">Company description</label>
              <textarea id="employer-description" className="input textarea" rows={5} maxLength={3000} value={form.organizationDescription} onChange={update('organizationDescription')} aria-invalid={!!errors.organizationDescription} />
              {errors.organizationDescription && <p className="field-error">{errors.organizationDescription}</p>}
            </div>
          </div>
          <p className="employer-privacy-note">Your student account remains the same. Your employer application is reviewed by a campus administrator before employer tools become available.</p>
          <div className="form-actions"><Button type="submit" loading={saving}>Submit for verification</Button></div>
        </form>
      </section>
    </>
  );

  return (
    <section className="employer-site-hero">
      <span className="employer-site-icon"><Icon name="building" size={28} /></span>
      <span className="employer-site-eyebrow">For campus employers</span>
      <h1>Hire the next generation of talent</h1>
      <p>Use the same account to represent your company, publish internships and jobs, and review student applications. Employer access is enabled after your organization is verified.</p>
      <div className="employer-benefits">
        <div><Icon name="plus" /><strong>Post jobs and internships</strong><span>Reach students across the campus community.</span></div>
        <div><Icon name="users" /><strong>Review applicants</strong><span>Keep applications and hiring decisions organized.</span></div>
        <div><Icon name="check" /><strong>One account, two dashboards</strong><span>Keep your existing student profile and switch workspaces.</span></div>
      </div>
      <Link className="btn btn-primary btn-lg" to="/student/employer-site/register">Register as an Employer</Link>
      <p className="employer-privacy-note">Already applied? This page will show your verification status.</p>
    </section>
  );
}

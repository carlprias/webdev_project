import { useEffect, useState } from 'react';
import Alert from '../common/Alert';
import Button from '../common/Button';
import ConfirmDialog from '../common/ConfirmDialog';
import { listCities, listProvinces } from '../../services/philippineLocationService';
import SelectField from '../forms/SelectField';
import TagInput from '../forms/TagInput';
import TextAreaField from '../forms/TextAreaField';
import TextField from '../forms/TextField';
import { parseApiError } from '../../utils/errors';
import { ARRANGEMENT_LABELS, EMPLOYMENT_LABELS } from '../../utils/format';
import { localToday, validatePostingForm } from '../../utils/validation';

const opts = (labels, keys) => keys.map((k) => ({ value: k, label: labels[k] }));
const EMPLOYMENT_BY_TYPE = { internship: ['internship'], job: ['full_time', 'part_time', 'temporary'] };
const TYPE_OPTIONS = [{ value: 'job', label: 'Job' }, { value: 'internship', label: 'Internship' }];

export const emptyPosting = () => ({
  title: '', opportunityType: '', employmentType: '', workArrangement: '', workLocation: '', internshipDuration: '', salaryFrom: '', salaryTo: '', legacySalaryOrAllowance: '',
  availablePositions: '', openingDate: localToday(), deadline: '', description: '', responsibilities: '', qualifications: '',
  educationalRequirements: '', requiredSkills: [], requiredDocuments: [],
});

const parseSalaryRange = (value) => {
  const amounts = String(value || '').match(/(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?/g) || [];
  if (!amounts.length) return { salaryFrom: '', salaryTo: '', legacySalaryOrAllowance: value || '' };
  const numbers = amounts.map((amount) => amount.replace(/,/g, ''));
  return { salaryFrom: numbers[0], salaryTo: numbers[numbers.length - 1], legacySalaryOrAllowance: '' };
};

const fromPosting = (p) => ({
  title: p.title || '', opportunityType: p.opportunityType || '', employmentType: p.employmentType || '', workArrangement: p.workArrangement || '',
  workLocation: p.workLocation || '', internshipDuration: p.internshipDuration || '', ...parseSalaryRange(p.salaryOrAllowance),
  availablePositions: p.availablePositions ?? '', openingDate: p.openingDate || '', deadline: p.deadline || '', description: p.description || '',
  responsibilities: p.responsibilities || '', qualifications: p.qualifications || '', educationalRequirements: p.educationalRequirements || '',
  requiredSkills: p.requiredSkills || [], requiredDocuments: p.requiredDocuments || [],
});

/**
 * Create / edit form. `submit(payload)` performs the API call. A draft needs only a title and category; publishing
 * (and editing anything already published) requires every mandatory field.
 */
export default function PostingForm({ posting = null, submit, lockCategory = false }) {
  const status = posting?.postingStatus || null; // null = new
  const isDraft = status === null || status === 'draft';
  const [form, setForm] = useState(posting ? fromPosting(posting) : emptyPosting());
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState('');
  const [pendingAction, setPendingAction] = useState('');
  const [provinces, setProvinces] = useState([]);
  const [cities, setCities] = useState([]);
  const [provinceCode, setProvinceCode] = useState('');
  const [cityCode, setCityCode] = useState('');
  const [locationDetails, setLocationDetails] = useState('');
  const [locationLoading, setLocationLoading] = useState(true);
  const [locationError, setLocationError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setLocationLoading(true);
    listProvinces(controller.signal)
      .then((items) => {
        setProvinces(items);
        if (posting?.workLocation) {
          const parts = posting.workLocation.split(',').map((part) => part.trim()).filter(Boolean);
          setLocationDetails(parts.length >= 3 ? parts.slice(0, -2).join(', ') : '');
          const province = items.find((item) => item.name.toLowerCase() === (parts.at(-1) || '').toLowerCase());
          if (province) setProvinceCode(province.code);
          const cityName = parts.at(-2);
          if (cityName) setForm((current) => ({ ...current, workLocation: posting.workLocation }));
        }
      })
      .catch(() => setLocationError('Province and city options could not be loaded.'))
      .finally(() => setLocationLoading(false));
    return () => controller.abort();
  }, [posting?.workLocation]);

  const selectedProvince = provinces.find((item) => item.code === provinceCode);
  useEffect(() => {
    if (!selectedProvince) { setCities([]); setCityCode(''); return undefined; }
    const controller = new AbortController();
    listCities(selectedProvince, controller.signal)
      .then((items) => {
        setCities(items);
        if (posting?.workLocation) {
          const parts = posting.workLocation.split(',').map((part) => part.trim()).filter(Boolean);
          const city = items.find((item) => item.name.toLowerCase() === (parts.at(-2) || '').toLowerCase());
          if (city) setCityCode(city.code);
        }
      })
      .catch(() => setLocationError('City and municipality options could not be loaded.'));
    return () => controller.abort();
  }, [selectedProvince?.code, selectedProvince?.parentType, posting?.workLocation]);

  const set = (name) => (valueOrEvent) => {
    const value = valueOrEvent?.target ? valueOrEvent.target.value : valueOrEvent;
    const compensationField = name === 'salaryFrom' || name === 'salaryTo';
    setForm((f) => ({ ...f, [name]: value, ...(compensationField ? { legacySalaryOrAllowance: '' } : {}) }));
    if (compensationField) setErrors((er) => ({ ...er, salaryFrom: undefined, salaryTo: undefined }));
    else if (errors[name]) setErrors((er) => ({ ...er, [name]: undefined }));
  };

  const setType = (e) => {
    const type = e.target.value;
    setForm((f) => ({
      ...f,
      opportunityType: type,
      employmentType: type === 'internship' ? 'internship' : EMPLOYMENT_BY_TYPE[type]?.includes(f.employmentType) ? f.employmentType : '',
    }));
    setErrors((er) => ({ ...er, opportunityType: undefined, employmentType: undefined }));
  };

  const run = async (kind, confirmed = false) => {
    const publish = kind === 'publish';
    const complete = publish || !isDraft;
    const provinceName = provinces.find((item) => item.code === provinceCode)?.name || '';
    const cityName = cities.find((item) => item.code === cityCode)?.name || '';
    const locationChanged = !!provinceCode || !!cityCode || !!locationDetails.trim();
    const normalized = {
      ...form,
      salaryFrom: form.salaryFrom === '' ? null : Number(form.salaryFrom),
      salaryTo: form.salaryTo === '' ? null : Number(form.salaryTo),
      workLocation: locationChanged
        ? [locationDetails.trim(), cityName, provinceName].filter(Boolean).join(', ')
        : form.workLocation,
    };
    const found = validatePostingForm(normalized, { complete });
    if (!posting && normalized.openingDate && normalized.openingDate < localToday()) found.openingDate = 'The application open date cannot be in the past.';
    setErrors(found);
    setFormError('');
    if (Object.keys(found).length) {
      setFormError(complete ? 'Some required information is missing or invalid. Please check the highlighted fields.' : 'Please correct the highlighted fields.');
      return;
    }
    if (!confirmed) {
      setPendingAction(kind);
      return;
    }
    setBusy(kind);
    try {
      await submit({ ...normalized, availablePositions: normalized.availablePositions === '' ? null : Number(normalized.availablePositions), publish });
    } catch (err) {
      const parsed = parseApiError(err);
      setFormError(parsed.message);
      setErrors(parsed.fieldErrors);
    } finally {
      setBusy('');
      setPendingAction('');
    }
  };

  const employmentOptions = opts(EMPLOYMENT_LABELS, EMPLOYMENT_BY_TYPE[form.opportunityType] || []);
  const selectProvince = (event) => {
    setProvinceCode(event.target.value);
    setCityCode('');
    setCities([]);
  };
  const selectCity = (event) => setCityCode(event.target.value);

  return (
    <>
    <form onSubmit={(e) => { e.preventDefault(); run(isDraft ? 'draft' : 'save'); }} noValidate className="posting-form">
      <Alert type="error">{formError}</Alert>

      <section className="card section-card">
        <h2>Basics</h2>
        <div className="form-grid">
          <TextField className="span-2" label="Job or internship title" value={form.title} onChange={set('title')} error={errors.title} />
          <SelectField label="Category" options={TYPE_OPTIONS} placeholder="Choose category" value={form.opportunityType} onChange={setType} error={errors.opportunityType} disabled={lockCategory} />
          <SelectField label="Employment type" options={employmentOptions} placeholder={form.opportunityType ? 'Choose type' : 'Choose a category first'} value={form.employmentType} onChange={set('employmentType')} error={errors.employmentType} disabled={!form.opportunityType} />
          <SelectField label="Province" options={provinces.map((item) => ({ value: item.code, label: item.name }))} value={provinceCode} onChange={selectProvince} error={errors.province} disabled={locationLoading} placeholder="Select province" />
          <SelectField label="City/Municipality" options={cities.map((item) => ({ value: item.code, label: item.name }))} value={cityCode} onChange={selectCity} error={errors.city} disabled={!provinceCode} placeholder={provinceCode ? 'Select city/municipality' : 'Select province first'} />
          <TextField className="span-2" label="Building/Unit, Street or other details" value={locationDetails} onChange={(event) => setLocationDetails(event.target.value)} error={errors.locationDetails || errors.workLocation} />
          <SelectField label="Work arrangement (optional)" options={opts(ARRANGEMENT_LABELS, Object.keys(ARRANGEMENT_LABELS))} placeholder="Not specified" value={form.workArrangement} onChange={set('workArrangement')} error={errors.workArrangement} />
        </div>
        {lockCategory && <p className="field-hint">The category cannot be changed because students have already applied.</p>}
      </section>

      <section className="card section-card">
        <h2>Description</h2>
        <div className="stack">
          <TextAreaField label="About this opportunity" rows={6} value={form.description} onChange={set('description')} error={errors.description} />
          <TextAreaField label="Responsibilities" hint="One per line works well." value={form.responsibilities} onChange={set('responsibilities')} error={errors.responsibilities} />
          <TextAreaField label="Qualifications" value={form.qualifications} onChange={set('qualifications')} error={errors.qualifications} />
          <TextAreaField label="Educational requirements" rows={3} value={form.educationalRequirements} onChange={set('educationalRequirements')} error={errors.educationalRequirements} />
        </div>
      </section>

      <section className="card section-card">
        <h2>Requirements</h2>
        <div className="stack">
          <TagInput label="Required skills" value={form.requiredSkills} onChange={set('requiredSkills')} error={errors.requiredSkills} hint="Press Enter or comma after each skill. Students are matched on these." max={30} />
          <TagInput label="Required application documents (optional)" value={form.requiredDocuments} onChange={set('requiredDocuments')} error={errors.requiredDocuments} hint="For example: Cover letter, School endorsement letter. The resume is always collected." max={15} />
        </div>
      </section>

      <section className="card section-card">
        <h2>Compensation, capacity and schedule</h2>
        <div className="form-grid">
          {form.legacySalaryOrAllowance && <p className="field-hint span-2">This posting has an older text-only compensation value. Enter a numeric range to replace it before saving.</p>}
          <TextField label="Salary or allowance starts from (PHP)" type="number" min="0" step="1" inputMode="numeric" value={form.salaryFrom} onChange={set('salaryFrom')} error={errors.salaryFrom} hint="Optional; enter both amounts to set a range." />
          <TextField label="Salary or allowance up to (PHP)" type="number" min="0" step="1" inputMode="numeric" value={form.salaryTo} onChange={set('salaryTo')} error={errors.salaryTo} hint="Enter both amounts; the upper amount must be at least the starting amount." />
          <TextField label="Available positions (optional)" type="number" inputMode="numeric" min="1" value={form.availablePositions} onChange={set('availablePositions')} error={errors.availablePositions} />
          {form.opportunityType === 'internship' && <TextField label="Internship duration (optional)" hint="For example: 3 months" value={form.internshipDuration} onChange={set('internshipDuration')} error={errors.internshipDuration} />}
          <TextField label="Applications open" type="date" min={localToday()} value={form.openingDate} onChange={set('openingDate')} error={errors.openingDate} />
          <TextField label="Application deadline" type="date" min={form.openingDate || undefined} value={form.deadline} onChange={set('deadline')} error={errors.deadline} />
        </div>
        <p className="field-hint">Applications close automatically after the deadline. Set a future opening date to schedule a posting.</p>
      </section>

      <div className="form-bar">
        {isDraft ? (
          <>
            <Button type="submit" variant="secondary" loading={busy === 'draft'} disabled={!!busy}>{status === null ? 'Save as draft' : 'Save draft'}</Button>
            <Button loading={busy === 'publish'} disabled={!!busy} onClick={() => run('publish')}>Publish posting</Button>
          </>
        ) : (
          <Button type="submit" loading={busy === 'save'} disabled={!!busy}>Save changes</Button>
        )}
      </div>
    </form>
    {pendingAction && (
      <ConfirmDialog
        title={pendingAction === 'publish' ? 'Publish posting' : pendingAction === 'draft' ? 'Save draft' : 'Save changes'}
        confirmLabel={pendingAction === 'publish' ? 'Publish' : pendingAction === 'draft' ? 'Save draft' : 'Save changes'}
        busy={!!busy}
        onCancel={() => setPendingAction('')}
        onConfirm={() => run(pendingAction, true)}
      >
        <p>{pendingAction === 'publish' ? 'Publish this job or internship posting?' : pendingAction === 'draft' ? 'Save this posting as a draft?' : 'Save the changes to this posting?'}</p>
      </ConfirmDialog>
    )}
    </>
  );
}

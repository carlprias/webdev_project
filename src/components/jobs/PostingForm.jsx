import { useState } from 'react';
import Alert from '../common/Alert';
import Button from '../common/Button';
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
  title: '', opportunityType: '', employmentType: '', workArrangement: '', workLocation: '', internshipDuration: '', salaryOrAllowance: '',
  availablePositions: '', openingDate: localToday(), deadline: '', description: '', responsibilities: '', qualifications: '',
  educationalRequirements: '', requiredSkills: [], requiredDocuments: [],
});

const fromPosting = (p) => ({
  title: p.title || '', opportunityType: p.opportunityType || '', employmentType: p.employmentType || '', workArrangement: p.workArrangement || '',
  workLocation: p.workLocation || '', internshipDuration: p.internshipDuration || '', salaryOrAllowance: p.salaryOrAllowance || '',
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

  const set = (name) => (valueOrEvent) => {
    const value = valueOrEvent?.target ? valueOrEvent.target.value : valueOrEvent;
    setForm((f) => ({ ...f, [name]: value }));
    if (errors[name]) setErrors((er) => ({ ...er, [name]: undefined }));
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

  const run = async (kind) => {
    const publish = kind === 'publish';
    const complete = publish || !isDraft;
    const found = validatePostingForm(form, { complete });
    setErrors(found);
    setFormError('');
    if (Object.keys(found).length) {
      setFormError(complete ? 'Some required information is missing or invalid. Please check the highlighted fields.' : 'Please correct the highlighted fields.');
      return;
    }
    setBusy(kind);
    try {
      await submit({ ...form, availablePositions: form.availablePositions === '' ? null : Number(form.availablePositions), publish });
    } catch (err) {
      const parsed = parseApiError(err);
      setFormError(parsed.message);
      setErrors(parsed.fieldErrors);
    } finally {
      setBusy('');
    }
  };

  const employmentOptions = opts(EMPLOYMENT_LABELS, EMPLOYMENT_BY_TYPE[form.opportunityType] || []);

  return (
    <form onSubmit={(e) => { e.preventDefault(); run(isDraft ? 'draft' : 'save'); }} noValidate className="posting-form">
      <Alert type="error">{formError}</Alert>

      <section className="card section-card">
        <h2>Basics</h2>
        <div className="form-grid">
          <TextField className="span-2" label="Job or internship title" value={form.title} onChange={set('title')} error={errors.title} />
          <SelectField label="Category" options={TYPE_OPTIONS} placeholder="Choose category" value={form.opportunityType} onChange={setType} error={errors.opportunityType} disabled={lockCategory} />
          <SelectField label="Employment type" options={employmentOptions} placeholder={form.opportunityType ? 'Choose type' : 'Choose a category first'} value={form.employmentType} onChange={set('employmentType')} error={errors.employmentType} disabled={!form.opportunityType} />
          <TextField label="Work location" value={form.workLocation} onChange={set('workLocation')} error={errors.workLocation} />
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
          <TextField label="Salary or internship allowance (optional)" value={form.salaryOrAllowance} onChange={set('salaryOrAllowance')} error={errors.salaryOrAllowance} />
          <TextField label="Available positions (optional)" type="number" inputMode="numeric" min="1" value={form.availablePositions} onChange={set('availablePositions')} error={errors.availablePositions} />
          {form.opportunityType === 'internship' && <TextField label="Internship duration (optional)" hint="For example: 3 months" value={form.internshipDuration} onChange={set('internshipDuration')} error={errors.internshipDuration} />}
          <TextField label="Applications open" type="date" value={form.openingDate} onChange={set('openingDate')} error={errors.openingDate} />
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
  );
}

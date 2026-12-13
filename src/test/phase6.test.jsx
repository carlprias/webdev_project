import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../services/authService', () => ({ authService: { me: vi.fn(), logout: vi.fn(), login: vi.fn(), resendOtp: vi.fn() } }));
vi.mock('../services/jobService', () => ({ jobService: { list: vi.fn(), get: vi.fn() } }));
vi.mock('../services/postingService', () => ({ postingService: { dashboard: vi.fn().mockResolvedValue({ stats: { totalJobPostings: 0, totalInternshipPostings: 0, activePostings: 0, closedPostings: 0, draftPostings: 0, totalApplications: 0, pending: 0, shortlisted: 0, accepted: 0, rejected: 0 }, recentApplications: [] }) } }));
vi.mock('../services/applicationService', () => ({ applicationService: { submit: vi.fn() } }));
vi.mock('../services/profileService', async (orig) => {
  const real = await orig();
  return { ...real, studentService: { ...real.studentService, getProfile: vi.fn() } };
});

import { authService } from '../services/authService';
import { jobService } from '../services/jobService';
import { applicationService } from '../services/applicationService';
import { studentService } from '../services/profileService';
import { AuthProvider } from '../contexts/AuthContext';
import AppRoutes from '../routes/AppRoutes';
import { buildApplicationFormData, checkFile, checkSelfieFile, normalizeSelfieFile, missingRequiredDocuments } from '../utils/applications';

const student = { id: 7, firstName: 'Ana', lastName: 'Cruz', middleName: null, email: 'a@x.com', role: 'student', address: 'x', city: 'y', contactNumber: '0917', sex: 'female', age: 21 };
const iso = (o) => { const d = new Date(); d.setDate(d.getDate() + o); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const job = (o = {}) => ({
  id: 5, title: 'Web Intern', opportunityType: 'internship', employmentType: 'internship', workArrangement: 'hybrid', workLocation: 'Campus',
  salaryOrAllowance: 'PHP 5,000', requiredSkills: ['JS'], description: 'Build', responsibilities: 'Code', qualifications: 'JS', educationalRequirements: 'BS',
  requiredDocuments: ['Resume', 'Cover letter', 'School endorsement letter'], internshipDuration: null, availablePositions: null,
  postedAt: new Date().toISOString(), openingDate: iso(-1), deadline: iso(10), status: 'open', application: null,
  organization: { id: 3, name: 'Acme Office', hasLogo: false, description: '', address: '' }, ...o,
});
const renderAt = (entry, user = student) => {
  if (user) authService.me.mockResolvedValue({ user }); else authService.me.mockRejectedValue({ response: { status: 401, data: {} } });
  return render(<MemoryRouter initialEntries={[entry]}><AuthProvider><AppRoutes /></AuthProvider></MemoryRouter>);
};
const pdf = (name = 'letter.pdf') => new File(['%PDF-1.4'], name, { type: 'application/pdf' });
const selfie = (name = 'applicant.jpg') => new File(['selfie'], name, { type: 'image/jpeg' });

beforeEach(() => {
  vi.clearAllMocks();
  jobService.get.mockResolvedValue({ job: job() });
  studentService.getProfile.mockResolvedValue({ profile: { hasResume: true, skills: [], educationalBackground: [], workExperience: [], certifications: [] } });
});

describe('application helpers', () => {
  it('missingRequiredDocuments: resume always covered, written cover letter covers "Cover letter"', () => {
    const req = ['Resume', 'CV', 'Cover letter', 'School endorsement letter'];
    expect(missingRequiredDocuments(req, { coverLetter: '', uploadedLabels: [] })).toEqual(['Cover letter', 'School endorsement letter']);
    expect(missingRequiredDocuments(req, { coverLetter: 'Hello', uploadedLabels: [] })).toEqual(['School endorsement letter']);
    expect(missingRequiredDocuments(req, { coverLetter: '   ', uploadedLabels: ['cover letter', 'SCHOOL ENDORSEMENT LETTER'] })).toEqual([]);
    expect(missingRequiredDocuments([], { coverLetter: '', uploadedLabels: [] })).toEqual([]);
  });
  it('checkFile accepts documents and rejects other types and large files', () => {
    expect(checkFile(pdf())).toBeNull();
    expect(checkFile(new File(['x'], 'a.exe'))).toMatch(/choose a PDF/);
    const big = new File(['x'], 'big.pdf'); Object.defineProperty(big, 'size', { value: 6 * 1024 * 1024 });
    expect(checkFile(big)).toMatch(/larger than 5 MB/);
  });
  it('accepts selfie uploads with an empty or browser-specific image MIME type and normalizes the MIME', () => {
    const jpg = new File(['jpeg'], 'applicant.jpg', { type: '' });
    expect(checkSelfieFile(jpg)).toBeNull();
    expect(normalizeSelfieFile(jpg).type).toBe('image/jpeg');
    const png = new File(['png'], 'applicant.png', { type: 'application/octet-stream' });
    expect(checkSelfieFile(png)).toBeNull();
    expect(normalizeSelfieFile(png).type).toBe('image/png');
    const big = new File(['x'.repeat(2 * 1024 * 1024 + 1)], 'applicant.jpg', { type: 'image/jpeg' });
    expect(checkSelfieFile(big)).toMatch(/2 MB or smaller/);
  });
  it('buildApplicationFormData keeps labels and files aligned, and omits the resume for profile mode', () => {
    const a = pdf('a.pdf'); const b = pdf('b.pdf');
    const f = buildApplicationFormData({ jobId: 5, resumeSource: 'profile', resumeFile: pdf('r.pdf'), coverLetter: 'hi', additionalInformation: '', documents: [{ label: 'X', file: a }, { label: 'Y', file: b }] });
    expect(f.get('jobPostingId')).toBe('5');
    expect(f.get('resume')).toBeNull();
    expect(f.getAll('documentLabels')).toEqual(['X', 'Y']);
    expect(f.getAll('documents').map((x) => x.name)).toEqual(['a.pdf', 'b.pdf']);
    const g = buildApplicationFormData({ jobId: 5, resumeSource: 'upload', resumeFile: pdf('r.pdf'), documents: [] });
    expect(g.get('resume').name).toBe('r.pdf');
  });
  it('always sends the selfie as a named JPG or PNG multipart file', () => {
    const photo = selfie('applicant.jpg');
    const f = buildApplicationFormData({
      jobId: 5,
      resumeSource: 'profile',
      documents: [],
      selfie: photo,
      selfieConsent: true,
    });
    expect(f.get('selfieConsent')).toBe('true');
    expect(f.get('selfie').name).toBe('applicant.jpg');
  });
});

describe('Apply Now on the details page', () => {
  it('shows for a student on an open posting and links to the application flow', async () => {
    renderAt('/student/opportunities/5');
    expect(await screen.findByRole('link', { name: 'Apply now' })).toHaveAttribute('href', '/student/opportunities/5/apply');
  });
  it('is hidden when the posting is closed or already applied, but available to employers', async () => {
    jobService.get.mockResolvedValue({ job: job({ status: 'closed' }) });
    const a = renderAt('/student/opportunities/5');
    await screen.findByText(/no longer accepting applications/);
    expect(screen.queryByRole('link', { name: /Apply now|Resubmit/ })).toBeNull();
    a.unmount();

    jobService.get.mockResolvedValue({ job: job({ application: { id: 1, reference: 'CIJ-2026-ABCDEF', status: 'pending', appliedAt: new Date().toISOString(), resubmissionAllowed: false } }) });
    const b = renderAt('/student/opportunities/5');
    await screen.findByText('CIJ-2026-ABCDEF');
    expect(screen.queryByRole('link', { name: /Apply now|Resubmit/ })).toBeNull();
    b.unmount();

    jobService.get.mockResolvedValue({ job: job() });
    renderAt('/opportunities/5', { ...student, role: 'employer' });
    expect(await screen.findByRole('link', { name: 'Apply now' })).toHaveAttribute('href', '/student/opportunities/5/apply');
  });
  it('offers "Resubmit application" when an administrator allowed it', async () => {
    jobService.get.mockResolvedValue({ job: job({ application: { id: 1, reference: 'CIJ-2026-ABCDEF', status: 'rejected', appliedAt: new Date().toISOString(), resubmissionAllowed: true } }) });
    renderAt('/student/opportunities/5');
    expect(await screen.findByRole('link', { name: 'Resubmit application' })).toHaveAttribute('href', '/student/opportunities/5/apply');
  });
  it('sends anonymous visitors to sign in, and sign-in from a public posting leads a student back to it', async () => {
    renderAt('/opportunities/5', null);
    const link = await screen.findByRole('link', { name: 'Sign in to apply' });
    expect(link).toHaveAttribute('href', '/login');
  });
  it('after signing in from a public posting, a student lands on that posting in their own area', async () => {
    authService.me.mockRejectedValue({ response: { status: 401, data: {} } });
    authService.login.mockResolvedValue({ user: student, redirectTo: '/student/opportunities' });
    render(
      <MemoryRouter initialEntries={[{ pathname: '/login', state: { from: { pathname: '/opportunities/5' } } }]}>
        <AuthProvider><AppRoutes /></AuthProvider>
      </MemoryRouter>
    );
    const u = userEvent.setup();
    await u.type(await screen.findByLabelText('Email address'), 'a@x.com');
    await u.type(screen.getByLabelText('Password'), 'x');
    await u.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('heading', { name: 'Web Intern' })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Apply now' })).toBeInTheDocument();
  });
});

describe('application flow', () => {
  const next = async (u, name = 'Continue') => u.click(await screen.findByRole('button', { name }));

  it('walks through every step and submits exactly what was entered', async () => {
    applicationService.submit.mockResolvedValue({ application: { id: 9, reference: 'CIJ-2026-K7Q3WM', status: 'pending', appliedAt: new Date().toISOString(), job: { id: 5, title: 'Web Intern', organizationName: 'Acme Office' }, documents: [{ id: 1, name: 'endorsement.pdf', type: 'School endorsement letter' }] } });
    renderAt('/student/opportunities/5/apply');
    const u = userEvent.setup();

    expect(await screen.findByRole('heading', { name: 'Review the opportunity' })).toBeInTheDocument();
    expect(screen.getByText('School endorsement letter')).toBeInTheDocument();
    expect(screen.getByText(/Cover letter \(written or attached\)/)).toBeInTheDocument();
    await next(u, 'Start application');

    expect(await screen.findByRole('heading', { name: 'Choose your resume' })).toBeInTheDocument();
    expect(screen.getByLabelText(/Use the resume on my profile/)).toBeChecked();
    await next(u);

    expect(await screen.findByRole('heading', { name: 'Supporting documents' })).toBeInTheDocument();
    await next(u);
    expect(await screen.findByText('Attach: School endorsement letter.')).toBeInTheDocument();   // cover letter is not demanded here: it can be written next
    await u.upload(screen.getByLabelText('School endorsement letter'), pdf('endorsement.pdf'));
    await next(u);

    expect(await screen.findByRole('heading', { name: 'Cover letter and details' })).toBeInTheDocument();
    await next(u);
    expect(await screen.findByText(/requires a cover letter/)).toBeInTheDocument();
    await u.type(screen.getByLabelText('Cover letter'), 'Dear team');
    await u.type(screen.getByLabelText('Additional information (optional)'), 'Free on weekdays');
    await next(u);

    expect(await screen.findByRole('heading', { name: 'Take a Selfie for Your Application' })).toBeInTheDocument();
    await u.click(screen.getByLabelText(/I consent to attaching this photo/));
    await u.upload(screen.getByLabelText(/Upload an existing photo/), selfie());
    await next(u);

    expect(await screen.findByRole('heading', { name: 'Review and submit' })).toBeInTheDocument();
    expect(screen.getByText('Your profile resume')).toBeInTheDocument();
    expect(screen.getByText('School endorsement letter: endorsement.pdf')).toBeInTheDocument();
    const submit = screen.getByRole('button', { name: 'Submit application' });
    expect(submit).toBeDisabled();
    await u.click(screen.getByLabelText(/I confirm that the information/));
    await u.click(submit);

    await waitFor(() => expect(applicationService.submit).toHaveBeenCalledTimes(1));
    const fd = applicationService.submit.mock.calls[0][0];
    expect(fd.get('jobPostingId')).toBe('5');
    expect(fd.get('resumeSource')).toBe('profile');
    expect(fd.get('coverLetter')).toBe('Dear team');
    expect(fd.get('additionalInformation')).toBe('Free on weekdays');
    expect(fd.getAll('documentLabels')).toEqual(['School endorsement letter']);
    expect(fd.getAll('documents')[0].name).toBe('endorsement.pdf');

    expect(await screen.findByRole('heading', { name: 'Application submitted' })).toBeInTheDocument();
    expect(screen.getByText('CIJ-2026-K7Q3WM')).toBeInTheDocument();
    expect(screen.getByText(/Status: Pending/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to the opportunity' })).toHaveAttribute('href', '/student/opportunities/5');
  });

  it('a student without a profile resume must upload one, and bad files are rejected in the browser', async () => {
    studentProfileWithoutResume();
    jobService.get.mockResolvedValue({ job: job({ requiredDocuments: [] }) });
    renderAt('/student/opportunities/5/apply');
    const u = userEvent.setup({ applyAccept: false });
    await next(u, 'Start application');
    expect(await screen.findByLabelText(/Use the resume on my profile/)).toBeDisabled();
    expect(screen.getByLabelText(/Upload a different resume/)).toBeChecked();
    await next(u);
    expect(await screen.findByText('Choose a resume file to upload.')).toBeInTheDocument();
    await u.upload(screen.getByLabelText('Resume file'), new File(['x'], 'virus.exe'));
    await next(u);
    expect(await screen.findByText(/choose a PDF, DOC, DOCX, JPG or PNG/)).toBeInTheDocument();
    await u.upload(screen.getByLabelText('Resume file'), pdf('cv.pdf'));
    await next(u);
    expect(await screen.findByRole('heading', { name: 'Supporting documents' })).toBeInTheDocument();
    expect(screen.getByText(/does not ask for specific documents/)).toBeInTheDocument();
  });

  it('sends the upload source and file when a new resume is chosen, and supports extra documents', async () => {
    studentProfileWithoutResume();
    jobService.get.mockResolvedValue({ job: job({ requiredDocuments: [] }) });
    applicationService.submit.mockResolvedValue({ application: { id: 1, reference: 'CIJ-2026-AAAAAA', status: 'pending', appliedAt: new Date().toISOString(), job: { id: 5, title: 'Web Intern', organizationName: 'Acme' }, documents: [] } });
    renderAt('/student/opportunities/5/apply');
    const u = userEvent.setup();
    await next(u, 'Start application');
    await u.upload(await screen.findByLabelText('Resume file'), pdf('mycv.pdf'));
    await next(u);
    await u.click(await screen.findByRole('button', { name: 'Add another document' }));
    await u.type(screen.getByLabelText('Describe this document'), 'Transcript');
    await u.upload(screen.getByLabelText('File'), pdf('tor.pdf'));
    await next(u);
    await next(u);
    await u.click(await screen.findByLabelText(/I consent to attaching this photo/));
    await u.upload(await screen.findByLabelText(/Upload an existing photo/), selfie());
    await next(u);
    expect(await screen.findByText('Transcript: tor.pdf')).toBeInTheDocument();
    expect(screen.getByText('mycv.pdf')).toBeInTheDocument();
    await u.click(screen.getByLabelText(/I confirm/));
    await u.click(screen.getByRole('button', { name: 'Submit application' }));
    await waitFor(() => expect(applicationService.submit).toHaveBeenCalled());
    const fd = applicationService.submit.mock.calls[0][0];
    expect(fd.get('resumeSource')).toBe('upload');
    expect(fd.get('resume').name).toBe('mycv.pdf');
    expect(fd.getAll('documentLabels')).toEqual(['Transcript']);
  });

  it('lets the applicant retake or choose the same photo again', async () => {
    jobService.get.mockResolvedValue({ job: job({ requiredDocuments: [] }) });
    const createObjectURL = URL.createObjectURL;
    const revokeObjectURL = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn(() => 'blob:selfie');
    URL.revokeObjectURL = vi.fn();
    const view = renderAt('/student/opportunities/5/apply');
    try {
      const u = userEvent.setup();
      await next(u, 'Start application');
      await next(u);
      await next(u);
      await next(u);
      await u.click(await screen.findByLabelText(/I consent to attaching this photo/));

      const photoInput = screen.getByLabelText(/Upload an existing photo/);
      const photo = selfie();
      await u.upload(photoInput, photo);
      expect(photoInput.value).toBe('');
      expect(await screen.findByAltText('Preview of the selfie attached to your application')).toBeInTheDocument();

      await u.click(screen.getByRole('button', { name: 'Retake or choose another photo' }));
      expect(screen.queryByAltText('Preview of the selfie attached to your application')).not.toBeInTheDocument();
      await u.upload(photoInput, photo);
      expect(await screen.findByAltText('Preview of the selfie attached to your application')).toBeInTheDocument();
    } finally {
      view.unmount();
      if (createObjectURL) URL.createObjectURL = createObjectURL;
      else delete URL.createObjectURL;
      if (revokeObjectURL) URL.revokeObjectURL = revokeObjectURL;
      else delete URL.revokeObjectURL;
    }
  });

  async function reachReview(u) {
    await u.click(await screen.findByRole('button', { name: 'Start application' }));
    await u.click(await screen.findByRole('button', { name: 'Continue' }));
    await u.click(await screen.findByRole('button', { name: 'Continue' }));
    await u.click(await screen.findByRole('button', { name: 'Continue' }));
    await u.click(await screen.findByLabelText(/I consent to attaching this photo/));
    await u.upload(await screen.findByLabelText(/Upload an existing photo/), selfie());
    await u.click(await screen.findByRole('button', { name: 'Continue' }));
  }

  it('shows the server\'s reason and goes back to the right step when submission is rejected', async () => {
    jobService.get.mockResolvedValue({ job: job({ requiredDocuments: [] }) });
    applicationService.submit.mockRejectedValue({ response: { status: 400, data: { code: 'VALIDATION_ERROR', message: 'Please complete the required items.', errors: { documents: 'Missing required document: Transcript.' } } } });
    renderAt('/student/opportunities/5/apply');
    const u = userEvent.setup();
    await reachReview(u);
    await u.click(await screen.findByLabelText(/I confirm/));
    await u.click(screen.getByRole('button', { name: 'Submit application' }));
    expect(await screen.findByRole('heading', { name: 'Supporting documents' })).toBeInTheDocument();
    expect(screen.getByText('Missing required document: Transcript.')).toBeInTheDocument();
  });

  it('reports a duplicate application without losing the form', async () => {
    jobService.get.mockResolvedValue({ job: job({ requiredDocuments: [] }) });
    applicationService.submit.mockRejectedValue({ response: { status: 409, data: { code: 'DUPLICATE_APPLICATION', message: 'You have already applied to this opportunity.' } } });
    renderAt('/student/opportunities/5/apply');
    const u = userEvent.setup();
    await reachReview(u);
    await u.click(await screen.findByLabelText(/I confirm/));
    await u.click(screen.getByRole('button', { name: 'Submit application' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('You have already applied to this opportunity.');
    expect(screen.getByRole('button', { name: 'Submit application' })).toBeEnabled();
  });

  it('blocks closed postings and repeat applications, and explains resubmission', async () => {
    jobService.get.mockResolvedValue({ job: job({ status: 'closed' }) });
    const a = renderAt('/student/opportunities/5/apply');
    expect(await screen.findByRole('heading', { name: 'Applications are closed' })).toBeInTheDocument();
    a.unmount();

    jobService.get.mockResolvedValue({ job: job({ application: { id: 1, reference: 'CIJ-2026-ZZZZZZ', status: 'pending', appliedAt: new Date().toISOString(), resubmissionAllowed: false } }) });
    const b = renderAt('/student/opportunities/5/apply');
    expect(await screen.findByRole('heading', { name: 'You have already applied' })).toBeInTheDocument();
    expect(screen.getByText('CIJ-2026-ZZZZZZ')).toBeInTheDocument();
    b.unmount();

    jobService.get.mockResolvedValue({ job: job({ application: { id: 1, reference: 'CIJ-2026-ZZZZZZ', status: 'rejected', appliedAt: new Date().toISOString(), resubmissionAllowed: true } }) });
    renderAt('/student/opportunities/5/apply');
    expect(await screen.findByText(/allowed you to resubmit/)).toBeInTheDocument();
  });

  it('allows employers to apply to other organizations', async () => {
    studentProfileWithoutResume();
    jobService.get.mockResolvedValue({ job: job() });
    renderAt('/student/opportunities/5/apply', { ...student, role: 'employer' });
    expect(await screen.findByRole('heading', { name: /Apply:/ })).toBeInTheDocument();
    expect(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Browse opportunities' }))
      .toHaveAttribute('href', '/student/opportunities');
  });

  function studentProfileWithoutResume() {
    studentService.getProfile.mockResolvedValue({ profile: { hasResume: false, skills: [], educationalBackground: [], workExperience: [], certifications: [] } });
  }
});

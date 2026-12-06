import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../services/authService', () => ({ authService: { me: vi.fn(), logout: vi.fn() } }));
vi.mock('../services/applicationService', () => ({ applicationService: { submit: vi.fn(), listMine: vi.fn(), getMine: vi.fn(), list: vi.fn(), get: vi.fn(), updateStatus: vi.fn() } }));
vi.mock('../services/postingService', () => ({ postingService: { list: vi.fn(), dashboard: vi.fn() } }));
vi.mock('../services/profileService', async (orig) => {
  const real = await orig();
  return { ...real, studentService: { ...real.studentService, getDashboard: vi.fn() } };
});

import { authService } from '../services/authService';
import { applicationService } from '../services/applicationService';
import { postingService } from '../services/postingService';
import { studentService } from '../services/profileService';
import { AuthProvider } from '../contexts/AuthContext';
import AppRoutes from '../routes/AppRoutes';
import StatusTimeline from '../components/applications/StatusTimeline';
import { describeEntry, progressPath } from '../utils/applicationStatus';

const person = (role, extra = {}) => ({ id: 7, firstName: 'Ana', lastName: 'Cruz', middleName: null, email: 'a@x.com', role, address: 'x', city: 'y', contactNumber: '0917', sex: 'female', gender: 'woman', age: 21, ...extra });
const renderAt = (path, role) => {
  authService.me.mockResolvedValue({ user: person(role) });
  return render(<MemoryRouter initialEntries={[path]}><AuthProvider><AppRoutes /></AuthProvider></MemoryRouter>);
};
const iso = (daysAgo) => new Date(Date.now() - daysAgo * 86400000).toISOString();

const hist = [
  { id: 1, previousStatus: null, newStatus: 'pending', remarks: 'Application submitted', changedAt: iso(5), changedBy: { role: 'student', name: 'You' } },
  { id: 2, previousStatus: 'pending', newStatus: 'shortlisted', remarks: 'Strong profile', changedAt: iso(2), changedBy: { role: 'employer', name: 'Acme Office' } },
];
const row = (o = {}) => ({
  id: 11, reference: 'CIJ-2026-ABC123', status: 'pending', appliedAt: iso(3), lastStatusUpdate: iso(1), documentCount: 1,
  job: { id: 5, title: 'Web Intern', opportunityType: 'internship', isOpen: true }, organization: { id: 3, name: 'Acme Office', hasLogo: false }, resubmissionAllowed: false, ...o,
});
const counts = { all: 3, pending: 1, shortlisted: 1, accepted: 1, rejected: 0 };
const listOf = (applications, c = counts) => ({ applications, counts: c, pagination: { page: 1, limit: 10, total: applications.length, totalPages: 1 } });

beforeEach(() => {
  vi.clearAllMocks();
  applicationService.listMine.mockResolvedValue(listOf([row(), row({ id: 12, reference: 'CIJ-2026-XYZ789', status: 'shortlisted', job: { id: 6, title: 'Data Analyst', opportunityType: 'job', isOpen: true } })]));
});

describe('status helpers and timeline', () => {
  it('progressPath contains exactly the recorded statuses', () => {
    expect(progressPath(hist)).toEqual(['Submitted', 'Pending', 'Shortlisted']);
    expect(progressPath([hist[0]])).toEqual(['Submitted', 'Pending']);
    expect(progressPath([hist[0], { ...hist[1], newStatus: 'rejected' }])).toEqual(['Submitted', 'Pending', 'Rejected']);
  });
  it('describes submissions, resubmissions and decisions', () => {
    expect(describeEntry(hist[0]).title).toBe('Application submitted');
    expect(describeEntry({ ...hist[0], previousStatus: 'rejected' }).title).toBe('Application resubmitted');
    expect(describeEntry(hist[1])).toEqual({ title: 'Marked Shortlisted', detail: 'Changed from Pending' });
  });
  it('renders only what happened, with dates, actors and remarks, and marks the latest step', () => {
    render(<StatusTimeline history={hist} />);
    const path = screen.getByLabelText(/Progress: Submitted, then Pending, then Shortlisted/);
    expect(path).toBeInTheDocument();
    expect(screen.queryByText(/Accepted/)).toBeNull();                 // never shown because it never happened
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(within(items[1]).getByText('Marked Shortlisted')).toBeInTheDocument();
    expect(within(items[1]).getByText(/Acme Office/)).toBeInTheDocument();
    expect(within(items[1]).getByText('Strong profile')).toBeInTheDocument();
    expect(items[1]).toHaveAttribute('aria-current', 'step');
    expect(within(items[0]).queryByText('Application submitted', { selector: 'blockquote' })).toBeNull(); // the automatic submission note is not shown as a remark
  });
});

describe('student: My applications', () => {
  it('lists each application with the required information and actions', async () => {
    renderAt('/student/applications', 'student');
    const table = await screen.findByRole('table');
    const r = within((await within(table).findByText('Web Intern')).closest('tr'));
    expect(r.getByText('Acme Office')).toBeInTheDocument();
    expect(r.getByText('CIJ-2026-ABC123')).toBeInTheDocument();
    expect(r.getByText('Pending', { selector: '.badge' })).toBeInTheDocument();
    expect(r.getByRole('link', { name: /View details of application CIJ-2026-ABC123/ })).toHaveAttribute('href', '/student/applications/11');
    expect(r.getByRole('link', { name: /View posting: Web Intern/ })).toHaveAttribute('href', '/student/opportunities/5');
    expect(within(table).getByText('Shortlisted', { selector: '.badge' })).toBeInTheDocument();
    expect(within(screen.getByRole('navigation', { name: 'Main' })).getByText('My applications')).toBeInTheDocument();
  });

  it('status tabs show counts and filter through the API; search and sort too', async () => {
    renderAt('/student/applications', 'student');
    const u = userEvent.setup();
    await screen.findByRole('table');
    const tabs = screen.getByRole('group', { name: 'Filter by status' });
    expect(within(tabs).getByRole('button', { name: /All\s*3/ })).toBeInTheDocument();
    expect(within(tabs).getByRole('button', { name: /Shortlisted\s*1/ })).toBeInTheDocument();
    await u.click(within(tabs).getByRole('button', { name: /Shortlisted/ }));
    await waitFor(() => expect(applicationService.listMine).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'shortlisted' })));
    await u.selectOptions(screen.getByLabelText('Sort by'), 'updated');
    await waitFor(() => expect(applicationService.listMine).toHaveBeenLastCalledWith(expect.objectContaining({ sort: 'updated' })));
    await u.type(screen.getByLabelText('Search applications'), 'acme');
    await waitFor(() => expect(applicationService.listMine).toHaveBeenLastCalledWith(expect.objectContaining({ q: 'acme' })));
  });

  it('has helpful empty states and a retryable error', async () => {
    applicationService.listMine.mockResolvedValueOnce(listOf([], { all: 0, pending: 0, shortlisted: 0, accepted: 0, rejected: 0 }));
    const a = renderAt('/student/applications', 'student');
    expect(await screen.findByText(/You have not applied to anything yet/)).toBeInTheDocument();
    expect(within(screen.getByRole('main')).getByRole('link', { name: 'Browse opportunities' })).toHaveAttribute('href', '/student/opportunities');
    a.unmount();
    applicationService.listMine.mockResolvedValueOnce(listOf([], counts));
    renderAt('/student/applications?status=accepted', 'student');
    expect(await screen.findByText('No applications match these filters.')).toBeInTheDocument();
  });

  it('shows an error with retry', async () => {
    applicationService.listMine.mockRejectedValueOnce({ response: { status: 500, data: { message: 'Something went wrong on our side.' } } });
    renderAt('/student/applications', 'student');
    const u = userEvent.setup();
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong');
    await u.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('table')).toBeInTheDocument();
  });
});

describe('student: application details', () => {
  const detail = { ...row({ status: 'shortlisted' }), coverLetter: 'Dear team', additionalInformation: 'Free weekdays', hasResume: true, documents: [{ id: 21, name: 'endorse.pdf', type: 'School endorsement letter' }], history: hist };

  it('shows the reference, status, timeline, submission and secure download links', async () => {
    applicationService.getMine.mockResolvedValue({ application: detail });
    renderAt('/student/applications/11', 'student');
    expect(await screen.findByRole('heading', { name: 'CIJ-2026-ABC123' })).toBeInTheDocument();
    expect(screen.getByText('Shortlisted', { selector: '.badge' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Web Intern' })).toHaveAttribute('href', '/student/opportunities/5');
    expect(screen.getByText('Marked Shortlisted')).toBeInTheDocument();
    expect(screen.getByText('Dear team')).toBeInTheDocument();
    expect(screen.getByText('Free weekdays')).toBeInTheDocument();
    const links = screen.getAllByRole('link', { name: 'Download' });
    expect(links.map((l) => l.getAttribute('href'))).toEqual(['/api/applications/11/resume', '/api/applications/11/documents/21']);
    expect(screen.queryByText(/Resubmit now/)).toBeNull();
  });
  it('offers resubmission only when an administrator allowed it', async () => {
    applicationService.getMine.mockResolvedValue({ application: { ...detail, resubmissionAllowed: true } });
    renderAt('/student/applications/11', 'student');
    expect(await screen.findByRole('link', { name: 'Resubmit now' })).toHaveAttribute('href', '/student/opportunities/5/apply');
  });
  it('handles an application that is not theirs', async () => {
    applicationService.getMine.mockRejectedValue({ response: { status: 404, data: { message: 'Application not found.' } } });
    renderAt('/student/applications/99', 'student');
    expect(await screen.findByRole('heading', { name: 'Application not found' })).toBeInTheDocument();
  });
});

describe('employer: applicants', () => {
  const appRow = (o = {}) => ({ ...row(), applicant: { id: 30, name: 'Ben Lim', email: 'ben@x.com', contactNumber: '09170001111' }, organization: undefined, ...o });
  beforeEach(() => {
    postingService.list.mockResolvedValue({ postings: [{ id: 5, title: 'Web Intern', postingStatus: 'open' }, { id: 6, title: 'Old Draft', postingStatus: 'draft' }], pagination: {} });
    applicationService.list.mockResolvedValue(listOf([appRow(), appRow({ id: 12, reference: 'CIJ-2026-XYZ789', applicant: { id: 31, name: 'Cy Tan', email: 'cy@x.com', contactNumber: '09170002222' }, status: 'accepted' })]));
  });

  it('lists applicant name, email, contact number, posting, date and status with a review link', async () => {
    renderAt('/employer/applicants', 'employer');
    const tr = (await within(await screen.findByRole('table')).findByText('Ben Lim')).closest('tr');
    const r = within(tr);
    expect(r.getByText('ben@x.com')).toBeInTheDocument();
    expect(r.getByText('09170001111')).toBeInTheDocument();
    expect(r.getByText('Web Intern')).toBeInTheDocument();
    expect(r.getByText('Pending', { selector: '.badge' })).toBeInTheDocument();
    expect(r.getByRole('link', { name: 'Review application of Ben Lim' })).toHaveAttribute('href', '/employer/applicants/11');
    expect(within(screen.getByRole('navigation', { name: 'Main' })).getByText('Applicants')).toBeInTheDocument();
  });

  it('filters by status, posting (drafts excluded from the choices), search and sort through the API', async () => {
    renderAt('/employer/applicants', 'employer');
    const u = userEvent.setup();
    await screen.findByRole('table');
    const select = screen.getByLabelText('Filter by posting');
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['All postings', 'Web Intern']);
    await u.selectOptions(select, '5');
    await waitFor(() => expect(applicationService.list).toHaveBeenLastCalledWith(expect.objectContaining({ jobId: '5' })));
    await u.click(within(screen.getByRole('group', { name: 'Filter by status' })).getByRole('button', { name: /Accepted/ }));
    await waitFor(() => expect(applicationService.list).toHaveBeenLastCalledWith(expect.objectContaining({ jobId: '5', status: 'accepted' })));
    await u.selectOptions(screen.getByLabelText('Sort by'), 'name');
    await waitFor(() => expect(applicationService.list).toHaveBeenLastCalledWith(expect.objectContaining({ sort: 'name' })));
    await u.type(screen.getByLabelText('Search applicants'), 'ben');
    await waitFor(() => expect(applicationService.list).toHaveBeenLastCalledWith(expect.objectContaining({ q: 'ben' })));
  });

  it('starts filtered when opened from a posting', async () => {
    renderAt('/employer/applicants?jobId=5&status=pending', 'employer');
    await screen.findByRole('table');
    expect(applicationService.list.mock.calls[0][0]).toMatchObject({ jobId: '5', status: 'pending' });
  });

  it('empty state', async () => {
    applicationService.list.mockResolvedValue(listOf([], { all: 0, pending: 0, shortlisted: 0, accepted: 0, rejected: 0 }));
    renderAt('/employer/applicants', 'employer');
    expect(await screen.findByText(/No applications yet/)).toBeInTheDocument();
  });
});

describe('employer: applicant review and status change', () => {
  const full = {
    ...row(), applicant: { id: 30, name: 'Ben Lim', email: 'ben@x.com', contactNumber: '09170001111' }, coverLetter: 'Dear Acme', additionalInformation: 'Available now',
    hasResume: true, documents: [{ id: 21, name: 'endorse.pdf', type: 'School endorsement letter' }], history: [hist[0]],
    applicantProfile: { skills: ['SQL', 'React'], educationalBackground: [{ institution: 'CU', degree: 'BS', fieldOfStudy: 'IT', startYear: 2022, endYear: 2026 }], workExperience: [{ company: 'Campus IT', position: 'Assistant', startDate: '2024-06-01', current: true }], certifications: [{ name: 'DB Basics', issuer: 'Coursera', yearIssued: 2024 }] },
  };

  it('shows applicant details, profile, documents and history', async () => {
    applicationService.get.mockResolvedValue({ application: full });
    renderAt('/employer/applicants/11', 'employer');
    expect(await screen.findByRole('heading', { name: 'Ben Lim' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'ben@x.com' })).toHaveAttribute('href', 'mailto:ben@x.com');
    expect(screen.getByRole('link', { name: '09170001111' })).toHaveAttribute('href', 'tel:09170001111');
    expect(screen.getByText('Dear Acme')).toBeInTheDocument();
    expect(screen.getByText('SQL')).toBeInTheDocument();
    expect(screen.getByText(/CU, BS in IT \(2022–2026\)/)).toBeInTheDocument();
    expect(screen.getByText(/Assistant, Campus IT/)).toBeInTheDocument();
    expect(screen.getByText(/DB Basics, Coursera \(2024\)/)).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Download' }).map((l) => l.getAttribute('href'))).toEqual(['/api/applications/11/resume', '/api/applications/11/documents/21']);
    expect(screen.getByText('Application submitted')).toBeInTheDocument();
    expect(screen.queryByText(/home address|sex|gender/i)).toBeNull();
  });

  it('offers every status except the current one', async () => {
    applicationService.get.mockResolvedValue({ application: full });
    renderAt('/employer/applicants/11', 'employer');
    const section = within((await screen.findByRole('heading', { name: 'Update status' })).closest('section'));
    expect(section.getAllByRole('button').map((b) => b.textContent)).toEqual(['Shortlist', 'Accept', 'Reject']);   // current is Pending
  });

  it('asks for optional remarks, sends the change, and updates the page', async () => {
    applicationService.get.mockResolvedValue({ application: full });
    applicationService.updateStatus.mockResolvedValue({ application: { ...full, status: 'shortlisted', history: hist } });
    renderAt('/employer/applicants/11', 'employer');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Shortlist' }));
    const dialog = await screen.findByRole('dialog');
    expect(applicationService.updateStatus).not.toHaveBeenCalled();
    expect(within(dialog).getByText(/The student will see this change/)).toBeInTheDocument();
    await u.type(within(dialog).getByLabelText('Remarks (optional)'), 'Strong profile');
    await u.click(within(dialog).getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(applicationService.updateStatus).toHaveBeenCalledWith(11, 'shortlisted', 'Strong profile'));
    expect(await screen.findByText(/tracking page now shows the change/)).toBeInTheDocument();
    expect(screen.getByText('Shortlisted', { selector: '.badge' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    const section = within(screen.getByRole('heading', { name: 'Update status' }).closest('section'));
    expect(section.getAllByRole('button').map((b) => b.textContent)).toEqual(['Accept', 'Reject', 'Move back to pending']);
  });

  it('can be cancelled without changing anything, and shows server errors in the dialog', async () => {
    applicationService.get.mockResolvedValue({ application: full });
    applicationService.updateStatus.mockRejectedValue({ response: { status: 400, data: { code: 'VALIDATION_ERROR', message: 'The application is already rejected.', errors: { status: 'Already rejected.' } } } });
    renderAt('/employer/applicants/11', 'employer');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Reject' }));
    await u.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(applicationService.updateStatus).not.toHaveBeenCalled();
    await u.click(screen.getByRole('button', { name: 'Reject' }));
    await u.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Confirm' }));
    expect(await within(screen.getByRole('dialog')).findByRole('alert')).toHaveTextContent('Already rejected.');
    expect(screen.getByText('Pending', { selector: '.badge' })).toBeInTheDocument();
  });

  it('handles an application that is not theirs', async () => {
    applicationService.get.mockRejectedValue({ response: { status: 404, data: { message: 'Application not found.' } } });
    renderAt('/employer/applicants/99', 'employer');
    expect(await screen.findByRole('heading', { name: 'Application not found' })).toBeInTheDocument();
  });
});

describe('dashboard links into tracking', () => {
  it('student statistic cards open the matching filtered list', async () => {
    studentService.getDashboard.mockResolvedValue({ stats: { openInternships: 1, openJobs: 1, totalApplications: 3, pending: 1, shortlisted: 1, accepted: 1, rejected: 0 }, recentlyPosted: [], recommended: [], upcomingDeadlines: [], profileHints: { skillCount: 0, hasEducation: false, hasResume: false } });
    renderAt('/student/dashboard', 'student');
    const overview = await screen.findByRole('region', { name: 'Overview' });
    expect(within(overview).getByText('Applications submitted').closest('a')).toHaveAttribute('href', '/student/applications');
    expect(within(overview).getByText('Shortlisted').closest('a')).toHaveAttribute('href', '/student/applications?status=shortlisted');
    expect(within(overview).getByText('Rejected').closest('a')).toHaveAttribute('href', '/student/applications?status=rejected');
  });
  it('employer recent applications link to the review page', async () => {
    postingService.dashboard.mockResolvedValue({ stats: { totalJobPostings: 1, totalInternshipPostings: 1, activePostings: 1, closedPostings: 0, draftPostings: 0, totalApplications: 1, pending: 1, shortlisted: 0, accepted: 0, rejected: 0 }, recentApplications: [{ id: 11, reference: 'CIJ-1', status: 'pending', appliedAt: iso(1), jobId: 5, jobTitle: 'Web Intern', studentName: 'Ben Lim' }] });
    renderAt('/employer/dashboard', 'employer');
    expect(await screen.findByRole('link', { name: 'Ben Lim' })).toHaveAttribute('href', '/employer/applicants/11');
    expect(screen.getByText('Pending', { selector: 'span.stat-label' }).closest('a')).toHaveAttribute('href', '/employer/applicants?status=pending');
  });
});

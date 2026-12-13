import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../services/authService', () => ({ authService: { me: vi.fn(), logout: vi.fn() } }));
vi.mock('../services/postingService', () => ({
  postingService: { dashboard: vi.fn(), list: vi.fn(), get: vi.fn(), create: vi.fn(), update: vi.fn(), setStatus: vi.fn(), remove: vi.fn() },
}));
vi.mock('../services/philippineLocationService', () => ({
  listProvinces: vi.fn().mockResolvedValue([{ code: 'P1', name: 'Test Province', parentType: 'province' }]),
  listCities: vi.fn().mockResolvedValue([{ code: 'C1', name: 'Test City' }]),
}));

import { authService } from '../services/authService';
import { postingService } from '../services/postingService';
import { AuthProvider } from '../contexts/AuthContext';
import AppRoutes from '../routes/AppRoutes';

const employer = { id: 3, firstName: 'Eva', lastName: 'Reyes', middleName: null, email: 'e@x.com', role: 'employer', address: 'x', city: 'y', contactNumber: '0917', sex: 'female', age: 35 };
const renderAt = (path) => {
  authService.me.mockResolvedValue({ user: employer });
  return render(<MemoryRouter initialEntries={[path]}><AuthProvider><AppRoutes /></AuthProvider></MemoryRouter>);
};
const iso = (offset) => { const d = new Date(); d.setDate(d.getDate() + offset); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

const stored = (o = {}) => ({
  id: 5, title: 'Web Intern', opportunityType: 'internship', description: 'Build', responsibilities: 'Code', qualifications: 'JS', educationalRequirements: 'BS IT',
  requiredSkills: ['JS'], requiredDocuments: [], employmentType: 'internship', workLocation: 'Campus', workArrangement: 'hybrid', internshipDuration: '3 months',
  salaryOrAllowance: '', availablePositions: null, openingDate: iso(-1), deadline: iso(10), postingStatus: 'open', displayStatus: 'open', applicantCount: 0, pendingCount: 0, ...o,
});
const row = (o = {}) => ({ id: 5, title: 'Web Intern', opportunityType: 'internship', employmentType: 'internship', deadline: iso(10), openingDate: iso(-1), postingStatus: 'open', displayStatus: 'open', applicantCount: 0, pendingCount: 0, ...o });
const list = (postings) => ({ postings, pagination: { page: 1, limit: 10, total: postings.length, totalPages: 1 } });

beforeEach(() => { vi.clearAllMocks(); postingService.list.mockResolvedValue(list([row()])); });

describe('posting form (create)', () => {
  it('saves a draft with only a title and category', async () => {
    postingService.create.mockResolvedValue({ posting: stored({ postingStatus: 'draft' }) });
    renderAt('/employer/postings/new');
    const u = userEvent.setup();
    await u.type(await screen.findByLabelText('Job or internship title'), 'Library Helper');
    await u.selectOptions(screen.getByLabelText('Category'), 'job');
    await u.click(screen.getByRole('button', { name: 'Save as draft' }));
    await u.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(postingService.create).toHaveBeenCalled());
    expect(postingService.create.mock.calls[0][0]).toMatchObject({ title: 'Library Helper', opportunityType: 'job', publish: false });
    expect(await screen.findByText(/Draft saved/)).toBeInTheDocument();
  });

  it('refuses to publish while required information is missing and says what is missing', async () => {
    renderAt('/employer/postings/new');
    const u = userEvent.setup();
    await u.type(await screen.findByLabelText('Job or internship title'), 'Incomplete');
    await u.selectOptions(screen.getByLabelText('Category'), 'job');
    await u.click(screen.getByRole('button', { name: 'Publish posting' }));
    expect(await screen.findByText('Description is required before publishing.')).toBeInTheDocument();
    for (const msg of ['Responsibilities are required before publishing.', 'Qualifications are required before publishing.', 'Educational requirements are required before publishing.', 'Employment type is required before publishing.', 'Work location is required before publishing.', 'Application deadline is required before publishing.', 'Add at least one required skill before publishing.']) {
      expect(screen.getByText(msg)).toBeInTheDocument();
    }
    expect(postingService.create).not.toHaveBeenCalled();
  });

  it('offers employment types that match the category and shows duration only for internships', async () => {
    renderAt('/employer/postings/new');
    const u = userEvent.setup();
    const employment = await screen.findByLabelText('Employment type');
    expect(employment).toBeDisabled();
    await u.selectOptions(screen.getByLabelText('Category'), 'internship');
    expect(within(employment).getAllByRole('option').map((o) => o.textContent)).toEqual(['Choose type', 'Internship']);
    expect(employment).toHaveValue('internship');
    expect(screen.getByLabelText(/Internship duration/)).toBeInTheDocument();
    await u.selectOptions(screen.getByLabelText('Category'), 'job');
    expect(within(employment).getAllByRole('option').map((o) => o.textContent)).toEqual(['Choose type', 'Full-time', 'Part-time', 'Temporary']);
    expect(employment).toHaveValue('');
    expect(screen.queryByLabelText(/Internship duration/)).toBeNull();
  });

  it('publishes a complete posting with the right payload', async () => {
    postingService.create.mockResolvedValue({ posting: stored() });
    renderAt('/employer/postings/new');
    const u = userEvent.setup();
    await u.type(await screen.findByLabelText('Job or internship title'), 'Data Analyst');
    await u.selectOptions(screen.getByLabelText('Category'), 'job');
    await u.selectOptions(screen.getByLabelText('Employment type'), 'full_time');
    await u.selectOptions(await screen.findByLabelText('Province'), 'P1');
    await u.selectOptions(await screen.findByLabelText('City/Municipality'), 'C1');
    await u.type(screen.getByLabelText('Building/Unit, Street or other details'), 'Remote office');
    await u.selectOptions(screen.getByLabelText(/Work arrangement/), 'remote');
    await u.type(screen.getByLabelText('About this opportunity'), 'Analyze data');
    await u.type(screen.getByLabelText('Responsibilities'), 'Reports');
    await u.type(screen.getByLabelText('Qualifications'), 'SQL');
    await u.type(screen.getByLabelText('Educational requirements'), 'Any degree');
    await u.type(screen.getByLabelText('Required skills'), 'SQL{Enter}Excel{Enter}');
    await u.type(screen.getByLabelText('Salary or allowance starts from (PHP)'), '5000');
    await u.type(screen.getByLabelText('Salary or allowance up to (PHP)'), '10000');
    await u.type(screen.getByLabelText('Application deadline'), iso(20));
    await u.click(screen.getByRole('button', { name: 'Publish posting' }));
    await u.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Publish' }));
    await waitFor(() => expect(postingService.create).toHaveBeenCalled());
    expect(postingService.create.mock.calls[0][0]).toMatchObject({
      title: 'Data Analyst', opportunityType: 'job', employmentType: 'full_time', workArrangement: 'remote', workLocation: 'Remote office, Test City, Test Province',
      requiredSkills: ['SQL', 'Excel'], salaryFrom: 5000, salaryTo: 10000, deadline: iso(20), availablePositions: null, publish: true,
    });
    expect(await screen.findByText(/Posting published/)).toBeInTheDocument();
  });

  it('requires both numeric compensation bounds in ascending order', async () => {
    renderAt('/employer/postings/new');
    const u = userEvent.setup();
    const from = await screen.findByLabelText('Salary or allowance starts from (PHP)');
    const to = screen.getByLabelText('Salary or allowance up to (PHP)');
    expect(from).toHaveAttribute('type', 'number');
    expect(to).toHaveAttribute('type', 'number');
    await u.type(from, '5000');
    await u.click(screen.getByRole('button', { name: 'Save as draft' }));
    expect(await screen.findByText('Enter both amounts to set a range.')).toBeInTheDocument();
    expect(postingService.create).not.toHaveBeenCalled();

    await u.type(to, '4000');
    await u.click(screen.getByRole('button', { name: 'Save as draft' }));
    expect(await screen.findByText('The upper amount must be at least the starting amount.')).toBeInTheDocument();
    expect(postingService.create).not.toHaveBeenCalled();
  });

  it('converts an existing text-only amount into numeric bounds when editing', async () => {
    postingService.get.mockResolvedValue({ posting: stored({ salaryOrAllowance: 'PHP 5,000 monthly allowance' }) });
    renderAt('/employer/postings/5/edit');
    expect(await screen.findByLabelText('Salary or allowance starts from (PHP)')).toHaveValue(5000);
    expect(screen.getByLabelText('Salary or allowance up to (PHP)')).toHaveValue(5000);
  });

  it('shows server-side field errors next to the fields', async () => {
    postingService.create.mockRejectedValue({ response: { status: 400, data: { code: 'VALIDATION_ERROR', message: 'Please correct the highlighted fields.', errors: { title: 'Title must be 200 characters or fewer.' } } } });
    renderAt('/employer/postings/new');
    const u = userEvent.setup();
    await u.type(await screen.findByLabelText('Job or internship title'), 'Ok');
    await u.selectOptions(screen.getByLabelText('Category'), 'job');
    await u.click(screen.getByRole('button', { name: 'Save as draft' }));
    await u.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Save draft' }));
    expect(await screen.findByText('Title must be 200 characters or fewer.')).toBeInTheDocument();
  });
});

describe('posting form (edit)', () => {
  it('prefills a published posting, offers only Save changes, and keeps it complete', async () => {
    postingService.get.mockResolvedValue({ posting: stored() });
    postingService.update.mockResolvedValue({ posting: stored() });
    renderAt('/employer/postings/5/edit');
    const u = userEvent.setup();
    expect(await screen.findByLabelText('Job or internship title')).toHaveValue('Web Intern');
    expect(screen.getByLabelText('Qualifications')).toHaveValue('JS');
    expect(screen.queryByRole('button', { name: 'Publish posting' })).toBeNull();
    expect(screen.queryByRole('button', { name: /draft/i })).toBeNull();

    await u.clear(screen.getByLabelText('Qualifications'));
    await u.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Qualifications are required before publishing.')).toBeInTheDocument();
    expect(postingService.update).not.toHaveBeenCalled();

    await u.type(screen.getByLabelText('Qualifications'), 'JS and SQL');
    await u.click(screen.getByRole('button', { name: 'Save changes' }));
    await u.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(postingService.update).toHaveBeenCalledWith('5', expect.objectContaining({ qualifications: 'JS and SQL' })));
  });

  it('lets a draft be saved or published, and locks the category once students have applied', async () => {
    postingService.get.mockResolvedValue({ posting: stored({ postingStatus: 'draft', displayStatus: 'draft', applicantCount: 0 }) });
    const { unmount } = renderAt('/employer/postings/5/edit');
    expect(await screen.findByRole('button', { name: 'Save draft' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Publish posting' })).toBeInTheDocument();
    unmount();

    postingService.get.mockResolvedValue({ posting: stored({ applicantCount: 4 }) });
    renderAt('/employer/postings/5/edit');
    expect(await screen.findByLabelText('Category')).toBeDisabled();
    expect(screen.getByText(/students have already applied/)).toBeInTheDocument();
  });
});

describe('manage postings', () => {
  const rows = [
    row({ id: 1, title: 'Open One', applicantCount: 3, pendingCount: 2 }),
    row({ id: 2, title: 'Draft One', postingStatus: 'draft', displayStatus: 'draft', deadline: null, employmentType: null }),
    row({ id: 3, title: 'Closed One', postingStatus: 'closed', displayStatus: 'closed', deadline: iso(5) }),
    row({ id: 4, title: 'Expired One', postingStatus: 'closed', displayStatus: 'closed', deadline: iso(-3) }),
  ];
  const rowFor = async (title) => (await within(await screen.findByRole('table')).findByText(title)).closest('tr');

  beforeEach(() => postingService.list.mockResolvedValue(list(rows)));

  it('shows status, deadline, applicant counts and only the actions that make sense for each status', async () => {
    renderAt('/employer/postings');
    const open = within(await rowFor('Open One'));
    expect(open.getByText('Open', { selector: '.badge' })).toBeInTheDocument();
    expect(open.getByText('2 pending')).toBeInTheDocument();
    expect(open.getByRole('button', { name: /Close Open One/ })).toBeInTheDocument();
    expect(open.queryByRole('button', { name: /Delete/ })).toBeNull();   // has applicants, so cannot be deleted
    expect(open.getByRole('link', { name: /Edit Open One/ })).toHaveAttribute('href', '/employer/postings/1/edit');

    const draft = within(await rowFor('Draft One'));
    expect(draft.getByRole('button', { name: /Publish Draft One/ })).toBeInTheDocument();
    expect(draft.getByRole('button', { name: /Delete Draft One/ })).toBeInTheDocument();
    expect(draft.queryByRole('link', { name: /View/ })).toBeNull();      // drafts are not public

    expect(within(await rowFor('Closed One')).getByRole('button', { name: /Reopen/ })).toBeInTheDocument();
  });

  it('filters through the API', async () => {
    renderAt('/employer/postings');
    const u = userEvent.setup();
    await rowFor('Open One');
    await u.selectOptions(screen.getByLabelText('Filter by status'), 'draft');
    await waitFor(() => expect(postingService.list).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'draft' })));
    await u.selectOptions(screen.getByLabelText('Filter by category'), 'internship');
    await waitFor(() => expect(postingService.list).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'draft', type: 'internship' })));
    await u.type(screen.getByLabelText('Search postings'), 'web');
    await waitFor(() => expect(postingService.list).toHaveBeenLastCalledWith(expect.objectContaining({ search: 'web' })));
  });

  it('asks for confirmation before closing, then closes', async () => {
    postingService.setStatus.mockResolvedValue({ posting: {} });
    renderAt('/employer/postings');
    const u = userEvent.setup();
    await u.click(within(await rowFor('Open One')).getByRole('button', { name: /Close Open One/ }));
    const dialog = await screen.findByRole('dialog');
    expect(postingService.setStatus).not.toHaveBeenCalled();
    await u.click(within(dialog).getByRole('button', { name: 'Close posting' }));
    await waitFor(() => expect(postingService.setStatus).toHaveBeenCalledWith(1, 'closed'));
    expect(await screen.findByText('Posting closed.')).toBeInTheDocument();
  });

  it('publishes a draft and shows the server\'s reason (with an edit link) when it is incomplete', async () => {
    postingService.setStatus.mockRejectedValue({ response: { status: 400, data: { message: 'Please correct the highlighted fields.', code: 'VALIDATION_ERROR', errors: { description: 'Description is required before publishing.' } } } });
    renderAt('/employer/postings');
    const u = userEvent.setup();
    await u.click(within(await rowFor('Draft One')).getByRole('button', { name: /Publish Draft One/ }));
    const dialog = await screen.findByRole('dialog');
    await u.click(within(dialog).getByRole('button', { name: 'Publish' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Please correct the highlighted fields.');
    expect(within(dialog).getByRole('link', { name: 'Edit the posting' })).toHaveAttribute('href', '/employer/postings/2/edit');
  });

  it('reopens a still-valid posting directly, but asks for a new deadline when the old one has passed', async () => {
    postingService.setStatus.mockResolvedValue({ posting: {} });
    renderAt('/employer/postings');
    const u = userEvent.setup();
    await u.click(within(await rowFor('Closed One')).getByRole('button', { name: /Reopen/ }));
    await u.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Reopen' }));
    await waitFor(() => expect(postingService.setStatus).toHaveBeenCalledWith(3, 'open'));

    await u.click(within(await rowFor('Expired One')).getByRole('button', { name: /Reopen/ }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/passed its deadline/)).toBeInTheDocument();
    const date = within(dialog).getByLabelText('New application deadline');
    await u.clear(date);
    await u.type(date, iso(30));
    await u.click(within(dialog).getByRole('button', { name: 'Reopen' }));
    await waitFor(() => expect(postingService.setStatus).toHaveBeenLastCalledWith(4, 'open', iso(30)));
  });

  it('deletes only after confirmation', async () => {
    postingService.remove.mockResolvedValue({});
    renderAt('/employer/postings');
    const u = userEvent.setup();
    await u.click(within(await rowFor('Draft One')).getByRole('button', { name: /Delete Draft One/ }));
    const dialog = await screen.findByRole('dialog');
    expect(postingService.remove).not.toHaveBeenCalled();
    await u.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(postingService.remove).not.toHaveBeenCalled();
    await u.click(within(await rowFor('Draft One')).getByRole('button', { name: /Delete Draft One/ }));
    await u.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(postingService.remove).toHaveBeenCalledWith(2));
  });

  it('shows a helpful empty state', async () => {
    postingService.list.mockResolvedValue(list([]));
    renderAt('/employer/postings');
    expect(await screen.findByText(/You have no postings yet/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Create your first posting' })).toHaveAttribute('href', '/employer/postings/new');
  });
});

describe('employer dashboard', () => {
  const stats = { totalJobPostings: 4, totalInternshipPostings: 3, activePostings: 5, closedPostings: 1, draftPostings: 1, totalApplications: 9, pending: 4, shortlisted: 2, accepted: 2, rejected: 1 };

  it('shows every required statistic and the recent applications', async () => {
    postingService.dashboard.mockResolvedValue({ stats, recentApplications: [{ id: 1, reference: 'CIJ-1', status: 'pending', appliedAt: '2026-06-01T08:00:00Z', jobId: 5, jobTitle: 'Web Intern', studentName: 'Ana Cruz' }] });
    renderAt('/employer/dashboard');
    expect(await screen.findByRole('heading', { name: 'Welcome, Eva' })).toBeInTheDocument();
    const val = (label) => within(screen.getAllByRole('region').find((r) => within(r).queryByText(label))).getByText(label).parentElement;
    expect(val('Job postings')).toHaveTextContent('4');
    expect(val('Internship postings')).toHaveTextContent('3');
    expect(val('Active postings')).toHaveTextContent('5');
    expect(val('Closed postings')).toHaveTextContent('1');
    expect(val('Applications received')).toHaveTextContent('9');
    expect(val('Pending')).toHaveTextContent('4');
    expect(val('Shortlisted')).toHaveTextContent('2');
    expect(val('Accepted')).toHaveTextContent('2');
    expect(val('Rejected')).toHaveTextContent('1');
    expect(screen.getByText('Ana Cruz')).toBeInTheDocument();
    expect(screen.getByText('CIJ-1')).toBeInTheDocument();
    expect(screen.getByText('Active postings').closest('a')).toHaveAttribute('href', '/employer/postings?status=open');
  });

  it('shows an empty state when there are no applications', async () => {
    postingService.dashboard.mockResolvedValue({ stats: { ...stats, totalApplications: 0 }, recentApplications: [] });
    renderAt('/employer/dashboard');
    expect(await screen.findByText(/No applications yet/)).toBeInTheDocument();
  });
});

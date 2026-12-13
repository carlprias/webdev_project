import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../services/authService', () => ({ authService: { me: vi.fn(), logout: vi.fn(), register: vi.fn(), publicSettings: vi.fn() } }));
vi.mock('../services/adminService', () => ({
  adminService: {
    getUser: vi.fn(), updateUser: vi.fn(),
    dashboard: vi.fn(), listJobs: vi.fn(), getJob: vi.fn(), removeJob: vi.fn(), restoreJob: vi.fn(), deleteJob: vi.fn(), listApplications: vi.fn(), statusChanges: vi.fn(),
    activityLogs: vi.fn(), getSettings: vi.fn(), updateSettings: vi.fn(), closeExpired: vi.fn(), sendReminders: vi.fn(), listUsers: vi.fn(),
  },
}));
vi.mock('../services/postingService', () => ({ postingService: { setStatus: vi.fn(), update: vi.fn(), get: vi.fn(), list: vi.fn(), dashboard: vi.fn() } }));
vi.mock('../services/applicationService', () => ({ applicationService: { get: vi.fn(), setResubmission: vi.fn() } }));
vi.mock('../services/philippineLocationService', () => ({
  listProvinces: vi.fn().mockResolvedValue([{ code: 'P1', name: 'Test Province', parentType: 'province' }]),
  listCities: vi.fn().mockResolvedValue([{ code: 'C1', name: 'Test City' }]),
  listBarangays: vi.fn().mockResolvedValue([{ code: 'B1', name: 'Test Barangay' }]),
}));

import { authService } from '../services/authService';
import { adminService } from '../services/adminService';
import { postingService } from '../services/postingService';
import { applicationService } from '../services/applicationService';
import UserDetailModal from '../components/admin/UserDetailModal';
import { AuthProvider } from '../contexts/AuthContext';
import AppRoutes from '../routes/AppRoutes';

const person = (role) => ({ id: 7, firstName: 'Ada', lastName: 'Min', middleName: null, email: 'a@x.com', role, address: 'x', city: 'y', contactNumber: '0917', sex: 'female', age: 30 });
const renderAt = (path, role = 'admin') => {
  authService.me.mockResolvedValue({ user: person(role) });
  return render(<MemoryRouter initialEntries={[path]}><AuthProvider><AppRoutes /></AuthProvider></MemoryRouter>);
};
const iso = (o) => { const d = new Date(); d.setDate(d.getDate() + o); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const pg = (n, p = 1, tp = 1) => ({ page: p, limit: 10, total: n, totalPages: tp });

beforeEach(() => { vi.clearAllMocks(); authService.publicSettings.mockResolvedValue({ registrationEnabled: true }); });

describe('navigation and access', () => {
  it('administrators get every monitoring page in the sidebar', async () => {
    adminService.dashboard.mockResolvedValue({ users: {}, postings: {}, applications: {}, lastSevenDays: {}, topPostings: [], recentActivity: [] });
    renderAt('/admin/dashboard');
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    for (const l of ['Dashboard', 'Users', 'Staff and employers', 'Jobs and internships', 'Applications', 'Activity log', 'System settings', 'Account settings']) expect(within(nav).getByText(l)).toBeInTheDocument();
  });
  it('students and employers cannot open admin pages', async () => {
    postingService.dashboard.mockResolvedValue({ stats: {}, recentApplications: [] });
    renderAt('/admin/system', 'employer');
    expect(await screen.findByRole('heading', { name: /Welcome, Ada/ })).toBeInTheDocument();
    expect(adminService.getSettings).not.toHaveBeenCalled();
  });
});

describe('dashboard', () => {
  const data = {
    users: { total: 20, students: 15, employers: 4, admins: 1, inactive: 1 },
    postings: { total: 12, jobs: 7, internships: 5, open: 6, closed: 4, drafts: 1, scheduled: 1, removed: 1, closingSoon: 3 },
    applications: { total: 40, pending: 20, shortlisted: 10, accepted: 6, rejected: 4 },
    lastSevenDays: { newUsers: 5, newApplications: 9, newPostings: 2 },
    topPostings: [{ id: 3, title: 'Web Intern', organizationName: 'Acme', applicants: 8 }],
    recentActivity: [{ id: 1, action: 'POSTING_REMOVED', description: 'Removed posting #3', createdAt: new Date().toISOString(), user: { name: 'Ada Min', role: 'admin' } }, { id: 2, action: 'POSTING_AUTO_CLOSED', description: 'Closed', createdAt: new Date().toISOString(), user: null }],
  };
  it('shows every required statistic with links, the status breakdown, top postings and recent activity', async () => {
    adminService.dashboard.mockResolvedValue(data);
    renderAt('/admin/dashboard');
    expect(await screen.findByRole('heading', { name: 'Welcome, Ada' })).toBeInTheDocument();
    const statGroups = screen.getByRole('region', { name: 'Users' }).parentElement;
    expect(statGroups).toHaveClass('admin-stat-groups');
    expect(within(statGroups).getAllByRole('region')).toHaveLength(3);
    expect(screen.getByRole('region', { name: 'Applications' }).querySelector('.admin-applications-stat-grid')).not.toBeNull();
    const val = (region, label) => within(screen.getByRole('region', { name: region })).getByText(label).parentElement;
    expect(val('Users', 'Registered')).toHaveTextContent('20');
    expect(val('Users', 'Student')).toHaveTextContent('15');
    expect(val('Users', 'Staff and Employer')).toHaveTextContent('4');
    expect(val('Users', 'Administrator')).toHaveTextContent('1');
    expect(val('Postings', 'Job Postings')).toHaveTextContent('7');
    expect(val('Postings', 'Internship')).toHaveTextContent('5');
    expect(val('Postings', 'Open')).toHaveTextContent('6');
    expect(val('Postings', 'Closed')).toHaveTextContent('4');
    expect(val('Applications', 'Total Applications')).toHaveTextContent('40');
    for (const [l, n] of [['Pending', '20'], ['Shortlisted', '10'], ['Accepted', '6'], ['Rejected', '4']]) expect(val('Applications', l)).toHaveTextContent(n);
    expect(within(screen.getByRole('region', { name: 'Postings' })).getByText('Open').closest('a')).toHaveAttribute('href', '/admin/postings?status=open');
    expect(within(screen.getByRole('region', { name: 'Applications' })).getByText('Pending').closest('a')).toHaveAttribute('href', '/admin/applications?status=pending');

    const bars = screen.getByRole('list', { name: 'Applications by status' });
    expect(within(bars).getByText(/20/)).toBeInTheDocument();
    expect(within(bars).getByText('(50%)')).toBeInTheDocument();
    expect(screen.getByText('Postings closing within a week').nextSibling).toHaveTextContent('3');
    expect(screen.getByRole('link', { name: 'Web Intern' })).toHaveAttribute('href', '/admin/postings/3');
    expect(screen.getByText('Posting removed', { selector: '.chip' })).toBeInTheDocument();
    expect(screen.getByText('System')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View the full activity log' })).toHaveAttribute('href', '/admin/activity');

    expect(screen.queryByRole('button', { name: 'Create account' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Create student account' }));
    expect(await screen.findByRole('heading', { name: 'Create student account' })).toBeInTheDocument();
  });
  it('handles an empty system', async () => {
    adminService.dashboard.mockResolvedValue({ ...data, applications: { total: 0, pending: 0, shortlisted: 0, accepted: 0, rejected: 0 }, topPostings: [], recentActivity: [] });
    renderAt('/admin/dashboard');
    expect(await screen.findByText('No applications have been submitted yet.')).toBeInTheDocument();
    expect(screen.getByText('No activity has been recorded yet.')).toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Applications by status' })).getAllByText('(0%)')).toHaveLength(4);
  });
});

describe('admin account information', () => {
  it('uses the student registration fields and submits the date and location details', async () => {
    const user = {
      id: 12, firstName: 'Ada', middleName: 'M', lastName: 'Min', email: 'ada@example.com',
      role: 'student', roles: ['student'], accountStatus: 'active', employerStatus: null,
      hasPhoto: true, hasLogo: true, organizationName: 'Ada Studio',
      dateOfBirth: '2000-01-02', address: 'Test Barangay, Test Province', city: 'Test City',
      contactNumber: '09171234567', sex: 'female', age: 26,
    };
    adminService.getUser.mockResolvedValue({ user });
    adminService.updateUser.mockResolvedValue({ message: 'User updated.', user });
    const userActions = userEvent.setup();
    render(<MemoryRouter><UserDetailModal userId={user.id} currentUserId={99} onClose={vi.fn()} onChanged={vi.fn()} /></MemoryRouter>);

    await screen.findByRole('heading', { name: 'Edit information' });
    expect(screen.getByText('Student', { selector: '.badge-role' })).toHaveClass('badge-role-student');
    expect(screen.getByRole('img', { name: 'Ada Min' })).toHaveAttribute('src', '/api/files/photo/12');
    expect(screen.getByRole('img', { name: 'Ada Studio' })).toHaveAttribute('src', '/api/admin/users/12/logo');
    await waitFor(() => {
      expect(screen.getByLabelText('Province')).toHaveValue('P1');
      expect(screen.getByLabelText('City/Municipality')).toHaveValue('C1');
      expect(screen.getByLabelText('Barangay')).toHaveValue('B1');
    });
    expect(screen.getByLabelText('Date of birth')).toHaveValue('2000-01-02');
    expect(screen.queryByLabelText('Age')).toBeNull();

    await userActions.clear(screen.getByLabelText('First name'));
    await userActions.type(screen.getByLabelText('First name'), 'Ada-Marie');
    await userActions.click(screen.getByRole('button', { name: 'Save changes' }));
    const dialogs = await screen.findAllByRole('dialog');
    await userActions.click(within(dialogs.at(-1)).getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(adminService.updateUser).toHaveBeenCalledWith(user.id, expect.objectContaining({
      firstName: 'Ada-Marie',
      dateOfBirth: '2000-01-02',
      province: 'Test Province',
      city: 'Test City',
      barangay: 'Test Barangay',
    })));
  });
});

describe('postings oversight', () => {
  const row = (o = {}) => ({ id: 1, title: 'Web Intern', opportunityType: 'internship', employmentType: 'internship', deadline: iso(3), openingDate: iso(-5), postingStatus: 'open', displayStatus: 'open', daysLeft: 3, organization: { id: 3, name: 'Acme' }, applicantCount: 4, pendingCount: 2, removalReason: null, ...o });
  const rows = [row(), row({ id: 2, title: 'Old Job', opportunityType: 'job', employmentType: 'full_time', postingStatus: 'closed', displayStatus: 'closed', deadline: iso(-4), daysLeft: -4, applicantCount: 0, pendingCount: 0 }),
    row({ id: 3, title: 'Bad Posting', postingStatus: 'closed', displayStatus: 'removed', removalReason: 'Misleading pay', applicantCount: 1, pendingCount: 0 })];
  beforeEach(() => adminService.listJobs.mockResolvedValue({ postings: rows, pagination: pg(3) }));
  const rowFor = async (t) => (await within(await screen.findByRole('table')).findByText(t)).closest('tr');

  it('lists every posting with organization, status, deadline, applicants and the right actions per status', async () => {
    renderAt('/admin/postings');
    const open = within(await rowFor('Web Intern'));
    expect(open.getByText('Acme', { exact: false })).toBeInTheDocument();
    expect(open.getByText('Open', { selector: '.badge' })).toBeInTheDocument();
    expect(open.getByText('3 days left')).toBeInTheDocument();
    expect(open.getByRole('link', { name: /View 4 applications to Web Intern/ })).toHaveAttribute('href', '/admin/applications?jobId=1');
    const deleteIcon = open.getByRole('button', { name: 'Delete permanently Web Intern' });
    const moreActions = open.getByRole('button', { name: 'More actions for Web Intern' });
    const view = open.getByRole('link', { name: 'View' });
    expect(deleteIcon.compareDocumentPosition(moreActions) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(moreActions.compareDocumentPosition(view) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(open.queryByRole('link', { name: 'Edit Web Intern' })).toBeNull();
    await userEvent.click(moreActions);
    const menu = within(await screen.findByRole('menu', { name: 'Actions for Web Intern' }));
    expect(menu.getByRole('menuitem', { name: 'Edit' })).toHaveAttribute('href', '/admin/postings/1/edit');
    expect(menu.getByRole('menuitem', { name: 'Close' })).toBeInTheDocument();
    expect(menu.getByRole('menuitem', { name: 'Remove' })).toBeInTheDocument();
    expect(within(await rowFor('Old Job')).getByRole('button', { name: 'More actions for Old Job' })).toBeInTheDocument();
    const removed = within(await rowFor('Bad Posting'));
    expect(removed.getByText('Removed', { selector: '.badge' })).toBeInTheDocument();
    expect(removed.getByText(/Removed: Misleading pay/)).toBeInTheDocument();
    await userEvent.click(removed.getByRole('button', { name: 'More actions for Bad Posting' }));
    expect(within(await screen.findByRole('menu', { name: 'Actions for Bad Posting' })).getByRole('menuitem', { name: 'Restore' })).toBeInTheDocument();
  });

  it('search, company, category, status, deadline and sort go to the API', async () => {
    renderAt('/admin/postings');
    const u = userEvent.setup();
    await rowFor('Web Intern');
    const last = () => adminService.listJobs.mock.calls.at(-1)[0];
    await u.selectOptions(screen.getByLabelText('Filter by category'), 'internship'); await waitFor(() => expect(last().type).toBe('internship'));
    await u.selectOptions(screen.getByLabelText('Filter by status'), 'removed'); await waitFor(() => expect(last().status).toBe('removed'));
    await u.selectOptions(screen.getByLabelText('Monitor deadlines'), '7'); await waitFor(() => expect(last().deadlineWithin).toBe('7'));
    await u.selectOptions(screen.getByLabelText('Sort by'), 'applicants'); await waitFor(() => expect(last().sort).toBe('applicants'));
    await u.type(screen.getByLabelText('Search postings by title'), 'web'); await waitFor(() => expect(last().q).toBe('web'));
  });

  it('removing needs a reason of at least five characters, and sends it', async () => {
    adminService.removeJob.mockResolvedValue({ posting: {} });
    renderAt('/admin/postings');
    const u = userEvent.setup();
    await u.click(within(await rowFor('Web Intern')).getByRole('button', { name: 'More actions for Web Intern' }));
    await u.click(within(await screen.findByRole('menu', { name: 'Actions for Web Intern' })).getByRole('menuitem', { name: 'Remove' }));
    const dialog = await screen.findByRole('dialog');
    const confirm = within(dialog).getByRole('button', { name: 'Remove posting' });
    expect(confirm).toBeDisabled();
    await u.type(within(dialog).getByLabelText(/Reason/), 'Spam');
    expect(confirm).toBeDisabled();
    await u.type(within(dialog).getByLabelText(/Reason/), ' content here');
    expect(within(dialog).getByLabelText(/Reason/)).toHaveValue('Spam content here');   // focus stays in the field while typing
    expect(confirm).toBeEnabled();
    await u.click(confirm);
    await waitFor(() => expect(adminService.removeJob).toHaveBeenCalledWith(1, 'Spam content here'));
    expect(await screen.findByText(/The employer was told why/)).toBeInTheDocument();
  });

  it('restores a removed posting after confirmation', async () => {
    adminService.restoreJob.mockResolvedValue({ posting: {} });
    renderAt('/admin/postings');
    const u = userEvent.setup();
    await u.click(within(await rowFor('Bad Posting')).getByRole('button', { name: 'More actions for Bad Posting' }));
    await u.click(within(await screen.findByRole('menu', { name: 'Actions for Bad Posting' })).getByRole('menuitem', { name: 'Restore' }));
    await u.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Restore' }));
    await waitFor(() => expect(adminService.restoreJob).toHaveBeenCalledWith(3));
  });

  it('permanently deletes a posting and confirms its applications will also be removed', async () => {
    adminService.deleteJob.mockResolvedValue({ posting: { id: 1 } });
    renderAt('/admin/postings');
    const u = userEvent.setup();
    await u.click(within(await rowFor('Web Intern')).getByRole('button', { name: 'Delete permanently Web Intern' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/applications, submitted documents, and saved opportunities/)).toBeInTheDocument();
    await u.click(within(dialog).getByRole('button', { name: 'Delete permanently' }));
    await waitFor(() => expect(adminService.deleteJob).toHaveBeenCalledWith(1));
    expect(await screen.findByText('Posting permanently deleted.')).toBeInTheDocument();
  });

  it('closes after confirmation, and reopening an expired posting asks for a new deadline', async () => {
    postingService.setStatus.mockResolvedValue({ posting: {} });
    renderAt('/admin/postings');
    const u = userEvent.setup();
    await u.click(within(await rowFor('Web Intern')).getByRole('button', { name: 'More actions for Web Intern' }));
    await u.click(within(await screen.findByRole('menu', { name: 'Actions for Web Intern' })).getByRole('menuitem', { name: 'Close' }));
    await u.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Close posting' }));
    await waitFor(() => expect(postingService.setStatus).toHaveBeenCalledWith(1, 'closed'));
    await u.click(within(await rowFor('Old Job')).getByRole('button', { name: 'More actions for Old Job' }));
    await u.click(within(await screen.findByRole('menu', { name: 'Actions for Old Job' })).getByRole('menuitem', { name: 'Reopen' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/passed its deadline/)).toBeInTheDocument();
    const date = within(dialog).getByLabelText('New application deadline');
    await u.clear(date); await u.type(date, iso(30));
    await u.click(within(dialog).getByRole('button', { name: 'Reopen' }));
    await waitFor(() => expect(postingService.setStatus).toHaveBeenLastCalledWith(2, 'open', iso(30)));
  });

  it('shows server errors inside the dialog', async () => {
    adminService.removeJob.mockRejectedValue({ response: { status: 409, data: { code: 'ALREADY_REMOVED', message: 'This posting has already been removed.' } } });
    renderAt('/admin/postings');
    const u = userEvent.setup();
    await u.click(within(await rowFor('Web Intern')).getByRole('button', { name: 'More actions for Web Intern' }));
    await u.click(within(await screen.findByRole('menu', { name: 'Actions for Web Intern' })).getByRole('menuitem', { name: 'Remove' }));
    const d = await screen.findByRole('dialog');
    await u.type(within(d).getByLabelText(/Reason/), 'Valid reason');
    await u.click(within(d).getByRole('button', { name: 'Remove posting' }));
    expect(await within(d).findByRole('alert')).toHaveTextContent('already been removed');
  });

  it('has a retryable error and an empty state', async () => {
    adminService.listJobs.mockRejectedValueOnce({ response: { status: 500, data: { message: 'Something went wrong on our side.' } } });
    renderAt('/admin/postings');
    const u = userEvent.setup();
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong');
    adminService.listJobs.mockResolvedValueOnce({ postings: [], pagination: pg(0) });
    await u.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No postings match these filters.')).toBeInTheDocument();
  });
});

describe('posting detail and admin edit', () => {
  const posting = { id: 1, title: 'Web Intern', opportunityType: 'internship', employmentType: 'internship', description: 'Build things', responsibilities: 'Code', qualifications: 'JS', educationalRequirements: 'BS IT',
    requiredSkills: ['JS'], requiredDocuments: ['Resume'], workLocation: 'Campus', workArrangement: 'hybrid', salaryOrAllowance: 'PHP 5,000', internshipDuration: null, availablePositions: 2, openingDate: iso(-5), deadline: iso(10),
    postingStatus: 'open', displayStatus: 'open', createdAt: new Date().toISOString(), applicantCount: 4, pendingCount: 1, organization: { id: 3, name: 'Acme', contactEmail: 'hr@acme.test' }, removal: null };

  it('shows everything about the posting with the management actions', async () => {
    adminService.getJob.mockResolvedValue({ posting });
    renderAt('/admin/postings/1');
    expect(await screen.findByRole('heading', { name: 'Web Intern' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'hr@acme.test' })).toHaveAttribute('href', 'mailto:hr@acme.test');
    for (const h of ['Description', 'Responsibilities', 'Qualifications', 'Educational requirements', 'Required skills', 'Required documents', 'At a glance']) expect(screen.getByRole('heading', { name: h })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View applications' })).toHaveAttribute('href', '/admin/applications?jobId=1');
    await userEvent.click(screen.getByRole('button', { name: 'More actions for Web Intern' }));
    const menu = within(await screen.findByRole('menu', { name: 'Actions for Web Intern' }));
    expect(menu.getByRole('menuitem', { name: 'Edit' })).toHaveAttribute('href', '/admin/postings/1/edit');
    expect(menu.getByRole('menuitem', { name: 'Remove' })).toBeInTheDocument();
  });
  it('shows who removed a posting and why', async () => {
    adminService.getJob.mockResolvedValue({ posting: { ...posting, displayStatus: 'removed', removal: { removedAt: new Date().toISOString(), reason: 'Misleading pay', removedBy: 'Ada Min' } } });
    renderAt('/admin/postings/1');
    expect(await screen.findByText(/Reason: Misleading pay/)).toBeInTheDocument();
    expect(screen.getByText(/by Ada Min/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'More actions for Web Intern' }));
    expect(within(await screen.findByRole('menu', { name: 'Actions for Web Intern' })).getByRole('menuitem', { name: 'Restore' })).toBeInTheDocument();
  });
  it('an administrator edits through the same form and saves with the posting endpoint', async () => {
    adminService.getJob.mockResolvedValue({ posting });
    postingService.update.mockResolvedValue({ posting });
    renderAt('/admin/postings/1/edit');
    const u = userEvent.setup();
    expect(await screen.findByText(/editing this posting as an administrator/)).toBeInTheDocument();
    const quals = screen.getByLabelText('Qualifications');
    await u.clear(quals); await u.type(quals, 'JS and SQL');
    await u.click(screen.getByRole('button', { name: 'Save changes' }));
    await u.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(postingService.update).toHaveBeenCalledWith('1', expect.objectContaining({ qualifications: 'JS and SQL' })));
  });
  it('handles an unknown posting', async () => {
    adminService.getJob.mockRejectedValue({ response: { status: 404, data: { message: 'Posting not found.' } } });
    renderAt('/admin/postings/99');
    expect(await screen.findByRole('heading', { name: 'Posting not found' })).toBeInTheDocument();
  });
});

describe('employers see removals', () => {
  it('a removed posting shows the reason and offers no actions', async () => {
    postingService.list.mockResolvedValue({ postings: [{ id: 3, title: 'Bad Posting', opportunityType: 'job', employmentType: 'full_time', deadline: iso(5), openingDate: iso(-1), postingStatus: 'closed', displayStatus: 'removed', applicantCount: 1, pendingCount: 0, removalReason: 'Misleading pay' }], pagination: pg(1) });
    renderAt('/employer/postings', 'employer');
    const tr = (await within(await screen.findByRole('table')).findByText('Bad Posting')).closest('tr');
    expect(within(tr).getByText('Removed', { selector: '.badge' })).toBeInTheDocument();
    expect(within(tr).getByText(/Removed by an administrator: Misleading pay/)).toBeInTheDocument();
    expect(within(tr).getByText('No actions available')).toBeInTheDocument();
    expect(within(tr).queryByRole('button')).toBeNull();
  });
  it('editing a removed posting explains why it cannot be edited', async () => {
    postingService.get.mockResolvedValue({ posting: { id: 3, title: 'Bad', postingStatus: 'closed', removedAt: new Date().toISOString(), removalReason: 'Misleading pay' } });
    renderAt('/employer/postings/3/edit', 'employer');
    expect(await screen.findByRole('heading', { name: 'Posting removed' })).toBeInTheDocument();
    expect(screen.getByText(/Misleading pay/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Save/ })).toBeNull();
  });
});

describe('application monitoring', () => {
  const appRow = (o = {}) => ({ id: 11, reference: 'CIJ-2026-ABC123', status: 'pending', appliedAt: new Date().toISOString(), lastStatusUpdate: new Date().toISOString(), job: { id: 5, title: 'Web Intern' }, organization: { id: 3, name: 'Acme', hasLogo: false }, applicant: { id: 30, name: 'Ben Lim', email: 'ben@x.com', contactNumber: '0917' }, resubmissionAllowed: false, ...o });
  const counts = { all: 3, pending: 1, shortlisted: 1, accepted: 1, rejected: 0 };
  beforeEach(() => adminService.listApplications.mockResolvedValue({ applications: [appRow(), appRow({ id: 12, reference: 'CIJ-2026-XYZ789', status: 'accepted', applicant: { id: 31, name: 'Cy Tan', email: 'cy@x.com', contactNumber: '0918' } })], counts, pagination: pg(2) }));

  it('lists all applications with applicant, opportunity, status and a link to each', async () => {
    renderAt('/admin/applications');
    const tr = (await within(await screen.findByRole('table')).findByText('Ben Lim')).closest('tr');
    expect(within(tr).getByText('ben@x.com')).toBeInTheDocument();
    expect(within(tr).getByText('Web Intern')).toBeInTheDocument();
    expect(within(tr).getByText('CIJ-2026-ABC123')).toBeInTheDocument();
    expect(within(tr).getByText('Pending', { selector: '.badge' })).toBeInTheDocument();
    expect(within(tr).getByRole('link', { name: 'View application CIJ-2026-ABC123' })).toHaveAttribute('href', '/admin/applications/11');
  });
  it('filters by status, search, sort, and shows chips for opportunity and student filters', async () => {
    renderAt('/admin/applications?jobId=5&studentId=30');
    const u = userEvent.setup();
    await screen.findByRole('table');
    expect(adminService.listApplications.mock.calls[0][0]).toMatchObject({ jobId: '5', studentId: '30' });
    expect(screen.getByText(/Opportunity: Web Intern/)).toBeInTheDocument();
    expect(screen.getByText(/Student: Ben Lim/)).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Clear opportunity filter' }));
    await waitFor(() => expect(adminService.listApplications.mock.calls.at(-1)[0].jobId).toBeUndefined());
    await u.click(within(screen.getByRole('group', { name: 'Filter by status' })).getByRole('button', { name: /Accepted/ }));
    await waitFor(() => expect(adminService.listApplications).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'accepted' })));
    await u.selectOptions(screen.getByLabelText('Sort by'), 'name'); await waitFor(() => expect(adminService.listApplications.mock.calls.at(-1)[0].sort).toBe('name'));
    await u.type(screen.getByLabelText('Search applications'), 'ben'); await waitFor(() => expect(adminService.listApplications.mock.calls.at(-1)[0].q).toBe('ben'));
  });
  it('the status changes view shows who changed what, when, with remarks, and filters', async () => {
    adminService.statusChanges.mockResolvedValue({ changes: [
      { id: 1, previousStatus: 'pending', newStatus: 'shortlisted', remarks: 'Great portfolio', changedAt: new Date().toISOString(), application: { id: 11, reference: 'CIJ-2026-ABC123' }, job: { id: 5, title: 'Web Intern', organizationName: 'Acme' }, student: 'Ben Lim', actor: { name: 'Eli Employer', role: 'employer' } },
      { id: 2, previousStatus: null, newStatus: 'pending', remarks: 'Application submitted', changedAt: new Date().toISOString(), application: { id: 11, reference: 'CIJ-2026-ABC123' }, job: { id: 5, title: 'Web Intern', organizationName: 'Acme' }, student: 'Ben Lim', actor: { name: 'Ben Lim', role: 'student' } },
    ], pagination: pg(2) });
    renderAt('/admin/applications?view=changes');
    const u = userEvent.setup();
    const table = await screen.findByRole('table');
    const decision = within((await within(table).findByText('Great portfolio')).closest('tr'));
    expect(decision.getByText('Eli Employer')).toBeInTheDocument();
    expect(decision.getByText('Shortlisted', { selector: '.badge' })).toBeInTheDocument();
    expect(decision.getByText('Pending', { selector: '.badge' })).toBeInTheDocument();
    expect(decision.getByRole('link', { name: 'CIJ-2026-ABC123' })).toHaveAttribute('href', '/admin/applications/11');
    const submission = within(within(table).getByText(/Submitted ·/).closest('tr'));
    expect(submission.queryByText('Application submitted')).toBeNull();              // the automatic note is not shown as a remark
    await u.selectOptions(screen.getByLabelText('Type of change'), 'decisions');
    await waitFor(() => expect(adminService.statusChanges).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'decisions' })));
    await u.selectOptions(screen.getByLabelText('New status'), 'accepted');
    await waitFor(() => expect(adminService.statusChanges).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'decisions', status: 'accepted' })));
  });
  it('the detail page shows the application and controls resubmission permission', async () => {
    applicationService.get.mockResolvedValue({ application: { ...appRow(), resubmissionAllowed: false, coverLetter: 'Dear team', hasResume: true, documents: [], history: [{ id: 1, previousStatus: null, newStatus: 'pending', remarks: null, changedAt: new Date().toISOString(), changedBy: { role: 'student', name: 'Ben Lim' } }], applicantProfile: { skills: ['SQL'], educationalBackground: [], workExperience: [], certifications: [] } } });
    applicationService.setResubmission.mockResolvedValue({});
    renderAt('/admin/applications/11');
    const u = userEvent.setup();
    expect(await screen.findByRole('heading', { name: 'CIJ-2026-ABC123' })).toBeInTheDocument();
    expect(screen.getByText('Resubmission is not allowed.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^(Accept|Reject|Shortlist)/ })).toBeNull();   // administrators monitor; they do not decide
    await u.click(screen.getByRole('button', { name: 'Allow resubmission' }));
    await waitFor(() => expect(applicationService.setResubmission).toHaveBeenCalledWith(11, true));
    expect(await screen.findByText('The student is currently allowed to resubmit.')).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Withdraw permission' }));
    await waitFor(() => expect(applicationService.setResubmission).toHaveBeenLastCalledWith(11, false));
  });
});

describe('activity log', () => {
  const logs = [{ id: 1, action: 'POSTING_REMOVED', description: 'Removed posting #3. Reason: Spam', ipAddress: '10.0.0.5', createdAt: new Date().toISOString(), user: { id: 7, name: 'Ada Min', email: 'a@x.com', role: 'admin' } },
    { id: 2, action: 'POSTING_AUTO_CLOSED', description: 'Closed automatically', ipAddress: null, createdAt: new Date().toISOString(), user: null }];
  beforeEach(() => adminService.activityLogs.mockResolvedValue({ logs, actions: ['LOGIN_SUCCESS', 'POSTING_AUTO_CLOSED', 'POSTING_REMOVED'], pagination: pg(2) }));

  it('shows when, who, what, details and IP address', async () => {
    renderAt('/admin/activity');
    const tr = (await within(await screen.findByRole('table')).findByText('Removed posting #3. Reason: Spam')).closest('tr');
    expect(within(tr).getByText('Ada Min')).toBeInTheDocument();
    expect(within(tr).getByText(/a@x.com · admin/)).toBeInTheDocument();
    expect(within(tr).getByText('Posting removed', { selector: '.chip' })).toBeInTheDocument();
    expect(within(tr).getByText('10.0.0.5')).toBeInTheDocument();
    expect(screen.getByText('System or unknown user')).toBeInTheDocument();
  });
  it('filters by search, action (choices come from the log), and date range', async () => {
    renderAt('/admin/activity');
    const u = userEvent.setup();
    await screen.findByRole('table');
    const select = screen.getByLabelText('Filter by action');
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['All actions', 'Login success', 'Posting auto closed', 'Posting removed']);
    await u.selectOptions(select, 'POSTING_REMOVED');
    await waitFor(() => expect(adminService.activityLogs).toHaveBeenLastCalledWith(expect.objectContaining({ action: 'POSTING_REMOVED', limit: 25 })));
    await u.type(screen.getByLabelText('From'), '2026-06-01'); await waitFor(() => expect(adminService.activityLogs.mock.calls.at(-1)[0].from).toBe('2026-06-01'));
    await u.type(screen.getByLabelText('To'), '2026-06-30'); await waitFor(() => expect(adminService.activityLogs.mock.calls.at(-1)[0].to).toBe('2026-06-30'));
    await u.type(screen.getByLabelText('Search the activity log'), 'spam'); await waitFor(() => expect(adminService.activityLogs.mock.calls.at(-1)[0].q).toBe('spam'));
  });
  it('empty filtered result and pagination', async () => {
    adminService.activityLogs.mockResolvedValue({ logs: [], actions: [], pagination: pg(0) });
    renderAt('/admin/activity?q=zzz');
    expect(await screen.findByText('No log entries match these filters.')).toBeInTheDocument();
  });
});

describe('system settings', () => {
  const overview = (o = {}) => ({
    settings: { registrationEnabled: true, deadlineRemindersEnabled: true },
    runtime: { environment: 'development', autoCloseIntervalMinutes: 60, reminderIntervalMinutes: 360, accessTokenMinutes: 15, maxFailedLogins: 5, lockoutMinutes: 15, uploadLimits: { resumeMB: 5, applicationFileMB: 5, imageMB: 2 } },
    lastRuns: { autoClose: { at: null, count: 0 }, reminders: { at: new Date().toISOString(), count: 3 } }, ...o,
  });
  it('shows the switches, maintenance with last runs, and the read-only configuration', async () => {
    adminService.getSettings.mockResolvedValue(overview());
    renderAt('/admin/system');
    expect(await screen.findByRole('switch', { name: /Allow new student registration/ })).toBeChecked();
    expect(screen.getByRole('switch', { name: /Send deadline reminders/ })).toBeChecked();
    expect(screen.getByText('Last run: Not run since the server started')).toBeInTheDocument();
    expect(screen.getByText(/\(3 affected\)/)).toBeInTheDocument();
    expect(screen.getByText('Login lockout').nextSibling).toHaveTextContent('after 5 wrong passwords, for 15 minutes');
  });
  it('saves a switch immediately and reflects the new state', async () => {
    adminService.getSettings.mockResolvedValue(overview());
    adminService.updateSettings.mockResolvedValue({ message: 'ok', ...overview({ settings: { registrationEnabled: false, deadlineRemindersEnabled: true } }) });
    renderAt('/admin/system');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('switch', { name: /Allow new student registration/ }));
    await waitFor(() => expect(adminService.updateSettings).toHaveBeenCalledWith({ registrationEnabled: false }));
    await waitFor(() => expect(screen.getByRole('switch', { name: /Allow new student registration/ })).not.toBeChecked());
    expect(screen.getByText('Setting saved.')).toBeInTheDocument();
  });
  it('runs maintenance on demand and reports the result; reminders are disabled while switched off', async () => {
    adminService.getSettings.mockResolvedValue(overview());
    adminService.closeExpired.mockResolvedValue({ closed: 2 });
    adminService.sendReminders.mockResolvedValue({ sent: 1 });
    const a = renderAt('/admin/system');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Close expired postings now' }));
    expect(await screen.findByText('2 expired postings were closed.')).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Send reminders now' }));
    expect(await screen.findByText('1 reminder was sent.')).toBeInTheDocument();
    a.unmount();
    adminService.getSettings.mockResolvedValue(overview({ settings: { registrationEnabled: true, deadlineRemindersEnabled: false } }));
    renderAt('/admin/system');
    expect(await screen.findByRole('button', { name: 'Send reminders now' })).toBeDisabled();
  });
  it('shows errors from the server', async () => {
    adminService.getSettings.mockResolvedValue(overview());
    adminService.updateSettings.mockRejectedValue({ response: { status: 400, data: { message: 'No settings were provided.' } } });
    renderAt('/admin/system');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('switch', { name: /Send deadline reminders/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No settings were provided.');
  });
});

describe('registration closed', () => {
  it('replaces the form with a clear notice when sign-ups are closed', async () => {
    authService.publicSettings.mockResolvedValue({ registrationEnabled: false });
    authService.me.mockRejectedValue({ response: { status: 401, data: {} } });
    render(<MemoryRouter initialEntries={['/register']}><AuthProvider><AppRoutes /></AuthProvider></MemoryRouter>);
    expect(await screen.findByText(/New student registration is currently closed/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'sign in' })).toHaveAttribute('href', '/login');
    expect(screen.queryByRole('button', { name: 'Create account' })).toBeNull();
  });
});

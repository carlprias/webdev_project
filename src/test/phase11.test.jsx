import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../services/authService', () => ({ authService: { me: vi.fn(), logout: vi.fn(), publicSettings: vi.fn() } }));
vi.mock('../services/notificationService', () => ({ notificationService: { unreadCount: vi.fn().mockResolvedValue({ unreadCount: 0 }), list: vi.fn().mockResolvedValue({ notifications: [], unreadCount: 0, pagination: {} }) } }));
vi.mock('../services/postingService', () => ({ postingService: { dashboard: vi.fn().mockResolvedValue({ stats: {}, recentApplications: [] }) } }));
vi.mock('../services/adminService', () => ({ adminService: { dashboard: vi.fn().mockResolvedValue({ users: {}, postings: {}, applications: {}, lastSevenDays: {}, topPostings: [], recentActivity: [] }) } }));
vi.mock('../services/analyticsService', async (orig) => {
  const real = await orig();
  return { ...real, analyticsService: { employer: vi.fn(), admin: vi.fn(), exportApplicants: vi.fn(), exportReport: vi.fn() } };
});
vi.mock('../services/api', () => ({ default: { get: vi.fn(), post: vi.fn(), interceptors: { response: { use: vi.fn() } } } }));

import { authService } from '../services/authService';
import { postingService } from '../services/postingService';
import { adminService } from '../services/adminService';
import api from '../services/api';
import { analyticsService, downloadCsv } from '../services/analyticsService';
import { AuthProvider } from '../contexts/AuthContext';
import AppRoutes from '../routes/AppRoutes';
import { BarList, StatusBars, TrendChart, hoursText } from '../components/charts/Charts';

const person = (role) => ({ id: 7, firstName: 'Ada', lastName: 'Min', middleName: null, email: 'a@x.com', role, address: 'x', city: 'y', contactNumber: '0917', sex: 'female', age: 30 });
const renderAt = (entry, role) => {
  authService.me.mockResolvedValue({ user: person(role) });
  return render(<MemoryRouter initialEntries={[entry]}><AuthProvider><AppRoutes /></AuthProvider></MemoryRouter>);
};
const series = (n, fill = 1) => Array.from({ length: n }, (_, i) => ({ date: `2026-11-${String(i + 1).padStart(2, '0')}`, count: fill }));
const employerData = (o = {}) => ({
  period: { days: 30 },
  totals: { total: 8, pending: 3, shortlisted: 2, accepted: 2, rejected: 1, decided: 5, shortlistRate: 50, acceptanceRate: 25 },
  averageDecisionHours: 20,
  applicationsPerDay: series(30, 0),
  postings: [{ id: 4, title: 'Web Intern', opportunityType: 'internship', status: 'open', deadline: '2026-12-30', saves: 6, applicants: 5, pending: 2, shortlisted: 1, accepted: 1, rejected: 1, acceptanceRate: 20 }],
  topApplicantSkills: [{ skill: 'javascript', applicants: 4 }, { skill: 'sql', applicants: 2 }],
  ...o,
});
const adminData = (o = {}) => ({
  period: { days: 30 },
  totals: { newUsers: 12, newApplications: 40, newPostings: 9, acceptanceRate: 15, applications: { total: 40, pending: 20, shortlisted: 10, accepted: 6, rejected: 4 } },
  averageDecisionHours: 72,
  newUsersPerDay: series(30), applicationsPerDay: series(30), postingsPerDay: series(30),
  postingsByCategory: { job: 4, internship: 5 }, postingsByEmploymentType: { full_time: 4, internship: 5 },
  topEmployers: [{ id: 3, name: 'Acme Office', postings: 3, applicants: 20, responseRate: 80, accepted: 4 }],
  skillsInDemand: [{ skill: 'javascript', postings: 5 }], studentSkills: [{ skill: 'sql', students: 9 }],
  ...o,
});

beforeEach(() => {
  vi.clearAllMocks();
  authService.publicSettings.mockResolvedValue({ registrationEnabled: true });
  postingService.dashboard.mockResolvedValue({ stats: {}, recentApplications: [] });
  adminService.dashboard.mockResolvedValue({ users: {}, postings: {}, applications: {}, lastSevenDays: {}, topPostings: [], recentActivity: [] });
});

describe('chart components', () => {
  it('hoursText speaks in hours up to two days, then in days, and handles no data', () => {
    expect(hoursText(null)).toBe('No decisions yet');
    expect(hoursText(undefined)).toBe('No decisions yet');
    expect(hoursText(20)).toBe('20 hours');
    expect(hoursText(47.9)).toBe('47.9 hours');
    expect(hoursText(72)).toBe('3 days');
    expect(hoursText(60)).toBe('2.5 days');
  });
  it('TrendChart has an accessible name with the total and handles empty and single-point data', () => {
    const { rerender } = render(<TrendChart data={series(5, 2)} label="Applications per day" />);
    expect(screen.getByRole('img', { name: 'Applications per day: 10 in total over 5 days' })).toBeInTheDocument();
    rerender(<TrendChart data={[]} label="Empty" />);
    expect(screen.getByRole('img', { name: 'Empty: 0 in total over 0 days' })).toBeInTheDocument();
    rerender(<TrendChart data={[{ date: '2026-11-01', count: 3 }]} label="One" />);
    expect(screen.getByRole('img', { name: /One: 3 in total/ })).toBeInTheDocument();
    expect(document.querySelector('path').getAttribute('d')).not.toMatch(/NaN/);
  });
  it('BarList scales bars to the largest value and shows an empty message', () => {
    const { rerender } = render(<BarList label="Skills" items={[{ label: 'sql', value: 4 }, { label: 'js', value: 2, hint: '· half' }]} />);
    const rows = within(screen.getByRole('list', { name: 'Skills' })).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(rows[0].querySelector('.bar-fill').style.width).toBe('100%');
    expect(rows[1].querySelector('.bar-fill').style.width).toBe('50%');
    expect(rows[1]).toHaveTextContent('2 · half');
    rerender(<BarList label="Skills" items={[]} empty="Nothing yet." />);
    expect(screen.getByText('Nothing yet.')).toBeInTheDocument();
  });
  it('StatusBars shows counts and percentages, and 0% when there is nothing', () => {
    const { rerender } = render(<StatusBars counts={{ total: 8, pending: 4, shortlisted: 2, accepted: 2, rejected: 0 }} />);
    expect(screen.getByText(/^4/, { selector: '.bar-value' })).toHaveTextContent('4 (50%)');
    expect(screen.getAllByText(/\(0%\)/)).toHaveLength(1);
    rerender(<StatusBars counts={{ total: 0, pending: 0, shortlisted: 0, accepted: 0, rejected: 0 }} />);
    expect(screen.getAllByText(/\(0%\)/)).toHaveLength(4);
  });
});

describe('downloadCsv', () => {
  let click; let created;
  beforeEach(() => {
    click = vi.fn(); created = [];
    URL.createObjectURL = vi.fn(() => 'blob:fake'); URL.revokeObjectURL = vi.fn();
    vi.spyOn(document, 'createElement').mockImplementation((tag) => { const el = Object.getPrototypeOf(document).createElement.call(document, tag); if (tag === 'a') { el.click = click; created.push(el); } return el; });
  });
  afterEach(() => vi.restoreAllMocks());

  it('requests the file through the API client as a blob and saves it under the server-provided name', async () => {
    api.get.mockResolvedValue({ data: new Blob(['a,b']), headers: { 'content-disposition': 'attachment; filename="users.csv"' } });
    const name = await downloadCsv('/admin/reports/users.csv', { from: '2026-01-01' }, 'fallback.csv');
    expect(api.get).toHaveBeenCalledWith('/admin/reports/users.csv', { params: { from: '2026-01-01' }, responseType: 'blob' });
    expect(name).toBe('users.csv');
    expect(created[0].download).toBe('users.csv'); expect(created[0].href).toBe('blob:fake');
    expect(click).toHaveBeenCalledTimes(1);
  });
  it('falls back to a default name when the header is missing', async () => {
    api.get.mockResolvedValue({ data: new Blob(['x']), headers: {} });
    expect(await downloadCsv('/x', {}, 'fallback.csv')).toBe('fallback.csv');
  });
  it('lets errors reach the caller', async () => {
    api.get.mockRejectedValue(new Error('boom'));
    await expect(downloadCsv('/x', {}, 'f.csv')).rejects.toThrow('boom');
    expect(click).not.toHaveBeenCalled();
  });
});

describe('employer analytics page', () => {
  it('appears in the employer navigation and shows summary numbers, the posting table and skills', async () => {
    analyticsService.employer.mockResolvedValue(employerData());
    renderAt('/employer/analytics', 'employer');
    expect(await screen.findByRole('heading', { name: 'Analytics' })).toBeInTheDocument();
    const nav = within(screen.getByRole('navigation', { name: 'Main' }));
    expect(nav.getByText('Analytics')).toBeInTheDocument();
    const links = nav.getAllByRole('link').map((link) => link.textContent.trim());
    const browseIndex = links.indexOf('Browse opportunities');
    expect(links.slice(browseIndex + 1, browseIndex + 5)).toEqual(['Saved opportunities', 'Organizations', 'My applications', 'My documents']);
    const summary = screen.getByRole('region', { name: 'Summary' });
    expect(within(summary).getByText('8')).toBeInTheDocument();
    expect(within(summary).getByText('50%')).toBeInTheDocument();
    expect(within(summary).getByText('25%')).toBeInTheDocument();
    expect(within(summary).getByText('20 hours')).toBeInTheDocument();
    const row = screen.getByRole('link', { name: 'Web Intern' }).closest('tr');
    expect(screen.getByRole('link', { name: 'Web Intern' })).toHaveAttribute('href', '/employer/applicants?jobId=4');
    expect(within(row).getByText('Open')).toBeInTheDocument();
    expect(within(row).getByText('6')).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Applicant skills' })).toHaveTextContent('javascript');
    expect(analyticsService.employer).toHaveBeenCalledWith(30);
  });
  it('reloads when the period changes', async () => {
    analyticsService.employer.mockResolvedValue(employerData());
    renderAt('/employer/analytics', 'employer');
    await screen.findByRole('heading', { name: 'Analytics' });
    await userEvent.selectOptions(screen.getByLabelText('Period'), '90');
    await waitFor(() => expect(analyticsService.employer).toHaveBeenLastCalledWith(90));
  });
  it('shows friendly empty states for a new employer', async () => {
    analyticsService.employer.mockResolvedValue(employerData({ totals: { total: 0, pending: 0, shortlisted: 0, accepted: 0, rejected: 0, decided: 0, shortlistRate: 0, acceptanceRate: 0 }, averageDecisionHours: null, postings: [], topApplicantSkills: [] }));
    renderAt('/employer/analytics', 'employer');
    expect(await screen.findByText('No decisions yet')).toBeInTheDocument();
    expect(screen.getByText('Publish a posting to see how it performs.')).toBeInTheDocument();
    expect(screen.getByText(/Skills appear once students/)).toBeInTheDocument();
  });
  it('exports applicants and confirms; a failure is reported', async () => {
    analyticsService.employer.mockResolvedValue(employerData());
    analyticsService.exportApplicants.mockResolvedValueOnce('applicants.csv').mockRejectedValueOnce({ response: { status: 500, data: { message: 'Export failed.' } } });
    renderAt('/employer/analytics', 'employer');
    await userEvent.click(await screen.findByRole('button', { name: 'Export applicants (CSV)' }));
    expect(await screen.findByText('Downloaded applicants.csv.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Export applicants (CSV)' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Export failed.');
  });
  it('shows an error if the data cannot be loaded', async () => {
    analyticsService.employer.mockRejectedValue({ response: { status: 500, data: { message: 'Could not load.' } } });
    renderAt('/employer/analytics', 'employer');
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load.');
  });
  it('students and administrators cannot open it', async () => {
    renderAt('/employer/analytics', 'admin');
    expect(await screen.findByRole('heading', { name: /Welcome, Ada/ })).toBeInTheDocument();
    expect(analyticsService.employer).not.toHaveBeenCalled();
  });
});

describe('admin analytics page', () => {
  it('shows trends, mix, employers, skills and report downloads', async () => {
    analyticsService.admin.mockResolvedValue(adminData());
    renderAt('/admin/analytics', 'admin');
    expect(await screen.findByRole('heading', { name: 'Analytics and reports' })).toBeInTheDocument();
    expect(within(screen.getByRole('navigation', { name: 'Main' })).getByText('Analytics and reports')).toBeInTheDocument();
    const summary = screen.getByRole('region', { name: 'Summary' });
    for (const v of ['12', '40', '9', '15%', '3 days']) expect(within(summary).getByText(v)).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Employers by applicants' })).toHaveTextContent('Acme Office');
    expect(screen.getByRole('list', { name: 'Employers by applicants' })).toHaveTextContent('80% reviewed');
    expect(screen.getByRole('list', { name: 'Postings by employment type' })).toHaveTextContent('Full-time');
    expect(screen.getByRole('list', { name: 'Skills in demand' })).toHaveTextContent('javascript');
    expect(screen.getByRole('list', { name: 'Student skills' })).toHaveTextContent('sql');
    for (const l of ['Users', 'Postings', 'Applications', 'Activity log']) expect(screen.getByRole('button', { name: l })).toBeInTheDocument();
  });
  it('reloads when the period changes', async () => {
    analyticsService.admin.mockResolvedValue(adminData());
    renderAt('/admin/analytics', 'admin');
    await screen.findByRole('heading', { name: 'Analytics and reports' });
    await userEvent.selectOptions(screen.getByLabelText('Period'), '365');
    await waitFor(() => expect(analyticsService.admin).toHaveBeenLastCalledWith(365));
  });
  it('downloads a report with the chosen date range, and without one', async () => {
    analyticsService.admin.mockResolvedValue(adminData());
    analyticsService.exportReport.mockResolvedValue('users.csv');
    renderAt('/admin/analytics', 'admin');
    await screen.findByRole('heading', { name: 'Analytics and reports' });
    await userEvent.click(screen.getByRole('button', { name: 'Users' }));
    expect(analyticsService.exportReport).toHaveBeenLastCalledWith('users', { from: undefined, to: undefined });
    expect(await screen.findByText('Downloaded users.csv.')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('From'), '2026-11-01');
    await userEvent.type(screen.getByLabelText('To'), '2026-11-30');
    await userEvent.click(screen.getByRole('button', { name: 'Applications' }));
    expect(analyticsService.exportReport).toHaveBeenLastCalledWith('applications', { from: '2026-11-01', to: '2026-11-30' });
  });
  it('refuses a range that ends before it starts, without calling the server', async () => {
    analyticsService.admin.mockResolvedValue(adminData());
    renderAt('/admin/analytics', 'admin');
    await screen.findByRole('heading', { name: 'Analytics and reports' });
    await userEvent.type(screen.getByLabelText('From'), '2026-11-30');
    await userEvent.type(screen.getByLabelText('To'), '2026-11-01');
    await userEvent.click(screen.getByRole('button', { name: 'Postings' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('must not be after');
    expect(analyticsService.exportReport).not.toHaveBeenCalled();
  });
  it('reports a failed download and re-enables the buttons', async () => {
    analyticsService.admin.mockResolvedValue(adminData());
    analyticsService.exportReport.mockRejectedValue({ response: { status: 400, data: { message: 'Invalid from date.' } } });
    renderAt('/admin/analytics', 'admin');
    await userEvent.click(await screen.findByRole('button', { name: 'Activity log' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid from date.');
    expect(screen.getByRole('button', { name: 'Users' })).toBeEnabled();
  });
  it('employers cannot open it', async () => {
    renderAt('/admin/analytics', 'employer');
    expect(await screen.findByRole('heading', { name: /Welcome, Ada/ })).toBeInTheDocument();
    expect(analyticsService.admin).not.toHaveBeenCalled();
  });
});

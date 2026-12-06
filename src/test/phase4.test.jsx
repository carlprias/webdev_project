import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../services/authService', () => ({ authService: { me: vi.fn(), logout: vi.fn() } }));
vi.mock('../services/jobService', () => ({ jobService: { list: vi.fn(), get: vi.fn() } }));
vi.mock('../services/profileService', async (orig) => {
  const real = await orig();
  return { ...real, studentService: { ...real.studentService, getDashboard: vi.fn() } };
});

import { authService } from '../services/authService';
import { jobService } from '../services/jobService';
import { studentService } from '../services/profileService';
import { AuthProvider } from '../contexts/AuthContext';
import AppRoutes from '../routes/AppRoutes';
import { daysUntil, deadlineInfo, formatDate, postedAgo } from '../utils/format';

const student = { id: 7, firstName: 'Ana', lastName: 'Cruz', middleName: null, email: 'a@x.com', role: 'student', address: 'x', city: 'y', contactNumber: '0917', sex: 'female', gender: 'woman', age: 21 };
const renderAt = (path, user = null) => {
  if (user) authService.me.mockResolvedValue({ user }); else authService.me.mockRejectedValue({ response: { status: 401, data: { code: 'UNAUTHENTICATED' } } });
  return render(<MemoryRouter initialEntries={[path]}><AuthProvider><AppRoutes /></AuthProvider></MemoryRouter>);
};

const isoDay = (offset) => { const d = new Date(); d.setDate(d.getDate() + offset); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const mkJob = (o = {}) => ({
  id: 1, title: 'Web Developer Intern', opportunityType: 'internship', employmentType: 'internship', workArrangement: 'hybrid',
  workLocation: 'Cagayan de Oro', salaryOrAllowance: 'PHP 500/day', requiredSkills: ['React', 'SQL'],
  shortDescription: 'Help build the portal.', postedAt: new Date().toISOString(), openingDate: isoDay(-1), deadline: isoDay(2), status: 'open',
  organization: { id: 3, name: 'Acme Campus Office', hasLogo: false }, ...o,
});
const page = (jobs, total = jobs.length, p = 1, totalPages = 1) => ({ jobs, pagination: { page: p, limit: 10, total, totalPages } });

beforeEach(() => { vi.clearAllMocks(); jobService.list.mockResolvedValue(page([mkJob()])); });

describe('date helpers', () => {
  const now = new Date(2026, 5, 10, 15, 0);
  it('formats API dates without shifting the day', () => { expect(formatDate('2026-06-10')).toContain('10'); });
  it('counts whole days', () => { expect(daysUntil('2026-06-10', now)).toBe(0); expect(daysUntil('2026-06-13', now)).toBe(3); expect(daysUntil('2026-06-09', now)).toBe(-1); });
  it('describes deadlines and flags urgency', () => {
    expect(deadlineInfo('2026-06-10', 'open', now)).toEqual({ text: 'Closes today', urgent: true });
    expect(deadlineInfo('2026-06-11', 'open', now).text).toBe('Closes tomorrow');
    expect(deadlineInfo('2026-06-20', 'open', now)).toMatchObject({ urgent: false });
    expect(deadlineInfo('2026-06-20', 'closed', now).text).toMatch(/^Closed/);
    expect(deadlineInfo('2026-06-01', 'open', now).text).toMatch(/^Closed/);
  });
  it('words the posted date', () => { expect(postedAgo(new Date(2026, 5, 10, 8).toISOString(), now)).toBe('Posted today'); expect(postedAgo(new Date(2026, 5, 7).toISOString(), now)).toBe('Posted 3 days ago'); });
});

describe('browse opportunities', () => {
  it('is public, and each card shows the required information with a View details link', async () => {
    renderAt('/opportunities');
    const card = (await screen.findByRole('article')).closest('article');
    const c = within(card);
    expect(c.getByRole('link', { name: 'Web Developer Intern' })).toHaveAttribute('href', '/opportunities/1');
    expect(c.getByText('Acme Campus Office')).toBeInTheDocument();
    expect(c.getAllByText('Internship', { selector: '.chip' })).toHaveLength(2); // category + employment type
    expect(c.getByText('Hybrid')).toBeInTheDocument();
    expect(c.getByText('Cagayan de Oro')).toBeInTheDocument();
    expect(c.getByText('Help build the portal.')).toBeInTheDocument();
    expect(c.getByText('React')).toBeInTheDocument();
    expect(c.getByText('Open', { selector: '.badge' })).toBeInTheDocument();
    expect(c.getByText(/Posted today/)).toBeInTheDocument();
    expect(c.getByText(/days left|Closes/)).toBeInTheDocument();
    expect(c.getByRole('link', { name: /View details/ })).toHaveAttribute('href', '/opportunities/1');
    expect(screen.getByRole('heading', { name: '1 opportunity' })).toBeInTheDocument();
  });

  it('sends keyword and location searches to the API', async () => {
    renderAt('/opportunities');
    const u = userEvent.setup();
    await screen.findByRole('article');
    await u.type(screen.getByPlaceholderText(/Job title, company/), 'react dev');
    await u.type(screen.getByPlaceholderText('Location'), 'manila');
    await u.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() => expect(jobService.list).toHaveBeenLastCalledWith(expect.objectContaining({ q: 'react dev', location: 'manila', limit: 10 })));
  });

  it('category tabs, employment type, arrangement, sort and posting status drive the query', async () => {
    renderAt('/opportunities');
    const u = userEvent.setup();
    await screen.findByRole('article');
    const last = () => jobService.list.mock.calls.at(-1)[0];

    await u.click(screen.getByRole('button', { name: 'Internships' }));
    await waitFor(() => expect(last()).toMatchObject({ type: 'internship' }));
    expect(screen.getByRole('button', { name: 'Internships' })).toHaveAttribute('aria-pressed', 'true');

    await u.click(screen.getByLabelText('Full-time'));
    await u.click(screen.getByLabelText('Part-time'));
    await waitFor(() => expect(last().employmentType).toBe('full_time,part_time'));
    await u.click(screen.getByLabelText('Remote'));
    await waitFor(() => expect(last().arrangement).toBe('remote'));
    await u.selectOptions(screen.getByLabelText('Date posted'), '7');
    await waitFor(() => expect(last().postedWithin).toBe('7'));
    await u.selectOptions(screen.getByLabelText('Application deadline'), '14');
    await waitFor(() => expect(last().deadlineWithin).toBe('14'));
    await u.selectOptions(screen.getByLabelText('Sort by'), 'deadline');
    await waitFor(() => expect(last().sort).toBe('deadline'));
    await u.selectOptions(screen.getByLabelText('Posting status'), 'closed');
    await waitFor(() => expect(last().status).toBe('closed'));

    await u.type(screen.getByLabelText('Skills'), 'sql');
    await u.type(screen.getByLabelText('Company or office'), 'acme');
    await u.click(screen.getByRole('button', { name: 'Apply text filters' }));
    await waitFor(() => expect(last()).toMatchObject({ skills: 'sql', company: 'acme' }));
  });

  it('clear all resets every filter', async () => {
    renderAt('/opportunities?type=job&employmentType=temporary&sort=oldest');
    const u = userEvent.setup();
    await screen.findByRole('article');
    expect(jobService.list.mock.calls[0][0]).toMatchObject({ type: 'job', employmentType: 'temporary', sort: 'oldest' });
    expect(screen.getByLabelText('Temporary')).toBeChecked();
    await u.click(screen.getByRole('button', { name: 'Clear all' }));
    await waitFor(() => { const a = jobService.list.mock.calls.at(-1)[0]; expect(a.type).toBeUndefined(); expect(a.employmentType).toBeUndefined(); });
    expect(screen.getByLabelText('Temporary')).not.toBeChecked();
  });

  it('paginates', async () => {
    jobService.list.mockResolvedValue(page([mkJob()], 25, 1, 3));
    renderAt('/opportunities');
    const u = userEvent.setup();
    await screen.findByText('Page 1 of 3');
    await u.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(jobService.list).toHaveBeenLastCalledWith(expect.objectContaining({ page: '2' })));
  });

  it('shows an empty state and an error with retry', async () => {
    jobService.list.mockResolvedValueOnce(page([]));
    renderAt('/opportunities?q=zzz');
    expect(await screen.findByText('No opportunities match your search')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Clear all filters' })).toBeInTheDocument();
  });

  it('shows a retryable error when the API fails', async () => {
    jobService.list.mockRejectedValueOnce({ response: { status: 500, data: { message: 'Something went wrong on our side.' } } });
    renderAt('/opportunities');
    const u = userEvent.setup();
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong');
    await u.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('article')).toBeInTheDocument();
  });

  it('works inside the student area with student links', async () => {
    renderAt('/student/opportunities', student);
    const link = await screen.findByRole('link', { name: 'Web Developer Intern' });
    expect(link).toHaveAttribute('href', '/student/opportunities/1');
    expect(within(screen.getByRole('navigation', { name: 'Main' })).getByText('Browse opportunities')).toBeInTheDocument();
  });
});

describe('opportunity details', () => {
  const full = mkJob({
    description: 'Build features.\nWork with the team.', responsibilities: 'Write code', qualifications: 'Knows React', educationalRequirements: 'BS IT',
    requiredDocuments: ['Resume', 'Cover letter'], internshipDuration: '3 months', availablePositions: 2, application: null,
    organization: { id: 3, name: 'Acme Campus Office', hasLogo: false, description: 'We hire students.', address: '5 Main St' },
  });

  it('shows complete information and a sign-in prompt to anonymous visitors', async () => {
    jobService.get.mockResolvedValue({ job: full });
    renderAt('/opportunities/1');
    expect(await screen.findByRole('heading', { name: 'Web Developer Intern' })).toBeInTheDocument();
    for (const h of ['About this opportunity', 'Responsibilities', 'Qualifications', 'Educational requirements', 'Required skills', 'Required application documents', 'About Acme Campus Office', 'At a glance']) {
      expect(screen.getByRole('heading', { name: h })).toBeInTheDocument();
    }
    expect(screen.getByText('Resume')).toBeInTheDocument();
    expect(screen.getByText('3 months')).toBeInTheDocument();
    expect(screen.getByText('PHP 500/day')).toBeInTheDocument();
    expect(screen.getByText('We hire students.')).toBeInTheDocument();
    expect(within(screen.getByRole('main')).getByRole('link', { name: 'Sign in to apply' })).toBeInTheDocument();
  });

  it('shows a closed notice and no sign-in prompt for closed postings', async () => {
    jobService.get.mockResolvedValue({ job: { ...full, status: 'closed' } });
    renderAt('/opportunities/1');
    expect(await screen.findByText(/no longer accepting applications/)).toBeInTheDocument();
    expect(within(screen.getByRole('main')).queryByRole('link', { name: 'Sign in to apply' })).toBeNull();
  });

  it('shows a student their own application', async () => {
    jobService.get.mockResolvedValue({ job: { ...full, application: { id: 9, reference: 'CIJ-2026-ABC123', status: 'shortlisted', appliedAt: new Date().toISOString() } } });
    renderAt('/student/opportunities/1', student);
    expect(await screen.findByText('CIJ-2026-ABC123')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Sign in' })).toBeNull();
  });

  it('handles a posting that does not exist', async () => {
    jobService.get.mockRejectedValue({ response: { status: 404, data: { message: 'Opportunity not found.' } } });
    renderAt('/opportunities/999');
    expect(await screen.findByRole('heading', { name: 'Opportunity not found' })).toBeInTheDocument();
  });
});

describe('student dashboard', () => {
  const base = {
    stats: { openInternships: 4, openJobs: 6, totalApplications: 5, pending: 2, shortlisted: 1, accepted: 1, rejected: 1 },
    recentlyPosted: [mkJob({ id: 11, title: 'Newest Role', applied: true })],
    recommended: [mkJob({ id: 12, title: 'Matched Role', matchScore: 7, matchReasons: ['Matches your skills: React, SQL', 'Internship opening for current students'] })],
    upcomingDeadlines: [mkJob({ id: 13, title: 'Closing Soon', deadline: isoDay(1) })],
    profileHints: { skillCount: 2, hasEducation: true, hasResume: false },
  };

  it('shows every required statistic, recommendations with reasons, deadlines and recent postings', async () => {
    studentService.getDashboard.mockResolvedValue(base);
    renderAt('/student/dashboard', student);
    expect(await screen.findByRole('heading', { name: 'Welcome, Ana' })).toBeInTheDocument();
    const stats = screen.getByRole('region', { name: 'Overview' });
    const stat = (label) => within(stats).getByText(label).parentElement;
    expect(stat('Open internships')).toHaveTextContent('4');
    expect(stat('Open jobs')).toHaveTextContent('6');
    expect(stat('Applications submitted')).toHaveTextContent('5');
    expect(stat('Pending')).toHaveTextContent('2');
    expect(stat('Shortlisted')).toHaveTextContent('1');
    expect(stat('Accepted')).toHaveTextContent('1');
    expect(stat('Rejected')).toHaveTextContent('1');
    expect(within(stats).getByText('Open internships').closest('a')).toHaveAttribute('href', '/student/opportunities?type=internship');

    expect(screen.getByRole('link', { name: 'Matched Role' })).toBeInTheDocument();
    expect(screen.getByText('Matches your skills: React, SQL')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Closing Soon' })).toBeInTheDocument();
    expect(screen.getByText('Closes tomorrow')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Newest Role' })).toBeInTheDocument();
    expect(screen.getByText('Applied')).toBeInTheDocument();
  });

  it('explains how to get recommendations when the profile is empty', async () => {
    studentService.getDashboard.mockResolvedValue({ ...base, recommended: [], profileHints: { skillCount: 0, hasEducation: false, hasResume: false } });
    renderAt('/student/dashboard', student);
    expect(await screen.findByText('No recommendations yet.')).toBeInTheDocument();
    expect(within(screen.getByRole('main')).getByRole('link', { name: 'My profile' })).toHaveAttribute('href', '/student/profile');
  });

  it('shows empty states for deadlines and postings', async () => {
    studentService.getDashboard.mockResolvedValue({ ...base, recentlyPosted: [], upcomingDeadlines: [], recommended: [] });
    renderAt('/student/dashboard', student);
    expect(await screen.findByText(/No openings are closing in the next two weeks/)).toBeInTheDocument();
    expect(screen.getByText(/No opportunities have been posted yet/)).toBeInTheDocument();
  });
});

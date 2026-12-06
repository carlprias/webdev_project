import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../services/authService', () => ({ authService: { me: vi.fn(), logout: vi.fn() } }));
vi.mock('../services/notificationService', () => ({ notificationService: { list: vi.fn(), unreadCount: vi.fn(), markRead: vi.fn(), markAllRead: vi.fn() } }));
vi.mock('../services/postingService', () => ({ postingService: { dashboard: vi.fn().mockResolvedValue({ stats: {}, recentApplications: [] }), list: vi.fn() } }));
vi.mock('../services/profileService', async (orig) => {
  const real = await orig();
  return { ...real, studentService: { ...real.studentService, getDashboard: vi.fn().mockResolvedValue({ stats: {}, recentlyPosted: [], recommended: [], upcomingDeadlines: [], profileHints: {} }) } };
});

import { authService } from '../services/authService';
import { notificationService } from '../services/notificationService';
import { AuthProvider } from '../contexts/AuthContext';
import AppRoutes from '../routes/AppRoutes';
import { badgeText, notificationLink } from '../utils/notifications';

const person = (role) => ({ id: 7, firstName: 'Ana', lastName: 'Cruz', middleName: null, email: 'a@x.com', role, address: 'x', city: 'y', contactNumber: '0917', sex: 'female', gender: 'woman', age: 21 });
const renderAt = (path, role) => {
  authService.me.mockResolvedValue({ user: person(role) });
  return render(<MemoryRouter initialEntries={[path]}><AuthProvider><AppRoutes /></AuthProvider></MemoryRouter>);
};
const n = (o = {}) => ({
  id: 1, title: 'Application shortlisted', message: 'Good news! Your application for Web Intern at Acme has been shortlisted.', type: 'application_status', isRead: false,
  createdAt: new Date('2026-06-01T09:30:00Z').toISOString(), relatedApplicationId: 11, relatedApplicationReference: 'CIJ-2026-ABC123', relatedJobPostingId: 5, relatedJobTitle: 'Web Intern', ...o,
});
const page = (notifications, unreadCount = notifications.filter((x) => !x.isRead).length, pagination) => ({
  notifications, unreadCount, pagination: pagination || { page: 1, limit: 15, total: notifications.length, totalPages: 1 },
});

beforeEach(() => {
  vi.clearAllMocks();
  notificationService.unreadCount.mockResolvedValue({ unreadCount: 2 });
  notificationService.list.mockResolvedValue(page([n(), n({ id: 2, title: 'Application deadline approaching', type: 'deadline_reminder', message: 'Data Analyst at Acme closes tomorrow.', relatedApplicationId: null, relatedApplicationReference: null, relatedJobPostingId: 6, relatedJobTitle: 'Data Analyst' }), n({ id: 3, title: 'Application submitted', type: 'application_submitted', isRead: true })], 2));
});

describe('notification helpers', () => {
  it('links depend on the reader and what the notification refers to', () => {
    expect(notificationLink(n(), 'student')).toEqual({ to: '/student/applications/11', label: 'View application' });
    expect(notificationLink(n({ relatedApplicationId: null }), 'student')).toEqual({ to: '/student/opportunities/5', label: 'View opportunity' });
    expect(notificationLink(n(), 'employer')).toEqual({ to: '/employer/applicants/11', label: 'Review application' });
    expect(notificationLink(n({ relatedApplicationId: null }), 'employer')).toEqual({ to: '/employer/postings/5/edit', label: 'Open posting' });
    expect(notificationLink(n({ relatedApplicationId: null, relatedJobPostingId: null }), 'student')).toBeNull();
  });
  it('caps the badge at 99+', () => { expect(badgeText(7)).toBe('7'); expect(badgeText(100)).toBe('99+'); });
});

describe('student notification panel', () => {
  it('shows title, message, date and time, type, read state and the related links', async () => {
    renderAt('/student/notifications', 'student');
    const first = within(await screen.findByRole('article', { name: /Unread: Application shortlisted/ }));
    expect(first.getByText(/Good news! Your application for Web Intern/)).toBeInTheDocument();
    expect(first.getByText('Application', { selector: '.chip' })).toBeInTheDocument();
    expect(first.getByText(/Jun 1, 2026|Jun 1/)).toBeInTheDocument();
    expect(first.getByRole('link', { name: 'View application (CIJ-2026-ABC123)' })).toHaveAttribute('href', '/student/applications/11');
    expect(first.getByRole('button', { name: 'Mark as read' })).toBeInTheDocument();

    const reminder = within(screen.getByRole('article', { name: /Unread: Application deadline approaching/ }));
    expect(reminder.getByText('Deadline', { selector: '.chip' })).toBeInTheDocument();
    expect(reminder.getByRole('link', { name: 'View opportunity (Data Analyst)' })).toHaveAttribute('href', '/student/opportunities/6');

    const read = within(screen.getByRole('article', { name: 'Application submitted' }));
    expect(read.queryByRole('button', { name: 'Mark as read' })).toBeNull();
  });

  it('marks a notification as read from its button and updates the navigation badge immediately', async () => {
    notificationService.markRead.mockResolvedValue({ unreadCount: 1 });
    renderAt('/student/notifications', 'student');
    const u = userEvent.setup();
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    expect(await within(nav).findByLabelText('2 unread')).toBeInTheDocument();
    const art = within(await screen.findByRole('article', { name: /Unread: Application shortlisted/ }));
    await u.click(art.getByRole('button', { name: 'Mark as read' }));
    expect(notificationService.markRead).toHaveBeenCalledWith(1);
    await waitFor(() => expect(within(nav).getByLabelText('1 unread')).toBeInTheDocument());
    expect(screen.getByRole('article', { name: 'Application shortlisted' })).toBeInTheDocument();   // no longer "Unread:"
    expect(art.queryByRole('button', { name: 'Mark as read' })).toBeNull();
  });

  it('opening the related item marks the notification as read', async () => {
    notificationService.markRead.mockResolvedValue({ unreadCount: 1 });
    renderAt('/student/notifications', 'student');
    const u = userEvent.setup();
    await u.click((await screen.findAllByRole('link', { name: 'View application (CIJ-2026-ABC123)' }))[0]);
    expect(notificationService.markRead).toHaveBeenCalledWith(1);
  });

  it('"Mark all as read" clears everything and removes the badge', async () => {
    notificationService.markAllRead.mockResolvedValue({ updated: 2, unreadCount: 0 });
    renderAt('/student/notifications', 'student');
    const u = userEvent.setup();
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    await within(nav).findByLabelText('2 unread');
    notificationService.list.mockResolvedValue(page([n({ isRead: true }), n({ id: 2, isRead: true }), n({ id: 3, isRead: true })], 0));
    await u.click(await screen.findByRole('button', { name: 'Mark all as read' }));
    await waitFor(() => expect(notificationService.markAllRead).toHaveBeenCalled());
    await waitFor(() => expect(within(nav).queryByLabelText(/unread/)).toBeNull());
    expect(screen.queryByRole('button', { name: 'Mark as read' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Mark all as read' })).toBeDisabled();
  });

  it('the Unread tab asks the API for unread notifications only, with a friendly empty state', async () => {
    renderAt('/student/notifications', 'student');
    const u = userEvent.setup();
    await screen.findByRole('article', { name: /Unread: Application shortlisted/ });
    notificationService.list.mockResolvedValue(page([], 0));
    await u.click(within(screen.getByRole('group', { name: 'Filter notifications' })).getByRole('button', { name: /Unread/ }));
    await waitFor(() => expect(notificationService.list).toHaveBeenLastCalledWith(expect.objectContaining({ unread: 'true', page: 1 })));
    expect(await screen.findByText('No unread notifications')).toBeInTheDocument();
    expect(screen.getByText('You are all caught up.')).toBeInTheDocument();
  });

  it('paginates', async () => {
    notificationService.list.mockResolvedValue(page([n()], 1, { page: 1, limit: 15, total: 31, totalPages: 3 }));
    renderAt('/student/notifications', 'student');
    const u = userEvent.setup();
    await screen.findByText('Page 1 of 3');
    await u.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(notificationService.list).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 })));
  });

  it('shows an empty state for a new student and a retryable error', async () => {
    notificationService.list.mockResolvedValueOnce(page([], 0));
    const a = renderAt('/student/notifications', 'student');
    expect(await screen.findByText('You have no notifications yet')).toBeInTheDocument();
    a.unmount();
    notificationService.list.mockRejectedValueOnce({ response: { status: 500, data: { message: 'Something went wrong on our side.' } } });
    renderAt('/student/notifications', 'student');
    const u = userEvent.setup();
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong');
    await u.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('article', { name: /Application shortlisted/ })).toBeInTheDocument();
  });
});

describe('employer notification panel', () => {
  it('links to applicants and postings', async () => {
    notificationService.list.mockResolvedValue(page([
      n({ id: 1, title: 'New application', type: 'new_application', message: 'Sam One applied for Web Intern.' }),
      n({ id: 2, title: 'Posting closed automatically', type: 'posting_closed', relatedApplicationId: null, relatedApplicationReference: null, relatedJobPostingId: 5, relatedJobTitle: 'Web Intern', message: 'Closed.' }),
    ]));
    renderAt('/employer/notifications', 'employer');
    expect(await screen.findByRole('link', { name: 'Review application (CIJ-2026-ABC123)' })).toHaveAttribute('href', '/employer/applicants/11');
    expect(screen.getByRole('link', { name: 'Open posting (Web Intern)' })).toHaveAttribute('href', '/employer/postings/5/edit');
    expect(screen.getByText('Posting', { selector: '.chip' })).toBeInTheDocument();
  });
  it('employer empty state mentions applications and closed postings', async () => {
    notificationService.list.mockResolvedValue(page([], 0));
    renderAt('/employer/notifications', 'employer');
    expect(await screen.findByText(/when students apply and when postings close/)).toBeInTheDocument();
  });
});

describe('navigation badge', () => {
  it('shows the unread count on the Notifications link for students and employers, hidden at zero', async () => {
    notificationService.unreadCount.mockResolvedValue({ unreadCount: 130 });
    const a = renderAt('/student/dashboard', 'student');
    const link = await within(await screen.findByRole('navigation', { name: 'Main' })).findByRole('link', { name: /Notifications/ });
    expect(await within(link).findByText('99+')).toBeInTheDocument();
    a.unmount();
    notificationService.unreadCount.mockResolvedValue({ unreadCount: 0 });
    renderAt('/employer/dashboard', 'employer');
    const empLink = await within(await screen.findByRole('navigation', { name: 'Main' })).findByRole('link', { name: /Notifications/ });
    await waitFor(() => expect(notificationService.unreadCount).toHaveBeenCalled());
    expect(within(empLink).queryByLabelText(/unread/)).toBeNull();
  });

  describe('polling', () => {
    beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
    afterEach(() => vi.useRealTimers());
    it('refreshes the count every minute', async () => {
      notificationService.unreadCount.mockResolvedValueOnce({ unreadCount: 1 }).mockResolvedValue({ unreadCount: 4 });
      renderAt('/student/dashboard', 'student');
      const nav = await screen.findByRole('navigation', { name: 'Main' });
      expect(await within(nav).findByLabelText('1 unread')).toBeInTheDocument();
      await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
      expect(await within(nav).findByLabelText('4 unread')).toBeInTheDocument();
    });
  });

  it('administrators have no notifications link and no polling', async () => {
    renderAt('/admin/dashboard', 'admin');
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    expect(within(nav).queryByText('Notifications')).toBeNull();
    expect(notificationService.unreadCount).not.toHaveBeenCalled();
  });
});

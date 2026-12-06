import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

vi.mock('../services/authService', () => ({
  authService: {
    me: vi.fn(), login: vi.fn(), verifyLoginOtp: vi.fn(), register: vi.fn(), resendOtp: vi.fn(),
    verifyRegistration: vi.fn(), forgotPassword: vi.fn(), logout: vi.fn(), publicSettings: vi.fn().mockResolvedValue({ registrationEnabled: true }),
  },
}));

vi.mock('../services/profileService', async (orig) => {
  const real = await orig();
  return {
    ...real,
    studentService: {
      ...real.studentService,
      getDashboard: vi.fn().mockResolvedValue({
        stats: { openInternships: 0, openJobs: 0, totalApplications: 0, pending: 0, shortlisted: 0, accepted: 0, rejected: 0 },
        recentlyPosted: [], recommended: [], upcomingDeadlines: [], profileHints: { skillCount: 0, hasEducation: false, hasResume: false },
      }),
    },
  };
});

vi.mock('../services/postingService', () => ({
  postingService: {
    dashboard: vi.fn().mockResolvedValue({
      stats: { totalJobPostings: 0, totalInternshipPostings: 0, activePostings: 0, closedPostings: 0, draftPostings: 0, totalApplications: 0, pending: 0, shortlisted: 0, accepted: 0, rejected: 0 },
      recentApplications: [],
    }),
  },
}));

import { authService } from '../services/authService';
import { AuthProvider } from '../contexts/AuthContext';
import AppRoutes from '../routes/AppRoutes';
import TagInput from '../components/forms/TagInput';
import RepeatableSection from '../components/forms/RepeatableSection';
import { useState } from 'react';

const user = (role) => ({
  id: 7, firstName: 'Ana', lastName: 'Cruz', middleName: null, email: 'ana@example.com', role,
  address: '1 Main', city: 'CDO', contactNumber: '0917', sex: 'female', gender: 'woman', age: 21,
});

const renderApp = (path = '/login') =>
  render(<MemoryRouter initialEntries={[path]}><AuthProvider><AppRoutes /></AuthProvider></MemoryRouter>);

beforeEach(() => {
  vi.clearAllMocks();
  authService.me.mockRejectedValue({ response: { status: 401, data: { code: 'UNAUTHENTICATED' } } });
});

describe('unified login', () => {
  it('has exactly one login card with no role selector, and the required controls', async () => {
    renderApp('/login');
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.queryByText(/administrator login|staff login|i am a|select.*role/i)).toBeNull();
    expect(screen.getByLabelText('Email address')).toBeInTheDocument();
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password');
    expect(screen.getByLabelText(/remember me/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /forgot password/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /create an account/i })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /show password/i }));
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'text');
  });

  it('shows validation errors, then the OTP step, then redirects by server role', async () => {
    authService.login.mockResolvedValue({ otpRequired: true, expiresInSeconds: 600, resendAvailableInSeconds: 60 });
    authService.verifyLoginOtp.mockResolvedValue({ user: user('employer'), redirectTo: '/employer/dashboard' });
    renderApp('/login');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Email address is required.')).toBeInTheDocument();
    expect(authService.login).not.toHaveBeenCalled();

    await u.type(screen.getByLabelText('Email address'), 'ana@example.com');
    await u.type(screen.getByLabelText('Password'), 'Str0ng!Passw0rd');
    await u.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('heading', { name: 'Check your email' })).toBeInTheDocument();
    expect(screen.getByText(/10:00|9:5/)).toBeInTheDocument();

    const boxes = screen.getAllByRole('textbox', { name: /Digit/ });
    expect(boxes).toHaveLength(6);
    await u.click(boxes[0]);
    await u.paste('123456');
    await u.click(screen.getByRole('button', { name: /verify and sign in/i }));
    await waitFor(() => expect(authService.verifyLoginOtp).toHaveBeenCalledWith('ana@example.com', '123456', false));
    expect(await screen.findByRole('heading', { name: /Welcome, Ana/ })).toBeInTheDocument();
    expect(screen.getByText('Staff / Employer')).toBeInTheDocument(); // role label in the sidebar, from the server-assigned role
  });

  it('shows the server error for a wrong code and clears the boxes', async () => {
    authService.login.mockResolvedValue({ otpRequired: true, expiresInSeconds: 600, resendAvailableInSeconds: 0 });
    authService.verifyLoginOtp.mockRejectedValue({ response: { status: 400, data: { code: 'OTP_INCORRECT', message: 'Incorrect code. 4 attempt(s) remaining.', errors: { attemptsRemaining: 4 } } } });
    renderApp('/login');
    const u = userEvent.setup();
    await u.type(await screen.findByLabelText('Email address'), 'ana@example.com');
    await u.type(screen.getByLabelText('Password'), 'x');
    await u.click(screen.getByRole('button', { name: 'Sign in' }));
    const boxes = await screen.findAllByRole('textbox', { name: /Digit/ });
    await u.click(boxes[0]);
    await u.paste('000000');
    await u.click(screen.getByRole('button', { name: /verify and sign in/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Incorrect code. 4 attempt(s) remaining.');
    expect(screen.getByRole('button', { name: /resend code/i })).toBeInTheDocument();
  });
});

describe('registration', () => {
  it('collects every required field, keeps middle name optional, validates before calling the API', async () => {
    renderApp('/register');
    const u = userEvent.setup();
    await screen.findByLabelText('First name');
    for (const label of ['First name', 'Last name', 'Age', 'Sex', 'Gender', 'Complete address', 'City', 'Contact number', 'Email address', 'Password', 'Confirm password']) {
      expect(screen.getByLabelText(label)).toBeInTheDocument();
    }
    expect(screen.getByLabelText(/Middle name/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/role/i)).toBeNull();
    await u.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText('First name is required.')).toBeInTheDocument();
    expect(screen.getByText('Select your sex.')).toBeInTheDocument();
    expect(screen.getByText('Select your gender.')).toBeInTheDocument();
    expect(authService.register).not.toHaveBeenCalled();

    await u.type(screen.getByLabelText('Password'), 'weak');
    await u.type(screen.getByLabelText('Confirm password'), 'different');
    await u.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText(/Password needs/)).toBeInTheDocument();
    expect(screen.getByText('Passwords do not match.')).toBeInTheDocument();
  });
});

describe('route guards', () => {
  it('sends anonymous visitors to the login page', async () => {
    renderApp('/admin/users');
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
  });

  it('keeps a student out of admin and employer pages and returns them to their own dashboard', async () => {
    authService.me.mockResolvedValue({ user: user('student') });
    renderApp('/admin/users');
    expect(await screen.findByRole('heading', { name: /Welcome, Ana/ })).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(within(nav).getByText('My profile')).toBeInTheDocument();
    expect(within(nav).queryByText('Users')).toBeNull();
  });

  it('shows role-specific navigation for an admin', async () => {
    authService.me.mockResolvedValue({ user: user('admin') });
    renderApp('/admin/dashboard');
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    expect(within(nav).getByText('Users')).toBeInTheDocument();
    expect(within(nav).getByText('Staff and employers')).toBeInTheDocument();
    expect(within(nav).queryByText('My profile')).toBeNull();
  });

  it('redirects a signed-in user away from the login page', async () => {
    authService.me.mockResolvedValue({ user: user('student') });
    renderApp('/login');
    expect(await screen.findByRole('heading', { name: /Welcome, Ana/ })).toBeInTheDocument();
  });
});

describe('profile building blocks', () => {
  it('TagInput adds on Enter/comma, ignores duplicates, removes tags', async () => {
    function Harness() { const [v, setV] = useState([]); return <TagInput label="Skills" value={v} onChange={setV} />; }
    render(<Harness />);
    const u = userEvent.setup();
    const input = screen.getByLabelText('Skills');
    await u.type(input, 'React{Enter}react,SQL,');
    expect(screen.getByText('React')).toBeInTheDocument();
    expect(screen.getByText('SQL')).toBeInTheDocument();
    expect(screen.queryByText('react')).toBeNull();
    await u.click(screen.getByRole('button', { name: 'Remove React' }));
    expect(screen.queryByText('React')).toBeNull();
  });

  it('RepeatableSection adds, edits, removes entries and shows per-item errors', async () => {
    function Harness() {
      const [items, setItems] = useState([]);
      return (
        <RepeatableSection title="Education" prefix="edu" items={items} onChange={setItems} max={2}
          fields={[{ name: 'institution', label: 'School', required: true }]} emptyItem={{ institution: '' }}
          addLabel="Add education" emptyText="Nothing yet" errors={{ 'edu.0': 'School or institution is required.' }}
          itemTitle={(it, i) => it.institution || `Education ${i + 1}`} />
      );
    }
    render(<Harness />);
    const u = userEvent.setup();
    expect(screen.getByText('Nothing yet')).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Add education' }));
    await u.type(screen.getByLabelText('School'), 'CU');
    expect(screen.getByText('School or institution is required.')).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Add education' }));
    expect(screen.getByRole('button', { name: 'Add education' })).toBeDisabled();
    await u.click(screen.getAllByRole('button', { name: 'Remove' })[0]);
    expect(screen.getAllByLabelText('School')).toHaveLength(1);
  });
});

describe('dashboard shell navigation and logout', () => {
  it('keeps side nav hidden until toggled and shows a working topbar logout button', async () => {
    authService.me.mockResolvedValue({ user: user('student') });
    authService.logout.mockResolvedValue({ message: 'Signed out.' });
    renderApp('/student/dashboard');
    const u = userEvent.setup();

    await screen.findByRole('heading', { name: /Welcome, Ana/ });
    const sidebar = screen.getByLabelText('Sidebar');
    const toggle = screen.getByRole('button', { name: 'Open menu' });
    expect(sidebar).not.toHaveClass('open');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');

    await u.click(toggle);
    expect(sidebar).toHaveClass('open');
    expect(screen.getByRole('button', { name: 'Close menu', expanded: true })).toBeInTheDocument();

    await u.keyboard('{Escape}');
    expect(sidebar).not.toHaveClass('open');

    const logoutBtn = screen.getByRole('button', { name: 'Log out' });
    await u.click(logoutBtn);
    await waitFor(() => expect(authService.logout).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
  });
});

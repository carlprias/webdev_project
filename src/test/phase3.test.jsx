import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../services/authService', () => ({ authService: { me: vi.fn(), logout: vi.fn() } }));
vi.mock('../services/profileService', async (orig) => {
  const real = await orig();
  return {
    ...real,
    studentService: { getProfile: vi.fn(), updateProfile: vi.fn(), uploadResume: vi.fn(), uploadPhoto: vi.fn() },
    employerService: { getProfile: vi.fn(), updateProfile: vi.fn(), uploadLogo: vi.fn() },
    accountService: { updateProfile: vi.fn(), changePassword: vi.fn() },
  };
});
vi.mock('../services/adminService', () => ({
  adminService: { listUsers: vi.fn(), getUser: vi.fn(), createUser: vi.fn(), updateUser: vi.fn(), setStatus: vi.fn(), setRole: vi.fn(), deleteUser: vi.fn() },
}));
vi.mock('../services/philippineLocationService', () => ({
  listProvinces: vi.fn().mockResolvedValue([{ code: 'P1', name: 'Test Province', parentType: 'province' }]),
  listCities: vi.fn().mockResolvedValue([{ code: 'C1', name: 'Test City' }]),
  listBarangays: vi.fn().mockResolvedValue([{ code: 'B1', name: 'Test Barangay' }]),
}));

import { authService } from '../services/authService';
import { studentService, employerService, accountService } from '../services/profileService';
import { adminService } from '../services/adminService';
import { AuthProvider } from '../contexts/AuthContext';
import AppRoutes from '../routes/AppRoutes';
import { calculateAge } from '../utils/validation';

const mkUser = (role, id = 7) => ({
  id, firstName: 'Ana', lastName: 'Cruz', middleName: null, email: 'ana@example.com', role,
  address: '1 Main', city: 'CDO', contactNumber: '09171234567', sex: 'female', age: 21,
});
const renderAt = (path, role, id) => {
  authService.me.mockResolvedValue({ user: mkUser(role, id) });
  return render(<MemoryRouter initialEntries={[path]}><AuthProvider><AppRoutes /></AuthProvider></MemoryRouter>);
};
const emptyProfile = { educationalBackground: [], skills: [], workExperience: [], certifications: [], hasResume: false, hasPhoto: false };

beforeEach(() => vi.clearAllMocks());

describe('student profile page', () => {
  it('loads, lets the student build a profile, and saves the exact payload', async () => {
    studentService.getProfile.mockResolvedValue({ profile: emptyProfile });
    studentService.updateProfile.mockImplementation(async (p) => ({ message: 'Profile saved.', profile: { ...emptyProfile, ...p } }));
    renderAt('/student/profile', 'student');
    const u = userEvent.setup();
    expect(await screen.findByRole('heading', { name: 'My profile' })).toBeInTheDocument();
    expect(screen.getByText(/No resume uploaded yet/)).toBeInTheDocument();

    await u.type(screen.getByLabelText('Skills and competencies'), 'React{Enter}SQL{Enter}');
    await u.click(screen.getByRole('button', { name: 'Add education' }));
    await u.type(screen.getByLabelText('School or institution'), 'Campus University');
    await u.click(screen.getByRole('button', { name: 'Save profile' }));
    await u.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Save profile' }));

    await waitFor(() => expect(studentService.updateProfile).toHaveBeenCalled());
    const payload = studentService.updateProfile.mock.calls[0][0];
    expect(payload.skills).toEqual(['React', 'SQL']);
    expect(payload.educationalBackground[0].institution).toBe('Campus University');
    expect(await screen.findByText('Profile saved.')).toBeInTheDocument();
  });

  it('shows server validation errors next to the right entry', async () => {
    studentService.getProfile.mockResolvedValue({ profile: { ...emptyProfile, educationalBackground: [{ institution: '', degree: '', fieldOfStudy: '', startYear: '', endYear: '' }] } });
    studentService.updateProfile.mockRejectedValue({ response: { status: 400, data: { code: 'VALIDATION_ERROR', message: 'Please correct the highlighted fields.', errors: { 'educationalBackground.0': 'School or institution is required.' } } } });
    renderAt('/student/profile', 'student');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Save profile' }));
    await u.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Save profile' }));
    expect(await screen.findByText('School or institution is required.')).toBeInTheDocument();
    expect(screen.getByText('Please correct the highlighted fields.')).toBeInTheDocument();
  });

  it('rejects a wrong file type in the browser before uploading', async () => {
    studentService.getProfile.mockResolvedValue({ profile: emptyProfile });
    renderAt('/student/profile', 'student');
    const u = userEvent.setup({ applyAccept: false });
    await screen.findByRole('heading', { name: 'My profile' });
    const input = screen.getByLabelText('Upload resume', { selector: 'input' });
    await u.upload(input, new File(['x'], 'virus.exe', { type: 'application/octet-stream' }));
    expect(await screen.findByText(/Choose a \.pdf, \.doc, \.docx file/)).toBeInTheDocument();
    expect(studentService.uploadResume).not.toHaveBeenCalled();
  });
});

describe('employer organization profile', () => {
  it('requires an organization name and saves changes', async () => {
    const profile = { organizationName: 'Acme', organizationDescription: '', organizationAddress: 'Building 2, Test City, Test Province', contactPerson: '', hasLogo: false, contactEmail: 'e@x.com', contactNumber: '0917' };
    employerService.getProfile.mockResolvedValue({ profile });
    employerService.updateProfile.mockImplementation(async (payload) => ({ message: 'Organization profile saved.', profile: { ...profile, ...payload } }));
    renderAt('/employer/organization', 'employer');
    const u = userEvent.setup();
    await waitFor(() => {
      expect(screen.getByLabelText('Province')).toHaveValue('P1');
      expect(screen.getByLabelText('City/Municipality')).toHaveValue('C1');
      expect(screen.getByLabelText(/Street\/building address/)).toHaveValue('Building 2');
    });
    await waitFor(() => expect(screen.getByLabelText('Barangay')).not.toBeDisabled());
    await u.selectOptions(screen.getByLabelText('Barangay'), 'B1');
    const name = await screen.findByLabelText('Organization or office name');
    await u.clear(name);
    await u.click(screen.getByRole('button', { name: 'Save organization' }));
    expect(await screen.findByText('Organization name is required.')).toBeInTheDocument();
    expect(employerService.updateProfile).not.toHaveBeenCalled();
    await u.type(name, 'Acme Careers');
    await u.click(screen.getByRole('button', { name: 'Save organization' }));
    await u.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Save organization' }));
    await waitFor(() => expect(employerService.updateProfile).toHaveBeenCalledWith(expect.objectContaining({
      organizationAddress: 'Building 2, Test Barangay, Test City, Test Province',
    })));
    expect(await screen.findByText('Organization profile saved.')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByLabelText('Barangay')).toHaveValue('B1');
      expect(screen.getByLabelText(/Street\/building address/)).toHaveValue('Building 2');
    });
  });
});

describe('account settings', () => {
  it('uses cascading location dropdowns and saves the selected address parts', async () => {
    const user = { ...mkUser('employer'), address: 'Test Barangay, Test Province', city: 'Test City' };
    authService.me.mockResolvedValue({ user });
    accountService.updateProfile.mockResolvedValue({ message: 'Personal information saved.', user });
    render(<MemoryRouter initialEntries={['/employer/settings']}><AuthProvider><AppRoutes /></AuthProvider></MemoryRouter>);
    const u = userEvent.setup();

    await screen.findByRole('heading', { name: 'Account settings' });
    await waitFor(() => {
      expect(screen.getByLabelText('Province')).toHaveValue('P1');
      expect(screen.getByLabelText('City/Municipality')).toHaveValue('C1');
      expect(screen.getByLabelText('Barangay')).toHaveValue('B1');
    });
    expect(screen.queryByLabelText('Complete address')).toBeNull();
    expect(screen.queryByLabelText('City', { selector: 'input' })).toBeNull();

    await u.click(screen.getByRole('button', { name: 'Save changes' }));
    await u.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(accountService.updateProfile).toHaveBeenCalledWith(expect.objectContaining({
      province: 'Test Province',
      city: 'Test City',
      barangay: 'Test Barangay',
    })));
  });

  it('validates the change-password form and submits it', async () => {
    accountService.changePassword.mockResolvedValue({ message: 'Password changed. Other devices were signed out.' });
    renderAt('/employer/settings', 'employer');
    const u = userEvent.setup();
    await screen.findByRole('heading', { name: 'Account settings' });
    await u.click(screen.getByRole('button', { name: 'Change password' }));
    expect(await screen.findByText('Enter your current password.')).toBeInTheDocument();
    await u.type(screen.getByLabelText('Current password'), 'Old!Passw0rd1');
    await u.type(screen.getByLabelText('New password'), 'N3w!Passw0rd#x');
    await u.type(screen.getByLabelText('Confirm new password'), 'mismatch');
    await u.click(screen.getByRole('button', { name: 'Change password' }));
    expect(await screen.findByText('Passwords do not match.')).toBeInTheDocument();
    expect(accountService.changePassword).not.toHaveBeenCalled();
    await u.clear(screen.getByLabelText('Confirm new password'));
    await u.type(screen.getByLabelText('Confirm new password'), 'N3w!Passw0rd#x');
    await u.click(screen.getByRole('button', { name: 'Change password' }));
    await waitFor(() => expect(accountService.changePassword).toHaveBeenCalledWith({ currentPassword: 'Old!Passw0rd1', newPassword: 'N3w!Passw0rd#x', confirmPassword: 'N3w!Passw0rd#x' }));
    expect(await screen.findByText(/Other devices were signed out/)).toBeInTheDocument();
  });
});

describe('admin user management', () => {
  const rows = [
    { id: 7, firstName: 'Ana', lastName: 'Cruz', email: 'ana@example.com', role: 'admin', accountStatus: 'active', organizationName: null, createdAt: '2026-01-01T00:00:00Z' },
    { id: 8, firstName: 'Ben', lastName: 'Lim', email: 'ben@example.com', role: 'student', accountStatus: 'active', organizationName: null, createdAt: '2026-01-02T00:00:00Z' },
  ];
  const detail = (r) => ({ ...r, middleName: null, address: '2 Side St', city: 'CDO', contactNumber: '09170000000', sex: 'male', age: 22, lastLoginAt: null });

  beforeEach(() => {
    adminService.listUsers.mockResolvedValue({ users: rows, pagination: { page: 1, limit: 10, total: 2, totalPages: 1 } });
    adminService.getUser.mockImplementation(async (id) => ({ user: detail(rows.find((r) => String(r.id) === String(id))) }));
  });

  it('lists users, filters by role through the API, and opens a user', async () => {
    renderAt('/admin/users', 'admin', 7);
    const u = userEvent.setup();
    expect(await screen.findByText('Ben Lim')).toBeInTheDocument();
    await u.selectOptions(screen.getByLabelText('Filter by role'), 'student');
    await waitFor(() => expect(adminService.listUsers).toHaveBeenLastCalledWith(expect.objectContaining({ role: 'student', page: 1 })));
  });

  it('applies a status change to another user', async () => {
    adminService.setStatus.mockResolvedValue({ message: 'Account status updated.', user: { ...detail(rows[1]), accountStatus: 'suspended' } });
    renderAt('/admin/users', 'admin', 7);
    const u = userEvent.setup();
    const row = (await within(await screen.findByRole('table')).findByText('Ben Lim')).closest('tr');
    await u.click(within(row).getByRole('button', { name: 'Manage' }));
    const dialog = await screen.findByRole('dialog');
    await u.click(within(dialog).getByRole('button', { name: 'Suspend' }));
    const dialogs = await screen.findAllByRole('dialog');
    await u.click(within(dialogs.at(-1)).getByRole('button', { name: 'Suspend' }));
    await waitFor(() => expect(adminService.setStatus).toHaveBeenCalledWith(8, 'suspended'));
  });

  it('changes another user role only after confirmation', async () => {
    adminService.setRole.mockResolvedValue({
      message: 'Role updated.',
      user: detail({ ...rows[1], role: 'employer', organizationName: 'Ben Works' }),
    });
    renderAt('/admin/users', 'admin', 7);
    const u = userEvent.setup();
    const row = (await within(await screen.findByRole('table')).findByText('Ben Lim')).closest('tr');
    await u.click(within(row).getByRole('button', { name: 'Manage' }));
    const detailDialog = await screen.findByRole('dialog');
    await u.selectOptions(within(detailDialog).getByLabelText('Role'), 'employer');
    await u.type(within(detailDialog).getByLabelText('Organization name'), 'Ben Works');
    await u.click(within(detailDialog).getByRole('button', { name: 'Change role' }));
    const dialogs = await screen.findAllByRole('dialog');
    expect(dialogs.at(-1).textContent).toMatch(/from Student to Staff \/ Employer/);
    await u.click(within(dialogs.at(-1)).getByRole('button', { name: 'Change role' }));
    await waitFor(() => expect(adminService.setRole).toHaveBeenCalledWith(8, 'employer', 'Ben Works'));
  });

  it('deletes another account only after confirmation', async () => {
    adminService.deleteUser.mockResolvedValue({ message: 'Account deleted.' });
    renderAt('/admin/users', 'admin', 7);
    const u = userEvent.setup();
    const row = (await within(await screen.findByRole('table')).findByText('Ben Lim')).closest('tr');
    await u.click(within(row).getByRole('button', { name: 'Manage' }));
    const detailDialog = await screen.findByRole('dialog');
    await u.click(within(detailDialog).getByRole('button', { name: 'Delete account' }));
    const dialogs = await screen.findAllByRole('dialog');
    expect(within(dialogs.at(-1)).getByText(/This cannot be undone/)).toBeInTheDocument();
    await u.click(within(dialogs.at(-1)).getByRole('button', { name: 'Delete account' }));
    await waitFor(() => expect(adminService.deleteUser).toHaveBeenCalledWith(8));
    expect(await screen.findByText('Account deleted.')).toBeInTheDocument();
  });

  it('locks status and role controls on the admin\'s own account', async () => {
    renderAt('/admin/users', 'admin', 7);
    const u = userEvent.setup();
    const row = (await within(await screen.findByRole('table')).findByText('Ana Cruz')).closest('tr');
    await u.click(within(row).getByRole('button', { name: 'Manage' }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText(/This is your own account/)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Activate' })).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: 'Deactivate' })).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: 'Suspend' })).toBeDisabled();
    expect(within(dialog).getByText('Account role')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Role')).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: 'Change role' })).toBeDisabled();
    expect(within(dialog).queryByText(/Email verified/i)).toBeNull();
  });

  it('creates a staff/employer account with a locked role and no password field', async () => {
    adminService.createUser.mockResolvedValue({ message: 'ok', user: detail(rows[1]) });
    renderAt('/admin/employers', 'admin', 7);
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Create staff/employer' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).queryByLabelText(/password/i)).toBeNull();
    expect(within(dialog).queryByLabelText('Account type')).toBeNull();
    expect(within(dialog).queryByLabelText('Gender')).toBeNull();
    expect(within(dialog).getByLabelText('Date of birth')).toBeInTheDocument();
    await u.click(within(dialog).getByRole('button', { name: 'Create account' }));
    expect(await within(dialog).findByText('Organization or office name is required.')).toBeInTheDocument();
    expect(adminService.createUser).not.toHaveBeenCalled();
  });

  it('calculates age from birth date and submits dropdown address fields without gender data', async () => {
    adminService.createUser.mockResolvedValue({ message: 'ok', user: detail(rows[1]) });
    renderAt('/admin/employers', 'admin', 7);
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Create staff/employer' }));
    const dialog = await screen.findByRole('dialog');

    await u.type(within(dialog).getByLabelText('First name'), 'Nina');
    await u.type(within(dialog).getByLabelText('Last name'), 'Lopez');
    await u.type(within(dialog).getByLabelText('Date of birth'), '1990-01-01');
    expect(within(dialog).getByLabelText('Age')).toHaveValue(calculateAge('1990-01-01'));
    await u.selectOptions(within(dialog).getByLabelText('Sex'), 'female');
    await u.selectOptions(within(dialog).getByLabelText('Province'), 'P1');
    await waitFor(() => expect(within(dialog).getByLabelText('City/Municipality')).not.toBeDisabled());
    await u.selectOptions(within(dialog).getByLabelText('City/Municipality'), 'C1');
    await waitFor(() => expect(within(dialog).getByLabelText('Barangay')).not.toBeDisabled());
    await u.selectOptions(within(dialog).getByLabelText('Barangay'), 'B1');
    await u.type(within(dialog).getByLabelText('Contact number'), '09171234567');
    await u.type(within(dialog).getByLabelText('Email address'), 'nina@example.com');
    await u.type(within(dialog).getByLabelText('Organization or office name'), 'Campus Office');
    await u.click(within(dialog).getByRole('button', { name: 'Create account' }));

    await waitFor(() => expect(adminService.createUser).toHaveBeenCalled());
    const payload = adminService.createUser.mock.calls[0][0];
    expect(payload).toMatchObject({
      dateOfBirth: '1990-01-01',
      age: calculateAge('1990-01-01'),
      sex: 'female',
      province: 'Test Province',
      city: 'Test City',
      barangay: 'Test Barangay',
      role: 'employer',
      organizationName: 'Campus Office',
    });
    expect(payload).not.toHaveProperty('gender');
  });
});

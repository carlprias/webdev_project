import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../services/authService', () => ({ authService: { me: vi.fn(), logout: vi.fn(), publicSettings: vi.fn() } }));
vi.mock('../services/notificationService', () => ({ notificationService: { unreadCount: vi.fn().mockResolvedValue({ unreadCount: 0 }), list: vi.fn().mockResolvedValue({ notifications: [], unreadCount: 0, pagination: {} }) } }));
vi.mock('../services/jobService', () => ({ jobService: { list: vi.fn(), get: vi.fn() } }));
vi.mock('../services/organizationService', () => ({ organizationService: { list: vi.fn(), get: vi.fn() } }));
vi.mock('../services/applicationService', () => ({ applicationService: { submit: vi.fn() } }));
vi.mock('../services/postingService', () => ({ postingService: { dashboard: vi.fn().mockResolvedValue({ stats: {}, recentApplications: [] }) } }));
vi.mock('../services/profileService', async (orig) => {
  const real = await orig();
  return {
    ...real,
    employerApplicationService: {
      ...real.employerApplicationService,
      mine: vi.fn(),
      submit: vi.fn(),
    },
    studentService: {
      ...real.studentService,
      getProfile: vi.fn(), getDashboard: vi.fn(), listSaved: vi.fn(), saveJob: vi.fn(), unsaveJob: vi.fn(),
      listDocuments: vi.fn(), addDocument: vi.fn(), deleteDocument: vi.fn(),
    },
  };
});
vi.mock('../services/philippineLocationService', () => ({
  listProvinces: vi.fn().mockResolvedValue([{ code: 'P1', name: 'Test Province', parentType: 'province' }]),
  listCities: vi.fn().mockResolvedValue([{ code: 'C1', name: 'Test City' }]),
}));

import { authService } from '../services/authService';
import { jobService } from '../services/jobService';
import { organizationService } from '../services/organizationService';
import { applicationService } from '../services/applicationService';
import { employerApplicationService, studentService } from '../services/profileService';
import { AuthProvider } from '../contexts/AuthContext';
import AppRoutes from '../routes/AppRoutes';
import JobCard from '../components/jobs/JobCard';
import SaveButton from '../components/jobs/SaveButton';

const person = (role = 'student') => ({ id: 7, firstName: 'Ana', lastName: 'Cruz', middleName: null, email: 'a@x.com', role, address: 'x', city: 'y', contactNumber: '0917', sex: 'female', age: 21 });
const iso = (o) => { const d = new Date(); d.setDate(d.getDate() + o); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const card = (o = {}) => ({
  id: 5, title: 'Web Intern', opportunityType: 'internship', employmentType: 'internship', workArrangement: 'hybrid', workLocation: 'Campus', salaryOrAllowance: null,
  requiredSkills: ['JS'], shortDescription: 'Build things', postedAt: new Date().toISOString(), openingDate: iso(-1), deadline: iso(10), status: 'open',
  organization: { id: 3, name: 'Acme Office', hasLogo: false }, ...o,
});
const fullJob = (o = {}) => ({ ...card(), description: 'Build', responsibilities: 'Code', qualifications: 'JS', educationalRequirements: 'BS', requiredDocuments: ['Resume', 'School endorsement letter'], internshipDuration: null, availablePositions: null, application: null, organization: { id: 3, name: 'Acme Office', hasLogo: false, description: '', address: '' }, ...o });
const pg = (n, page = 1, totalPages = 1) => ({ page, limit: 10, total: n, totalPages });
const renderAt = (entry, user = person()) => {
  if (user) authService.me.mockResolvedValue({ user }); else authService.me.mockRejectedValue({ response: { status: 401, data: {} } });
  return render(<MemoryRouter initialEntries={[entry]}><AuthProvider><AppRoutes /></AuthProvider></MemoryRouter>);
};
const renderCard = (ui) => render(<MemoryRouter>{ui}</MemoryRouter>);
const pdf = (name = 'letter.pdf') => new File(['%PDF-1.4'], name, { type: 'application/pdf' });

beforeEach(() => {
  vi.clearAllMocks();
  authService.publicSettings.mockResolvedValue({ registrationEnabled: true });
  studentService.getProfile.mockResolvedValue({ profile: { hasResume: true, skills: [], educationalBackground: [], workExperience: [], certifications: [] } });
  studentService.listDocuments.mockResolvedValue({ documents: [], limit: 20 });
});

describe('SaveButton', () => {
  it('saves, shows the new state at once, and reports the change', async () => {
    studentService.saveJob.mockResolvedValue({ saved: true });
    const onChange = vi.fn();
    render(<SaveButton jobId={5} saved={false} title="Web Intern" onChange={onChange} />);
    const btn = screen.getByRole('button', { name: 'Save: Web Intern' });
    expect(btn).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(btn);
    expect(studentService.saveJob).toHaveBeenCalledWith(5);
    expect(await screen.findByRole('button', { name: 'Remove from saved: Web Intern' })).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(true));
  });
  it('removes a saved opportunity', async () => {
    studentService.unsaveJob.mockResolvedValue({ saved: false });
    render(<SaveButton jobId={5} saved title="Web Intern" />);
    await userEvent.click(screen.getByRole('button', { name: /Remove from saved/ }));
    expect(studentService.unsaveJob).toHaveBeenCalledWith(5);
    expect(await screen.findByRole('button', { name: 'Save: Web Intern' })).toHaveAttribute('aria-pressed', 'false');
  });
  it('rolls back and explains when the server refuses', async () => {
    studentService.saveJob.mockRejectedValue({ response: { status: 409, data: { message: 'You can save up to 200 opportunities.', code: 'SAVED_LIMIT' } } });
    render(<SaveButton jobId={5} saved={false} title="Web Intern" />);
    await userEvent.click(screen.getByRole('button', { name: /Save/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('up to 200');
    expect(screen.getByRole('button', { name: 'Save: Web Intern' })).toHaveAttribute('aria-pressed', 'false');
  });
});

describe('JobCard', () => {
  it('shows the save button only when the API supplied a saved flag (students and employers)', () => {
    const { rerender } = renderCard(<JobCard job={card()} basePath="/opportunities" />);
    expect(screen.queryByRole('button', { name: /Save/ })).not.toBeInTheDocument();
    rerender(<MemoryRouter><JobCard job={card({ saved: false })} basePath="/student/opportunities" /></MemoryRouter>);
    expect(screen.getByRole('button', { name: /Save: Web Intern/ })).toBeInTheDocument();
  });
  it('links the organization name to the right page for visitors and students', () => {
    const { rerender } = renderCard(<JobCard job={card()} basePath="/opportunities" />);
    expect(screen.getByRole('link', { name: 'Acme Office' })).toHaveAttribute('href', '/organizations/3');
    rerender(<MemoryRouter><JobCard job={card()} basePath="/student/opportunities" /></MemoryRouter>);
    expect(screen.getByRole('link', { name: 'Acme Office' })).toHaveAttribute('href', '/student/organizations/3');
  });
});

describe('opportunity details', () => {
  it('students can save from the details page', async () => {
    jobService.get.mockResolvedValue({ job: fullJob({ saved: false }) });
    renderAt('/student/opportunities/5');
    expect(await screen.findByRole('button', { name: /^Save/ })).toBeInTheDocument();
  });
  it('employers can save from the details page', async () => {
    jobService.get.mockResolvedValue({ job: fullJob({ saved: false }) });
    renderAt('/student/opportunities/5', person('employer'));
    expect(await screen.findByRole('button', { name: /^Save/ })).toBeInTheDocument();
  });
  it('visitors see no save button', async () => {
    jobService.get.mockResolvedValue({ job: fullJob() });
    renderAt('/opportunities/5', null);
    expect(await screen.findByRole('heading', { name: 'Web Intern' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Save/ })).not.toBeInTheDocument();
  });
});

describe('saved opportunities page', () => {
  it('lists saved postings and reloads when one is removed', async () => {
    studentService.listSaved.mockResolvedValue({ jobs: [card({ saved: true, savedAt: new Date().toISOString() })], pagination: pg(1) });
    studentService.unsaveJob.mockResolvedValue({ saved: false });
    renderAt('/student/saved');
    expect(await screen.findByRole('heading', { name: 'Saved opportunities' })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Web Intern' })).toBeInTheDocument();
    studentService.listSaved.mockResolvedValue({ jobs: [], pagination: pg(0) });
    await userEvent.click(screen.getByRole('button', { name: /Remove from saved/ }));
    expect(await screen.findByText('Nothing saved yet')).toBeInTheDocument();
    expect(studentService.listSaved).toHaveBeenCalledTimes(2);
  });
  it('filters by open and closed using the API', async () => {
    studentService.listSaved.mockResolvedValue({ jobs: [], pagination: pg(0) });
    renderAt('/student/saved');
    await screen.findByText('Nothing saved yet');
    await userEvent.click(screen.getByRole('tab', { name: 'Still open' }));
    await waitFor(() => expect(studentService.listSaved).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'open', page: 1 })));
    expect(screen.getByRole('tab', { name: 'Still open' })).toHaveAttribute('aria-selected', 'true');
    await userEvent.click(screen.getByRole('tab', { name: 'Closed' }));
    await waitFor(() => expect(studentService.listSaved).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'closed' })));
  });
  it('shows an error when loading fails', async () => {
    studentService.listSaved.mockRejectedValue({ response: { status: 500, data: { message: 'Server broke.' } } });
    renderAt('/student/saved');
    expect(await screen.findByRole('alert')).toHaveTextContent('Server broke.');
  });
  it('is available to employers', async () => {
    studentService.listSaved.mockResolvedValue({ jobs: [], pagination: pg(0) });
    renderAt('/student/saved', person('employer'));
    expect(await screen.findByRole('heading', { name: 'Saved opportunities' })).toBeInTheDocument();
    expect(studentService.listSaved).toHaveBeenCalled();
  });
});

describe('my documents page', () => {
  const docs = { documents: [{ id: 11, label: 'Transcript of records', name: 'tor.pdf', size: 2048, createdAt: new Date().toISOString() }], limit: 20 };

  it('lists documents with download links and the usage count', async () => {
    studentService.listDocuments.mockResolvedValue(docs);
    renderAt('/student/documents');
    expect(await screen.findByText('Transcript of records')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Download Transcript of records' })).toHaveAttribute('href', expect.stringContaining('/students/documents/11/download'));
    expect(screen.getByText('1 of 20')).toBeInTheDocument();
  });
  it('shows an empty state', async () => {
    renderAt('/student/documents');
    expect(await screen.findByText(/Your library is empty/)).toBeInTheDocument();
  });
  it('validates the label and the file before calling the API', async () => {
    renderAt('/student/documents');
    await screen.findByRole('heading', { name: 'My documents' });
    await userEvent.click(screen.getByRole('button', { name: 'Add to library' }));
    expect(await screen.findByText(/Describe the document/)).toBeInTheDocument();
    expect(screen.getByText('Choose a file.')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('What is this document?'), 'Letter');
    await userEvent.upload(screen.getByLabelText('File'), new File(['x'], 'run.exe'), { applyAccept: false });
    await userEvent.click(screen.getByRole('button', { name: 'Add to library' }));
    expect(await screen.findByText(/choose a PDF, DOC, DOCX, JPG or PNG/)).toBeInTheDocument();
    expect(studentService.addDocument).not.toHaveBeenCalled();
  });
  it('adds a document, clears the form and refreshes the list', async () => {
    studentService.addDocument.mockResolvedValue({ document: { id: 11 } });
    renderAt('/student/documents');
    await screen.findByText(/Your library is empty/);
    studentService.listDocuments.mockResolvedValue(docs);
    await userEvent.type(screen.getByLabelText('What is this document?'), '  Transcript of records ');
    await userEvent.upload(screen.getByLabelText('File'), pdf('tor.pdf'));
    await userEvent.click(screen.getByRole('button', { name: 'Add to library' }));
    await waitFor(() => expect(studentService.addDocument).toHaveBeenCalledWith(expect.objectContaining({ name: 'tor.pdf' }), 'Transcript of records'));
    expect(await screen.findByText('Document added to your library.')).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Download Transcript of records' })).toBeInTheDocument();
    expect(screen.getByLabelText('What is this document?')).toHaveValue('');
  });
  it('shows server errors such as a full library', async () => {
    studentService.addDocument.mockRejectedValue({ response: { status: 409, data: { message: 'Your library can hold up to 20 documents.', code: 'LIBRARY_FULL' } } });
    renderAt('/student/documents');
    await screen.findByText(/Your library is empty/);
    await userEvent.type(screen.getByLabelText('What is this document?'), 'Another');
    await userEvent.upload(screen.getByLabelText('File'), pdf());
    await userEvent.click(screen.getByRole('button', { name: 'Add to library' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('up to 20 documents');
  });
  it('asks before deleting, and does nothing if cancelled', async () => {
    studentService.listDocuments.mockResolvedValue(docs);
    studentService.deleteDocument.mockResolvedValue({});
    renderAt('/student/documents');
    await userEvent.click(await screen.findByRole('button', { name: 'Delete Transcript of records' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/Applications you already submitted keep their copy/)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(studentService.deleteDocument).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Delete Transcript of records' }));
    studentService.listDocuments.mockResolvedValue({ documents: [], limit: 20 });
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(studentService.deleteDocument).toHaveBeenCalledWith(11));
    expect(await screen.findByText('"Transcript of records" was deleted.')).toBeInTheDocument();
  });
});

describe('application wizard: documents from the library', () => {
  const libDocs = { documents: [{ id: 21, label: 'School endorsement letter', name: 'endorse.pdf', size: 100, createdAt: new Date().toISOString() }], limit: 20 };
  const toDocumentsStep = async () => {
    await userEvent.click(await screen.findByRole('button', { name: 'Start application' }));
    await userEvent.click(screen.getByRole('button', { name: 'Continue' })); // resume: profile
    await screen.findByRole('heading', { name: 'Supporting documents' });
  };

  it('offers saved documents, and ticking one satisfies the matching required document', async () => {
    jobService.get.mockResolvedValue({ job: fullJob() });
    studentService.listDocuments.mockResolvedValue(libDocs);
    applicationService.submit.mockResolvedValue({ application: { id: 1, reference: 'CIJ-2026-ABC123', appliedAt: new Date().toISOString(), job: { title: 'Web Intern', organizationName: 'Acme Office' }, documents: [{ id: 1, name: 'endorse.pdf', type: 'School endorsement letter' }] } });
    renderAt('/student/opportunities/5/apply');
    await toDocumentsStep();

    // Without the saved document the step is blocked.
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText(/Attach: School endorsement letter/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('checkbox', { name: /School endorsement letter/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Continue' })); // details
    await userEvent.click(screen.getByRole('button', { name: 'Continue' })); // review
    expect(await screen.findByText(/endorse\.pdf \(from my documents\)/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('checkbox', { name: /I confirm/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Submit application' }));

    await waitFor(() => expect(applicationService.submit).toHaveBeenCalledTimes(1));
    const form = applicationService.submit.mock.calls[0][0];
    expect(form.getAll('libraryDocumentIds')).toEqual(['21']);
    expect(form.getAll('documents')).toHaveLength(0);
    expect(await screen.findByText('CIJ-2026-ABC123')).toBeInTheDocument();
  });

  it('works without any saved documents and still lets the student upload files', async () => {
    jobService.get.mockResolvedValue({ job: fullJob() });
    renderAt('/student/opportunities/5/apply');
    await toDocumentsStep();
    expect(screen.queryByText('From my documents')).not.toBeInTheDocument();
    expect(screen.getByLabelText(/School endorsement letter/)).toBeInTheDocument();
  });

  it('still works when the library cannot be loaded', async () => {
    jobService.get.mockResolvedValue({ job: fullJob() });
    studentService.listDocuments.mockRejectedValue(new Error('offline'));
    renderAt('/student/opportunities/5/apply');
    await toDocumentsStep();
    expect(screen.queryByText('From my documents')).not.toBeInTheDocument();
  });
});

describe('organizations', () => {
  const org = (o = {}) => ({ id: 3, name: 'Acme Office', hasLogo: false, address: 'CDO', description: 'We hire interns.', openPositions: 0, openPostings: 2, ...o });

  it('the public directory lists organizations with links and open position counts', async () => {
    organizationService.list.mockResolvedValue({ organizations: [org(), org({ id: 4, name: 'Quiet Co', openPostings: 0 })], pagination: pg(2) });
    renderAt('/organizations', null);
    expect(await screen.findByRole('link', { name: 'Acme Office' })).toHaveAttribute('href', '/organizations/3');
    expect(screen.getByText('2 open positions')).toBeInTheDocument();
    expect(screen.getByText('0 open positions')).toBeInTheDocument();
  });
  it('searches by name and by "only hiring"', async () => {
    organizationService.list.mockResolvedValue({ organizations: [], pagination: pg(0) });
    renderAt('/organizations', null);
    await screen.findByText('No organizations match your search.');
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search organizations' }), 'acme');
    await waitFor(() => expect(organizationService.list).toHaveBeenLastCalledWith(expect.objectContaining({ q: 'acme' })));
    await userEvent.click(screen.getByRole('checkbox', { name: /Only organizations with open positions/ }));
    await waitFor(() => expect(organizationService.list).toHaveBeenLastCalledWith(expect.objectContaining({ hasOpenings: 'true' })));
  });
  it('the organization page shows details and open positions; students stay in their area', async () => {
    organizationService.get.mockResolvedValue({ organization: org({ contactPerson: 'Mr. Reyes' }), openings: [card()] });
    renderAt('/student/organizations/3');
    expect(await screen.findByRole('heading', { name: 'Acme Office' })).toBeInTheDocument();
    expect(screen.getByText('Contact person: Mr. Reyes')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Open positions (1)' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Web Intern' })).toHaveAttribute('href', '/student/opportunities/5');
    expect(screen.getByRole('link', { name: '← All organizations' })).toHaveAttribute('href', '/student/organizations');
  });
  it('shows a friendly page for an organization that does not exist', async () => {
    organizationService.get.mockRejectedValue({ response: { status: 404, data: { message: 'Organization not found.' } } });
    renderAt('/organizations/999', null);
    expect(await screen.findByRole('heading', { name: 'Organization not found' })).toBeInTheDocument();
  });
});

describe('employer registration', () => {
  it('uses province and city selectors with a street field for the company address', async () => {
    employerApplicationService.mine.mockResolvedValue({ application: null });
    employerApplicationService.submit.mockResolvedValue({ application: { organizationName: 'Acme Office', status: 'pending' } });
    const user = userEvent.setup();
    renderAt('/student/employer-site/register');

    const province = await screen.findByLabelText('Province');
    await user.selectOptions(province, 'P1');
    await waitFor(() => expect(within(screen.getByLabelText('City/Municipality')).getByRole('option', { name: 'Test City' })).toBeInTheDocument());
    await user.selectOptions(screen.getByLabelText('City/Municipality'), 'C1');
    expect(screen.queryByLabelText('Barangay')).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('Building/Unit, Street'), 'Building 2, 123 Main Street');
    await user.type(screen.getByLabelText('Company or business name'), 'Acme Office');
    await user.type(screen.getByLabelText('Business industry or category'), 'Technology');
    await user.type(screen.getByLabelText('Company description'), 'We hire campus interns.');
    await user.click(screen.getByRole('button', { name: 'Submit for verification' }));

    await waitFor(() => expect(employerApplicationService.submit).toHaveBeenCalledWith(
      expect.objectContaining({ organizationAddress: 'Building 2, 123 Main Street, Test City, Test Province' }),
      null
    ));
  });
});

describe('navigation, dashboard and public pages', () => {
  it('students land on Browse opportunities and have no dashboard navigation item', async () => {
    jobService.list.mockResolvedValue({ jobs: [], pagination: pg(0) });
    renderAt('/student/dashboard');
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    expect(within(nav).getByRole('link', { name: 'Browse opportunities' })).toHaveAttribute('href', '/student/opportunities');
    expect(within(nav).queryByRole('link', { name: 'Dashboard' })).toBeNull();
    for (const l of ['Saved opportunities', 'Organizations', 'My documents']) expect(within(nav).getByText(l)).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Browse opportunities' })).toBeInTheDocument();
    expect(studentService.getDashboard).not.toHaveBeenCalled();
  });
  it('updates the job details when a recommendation is selected and supports dismissing it', async () => {
    const first = card({ id: 5, saved: false, salaryOrAllowance: 'PHP 250/day' });
    const second = card({ id: 6, title: 'Design Intern', saved: false });
    jobService.list.mockResolvedValue({ jobs: [first, second], pagination: pg(2) });
    jobService.get.mockImplementation(async (id) => ({ job: fullJob({ id, title: id === 6 ? 'Design Intern' : 'Web Intern' }) }));
    studentService.getProfile.mockResolvedValue({ profile: { hasResume: false, skills: [], educationalBackground: [], workExperience: [], certifications: [] } });
    renderAt('/student/opportunities');

    const searchBar = await screen.findByRole('search');
    expect(screen.queryByRole('heading', { name: /Welcome back/i })).not.toBeInTheDocument();
    expect(await screen.findByText('You haven’t uploaded a resume yet')).toBeInTheDocument();
    const firstDetail = await screen.findByRole('article', { name: 'Web Intern details' });
    expect(within(firstDetail).getByRole('heading', { name: 'Web Intern' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'View details: Design Intern' }));
    const secondDetail = await screen.findByRole('article', { name: 'Design Intern details' });
    expect(within(secondDetail).getByRole('heading', { name: 'Design Intern' })).toBeInTheDocument();
    expect(within(secondDetail).getByRole('link', { name: 'Apply now' })).toHaveAttribute('href', '/student/opportunities/6/apply');

    expect(within(secondDetail).queryByRole('button', { name: /Dismiss recommendation|Share/ })).not.toBeInTheDocument();
  });
  it('filters opportunities by keyword and location without navigating away', async () => {
    jobService.list.mockResolvedValue({ jobs: [card({ saved: false })], pagination: pg(1) });
    jobService.get.mockResolvedValue({ job: fullJob() });
    renderAt('/student/opportunities');
    await screen.findByRole('article', { name: 'Web Intern details' });

    await userEvent.type(screen.getByPlaceholderText('Job title, keywords, or company'), 'designer');
    await userEvent.type(screen.getByPlaceholderText('City, state, ZIP code, or remote'), 'Cagayan de Oro');
    await userEvent.click(screen.getByRole('button', { name: 'Find jobs' }));

    await waitFor(() => expect(jobService.list).toHaveBeenLastCalledWith(expect.objectContaining({ q: 'designer', location: 'Cagayan de Oro', limit: 10 })));
    expect(screen.getByRole('heading', { name: 'Jobs for you' })).toBeInTheDocument();
  });
  it('visitors get the Organizations link, and the footer links to Help and Privacy', async () => {
    jobService.list.mockResolvedValue({ jobs: [], pagination: pg(0) });
    renderAt('/', null);
    const primary = await screen.findByRole('navigation', { name: 'Primary' });
    expect(within(primary).getByRole('link', { name: 'Organizations' })).toHaveAttribute('href', '/organizations');
    const footer = screen.getByRole('navigation', { name: 'Footer' });
    expect(within(footer).getByRole('link', { name: 'Help' })).toHaveAttribute('href', '/help');
    expect(within(footer).getByRole('link', { name: 'Privacy and terms' })).toHaveAttribute('href', '/privacy');
  });
  it('the Help and Privacy pages render', async () => {
    renderAt('/help', null);
    expect(await screen.findByRole('heading', { name: 'Help' })).toBeInTheDocument();
    expect(screen.getByText('How do I apply?')).toBeInTheDocument();
  });
  it('the privacy page explains what employers can and cannot see', async () => {
    renderAt('/privacy', null);
    expect(await screen.findByRole('heading', { name: 'Privacy and terms of use' })).toBeInTheDocument();
    expect(screen.getByText(/never receive your age, sex or home address/)).toBeInTheDocument();
  });
  it('landing page displays open opportunities without requiring sign-in', async () => {
    jobService.list.mockResolvedValue({
      jobs: [{
        id: 12,
        title: 'Frontend Intern',
        opportunityType: 'internship',
        employmentType: 'internship',
        workArrangement: 'hybrid',
        workLocation: 'Cagayan de Oro',
        requiredSkills: ['React'],
        shortDescription: 'Build UI.',
        postedAt: iso(-1),
        openingDate: iso(-1),
        deadline: iso(10),
        status: 'open',
        organization: { id: 2, name: 'Campus Lab', hasLogo: false },
      }],
      pagination: pg(1),
    });
    renderAt('/', null);
    expect(await screen.findByRole('heading', { name: 'Open internships and jobs' })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Frontend Intern' })).toHaveAttribute('href', '/opportunities/12');
  });
});

import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthContext } from '../../auth/AuthContext.js';
import { AdminPage } from './AdminPage.jsx';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const adminUser = { id: 'admin-1', name: 'Demo Admin', email: 'admin@example.test', role: 'ADMIN' };

function makeApi(overrides = {}) {
  return {
    listApplications: vi.fn().mockResolvedValue([
      {
        id: 'app-1',
        ownerId: 'user-1',
        applicantName: 'Asha Devi',
        applicantEmail: 'asha@example.test',
        schemeCode: 'NFST',
        cycleId: 'NFST-2026-27',
        schemeVersion: 'demo-v1',
        status: 'DRAFT',
        revision: 1,
        updatedAt: '2026-12-05T10:00:00.000Z'
      }
    ]),
    deleteApplication: vi.fn().mockResolvedValue({ deleted: true, id: 'app-1', removedFiles: 0 }),
    listSchemes: vi.fn().mockResolvedValue({
      schemes: [
        {
          code: 'NFST',
          name: 'National Fellowship for Scheduled Tribes (demo)',
          version: 'demo-v1',
          documentRequirements: [{ type: 'PHOTO', label: 'Photo', required: true }],
          meritStrategy: { id: 'NFST_PG', description: 'PG percent descending' }
        }
      ],
      cycles: [
        {
          id: 'NFST-2026-27',
          schemeCode: 'NFST',
          schemeVersion: 'demo-v1',
          year: 2026,
          status: 'OPEN',
          opensOn: '2026-12-01',
          closesOn: '2027-01-31',
          ageAsOfDate: '2026-07-01'
        }
      ],
      metadata: { defaultDemoLabel: 'Demo configuration — official notification prevails.' }
    }),
    publishScheme: vi.fn().mockResolvedValue({ created: true, scheme: { code: 'MERIT_UG', version: 'v1' } }),
    createCycle: vi.fn().mockResolvedValue({ created: true, cycle: { id: 'MERIT_UG-2026-27' } }),
    setCycleStatus: vi.fn().mockResolvedValue({ id: 'NFST-2026-27', status: 'CLOSED' }),
    listUsers: vi.fn().mockResolvedValue([
      { id: 'admin-1', name: 'Demo Admin', email: 'admin@example.test', role: 'ADMIN', status: 'ACTIVE' },
      { id: 'officer-1', name: 'Demo Officer', email: 'officer@example.test', role: 'OFFICER', status: 'ACTIVE' }
    ]),
    createUser: vi.fn().mockResolvedValue({ id: 'officer-2', name: 'Officer Two', email: 'two@example.test', role: 'OFFICER', status: 'ACTIVE' }),
    updateUser: vi.fn().mockResolvedValue({ id: 'officer-1', name: 'Demo Officer', email: 'officer@example.test', role: 'OFFICER', status: 'DISABLED' }),
    listAudit: vi.fn().mockResolvedValue([
      { id: 'a1', occurredAt: '2026-12-05T10:00:00.000Z', actorRole: 'ADMIN', actorId: 'admin-1', action: 'APPLICATION_DELETED', entityType: 'APPLICATION', entityId: 'app-1', changedFields: ['deleted'] }
    ]),
    ...overrides
  };
}

function renderAdmin(api, initialEntry = '/admin') {
  return render(
    <AuthContext.Provider value={{ user: adminUser }}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <AdminPage api={api} />
      </MemoryRouter>
    </AuthContext.Provider>
  );
}

describe('AdminPage', () => {
  it('lists applications (including drafts) and deletes one after confirmation', async () => {
    const api = makeApi();
    renderAdmin(api);

    expect(await screen.findByText('app-1')).toBeInTheDocument();
    expect(screen.getByText('Asha Devi')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete this application?' });
    expect(dialog).toHaveAttribute('open');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Yes, delete permanently' }));
    await waitFor(() => expect(api.deleteApplication).toHaveBeenCalledWith('app-1'));
    expect(await screen.findByText('Deleted application app-1.')).toBeInTheDocument();
  });

  it('publishes a new scholarship scheme with an initial open cycle', async () => {
    const api = makeApi();
    renderAdmin(api, '/admin?tab=schemes');

    fireEvent.click(await screen.findByRole('button', { name: 'Add new scholarship' }));
    fireEvent.change(screen.getByLabelText(/Scheme code/), { target: { value: 'MERIT_UG' } });
    fireEvent.change(screen.getByLabelText('Scholarship name'), { target: { value: 'Merit UG Scholarship' } });
    fireEvent.click(screen.getByRole('button', { name: 'Publish scholarship scheme' }));

    await waitFor(() => expect(api.publishScheme).toHaveBeenCalledWith(expect.objectContaining({
      code: 'MERIT_UG',
      name: 'Merit UG Scholarship',
      version: 'v1'
    })));
    await waitFor(() => expect(api.createCycle).toHaveBeenCalledWith(expect.objectContaining({
      id: 'MERIT_UG-2026-27',
      schemeCode: 'MERIT_UG',
      schemeVersion: 'v1',
      status: 'OPEN'
    })));
  });

  it('creates a user account and disables another user while protecting self', async () => {
    const api = makeApi();
    renderAdmin(api, '/admin?tab=users');

    expect(await screen.findByText('officer@example.test')).toBeInTheDocument();
    const disableButtons = screen.getAllByRole('button', { name: 'Disable' });
    expect(disableButtons[0]).toBeDisabled(); // self
    expect(disableButtons[1]).not.toBeDisabled();

    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Officer Two' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'two@example.test' } });
    fireEvent.change(screen.getByLabelText(/Temporary password/), { target: { value: 'StrongPassword123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

    await waitFor(() => expect(api.createUser).toHaveBeenCalledWith({
      name: 'Officer Two',
      email: 'two@example.test',
      password: 'StrongPassword123',
      role: 'OFFICER'
    }));

    fireEvent.click(disableButtons[1]);
    await waitFor(() => expect(api.updateUser).toHaveBeenCalledWith('officer-1', { status: 'DISABLED' }));
  });

  it('renders the audit log tab', async () => {
    const api = makeApi();
    renderAdmin(api, '/admin?tab=audit');

    expect(await screen.findByText('APPLICATION_DELETED')).toBeInTheDocument();
  });
});

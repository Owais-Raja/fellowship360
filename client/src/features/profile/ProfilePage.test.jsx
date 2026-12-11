import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthContext } from '../../auth/AuthContext.js';
import { ApiError, apiRequest } from '../../api/client.js';
import { ProfilePage } from './ProfilePage.jsx';

vi.mock('../../api/client.js', async (importOriginal) => ({ ...(await importOriginal()), apiRequest: vi.fn() }));

afterEach(cleanup);

const empty = { personal: {}, community: {}, address: {}, education: {}, bank: {} };
const contact = { name: 'Synthetic Applicant', email: 'a@example.test', phone: '+919876543210' };
const incomplete = (done = ['contact']) => ({
  contact, ...empty,
  completeness: {
    complete: false, requiredDone: done.length, requiredTotal: 5,
    sections: ['contact', 'personal', 'community', 'address', 'education', 'bank'].map((key) => ({ key, required: key !== 'bank', complete: done.includes(key) }))
  }
});
const ADDRESS = { state: 'Odisha', district: 'Koraput', village: 'Synthetic Village', pin: '764001', line: 'Ward 3' };

function show() {
  const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
  const auth = { user: { id: 'u1', name: contact.name, role: 'APPLICANT' }, signOut: vi.fn(), updateUser: vi.fn() };
  return render(
    <AuthContext.Provider value={auth}>
      <QueryClientProvider client={client}><MemoryRouter><ProfilePage /></MemoryRouter></QueryClientProvider>
    </AuthContext.Provider>
  );
}

beforeEach(() => { apiRequest.mockReset(); });

describe('My profile', () => {
  it('shows how far along the applicant is, and a section for everything that is still to do', async () => {
    apiRequest.mockResolvedValue({ data: incomplete() });
    show();
    expect(await screen.findByRole('heading', { name: '1 of 5 required sections done' })).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Required profile sections done' })).toHaveAttribute('aria-valuenow', '20');
    for (const title of ['Contact', 'Personal details', 'Community and family income', 'Address', 'Education', 'Bank details']) {
      expect(screen.getByRole('heading', { name: title })).toBeInTheDocument();
    }
    expect(within(screen.getByRole('region', { name: 'Bank details' })).getByText('Optional for now')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Address' })).getByText('To do')).toBeInTheDocument();
    expect(screen.getByText('a@example.test')).toBeInTheDocument();
  });

  it('explains each field with an i button', async () => {
    apiRequest.mockResolvedValue({ data: incomplete() });
    show();
    const address = await screen.findByRole('region', { name: 'Address' });
    await userEvent.click(within(address).getByRole('button', { name: /PIN code/i }));
    expect(await screen.findByText(/6-digit postal PIN code/)).toBeInTheDocument();
  });

  it('does not send a section with empty required fields, and says which', async () => {
    apiRequest.mockResolvedValue({ data: incomplete() });
    show();
    const address = await screen.findByRole('region', { name: 'Address' });
    await userEvent.click(within(address).getByRole('button', { name: 'Save address' }));
    expect(await within(address).findByText('There is a problem')).toBeInTheDocument();
    expect(within(address).getAllByText('This is required').length).toBeGreaterThanOrEqual(5);
    expect(apiRequest).toHaveBeenCalledTimes(1); // only the initial load
  });

  it('saves one section as a whole, then shows Saved and the new progress', async () => {
    apiRequest.mockResolvedValueOnce({ data: incomplete() });
    apiRequest.mockResolvedValueOnce({ data: { ...incomplete(['contact', 'address']), address: ADDRESS } });
    show();
    const address = await screen.findByRole('region', { name: 'Address' });
    for (const [label, value] of [['State', 'Odisha'], ['District', 'Koraput'], ['Village or town', 'Synthetic Village'], ['PIN code', '764001'], ['Full address', 'Ward 3']]) {
      await userEvent.type(within(address).getByLabelText(label), value);
    }
    await userEvent.click(within(address).getByRole('button', { name: 'Save address' }));
    await waitFor(() => expect(apiRequest).toHaveBeenLastCalledWith('/profile', { method: 'PATCH', body: { address: ADDRESS } }));
    expect(await within(address).findByText('Saved.')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: '2 of 5 required sections done' })).toBeInTheDocument();
  });

  it('shows the server\'s message next to the field it is about', async () => {
    apiRequest.mockResolvedValueOnce({ data: incomplete() });
    apiRequest.mockRejectedValueOnce(new ApiError({ status: 400, code: 'VALIDATION_ERROR', message: 'Check the highlighted fields', fields: { 'address.pin': 'A PIN code has 6 digits' } }));
    show();
    const address = await screen.findByRole('region', { name: 'Address' });
    for (const [label, value] of [['State', 'Odisha'], ['District', 'Koraput'], ['Village or town', 'V'], ['PIN code', '12'], ['Full address', 'Ward 3']]) {
      await userEvent.type(within(address).getByLabelText(label), value);
    }
    await userEvent.click(within(address).getByRole('button', { name: 'Save address' }));
    expect(await within(address).findAllByText('A PIN code has 6 digits')).not.toHaveLength(0);
    expect(within(address).getByLabelText('PIN code')).toBeInvalid();
  });

  it('takes the date of birth in one box, explains a date it cannot read, and sends it as YYYY-MM-DD', async () => {
    apiRequest.mockResolvedValueOnce({ data: incomplete() });
    apiRequest.mockResolvedValueOnce({ data: incomplete(['contact', 'personal']) });
    show();
    const personal = await screen.findByRole('region', { name: 'Personal details' });
    const date = within(personal).getByLabelText('Date of birth');
    expect(date).toHaveAttribute('type', 'text');
    await userEvent.type(date, '31/02/1998');
    await userEvent.selectOptions(within(personal).getByLabelText('Gender'), 'FEMALE');
    await userEvent.type(within(personal).getByLabelText("Father's or guardian's name"), 'Synthetic Guardian');
    await userEvent.click(within(personal).getByRole('button', { name: 'Save personal details' }));
    expect((await within(personal).findAllByText(/DD\/MM\/YYYY, for example 20\/01\/1998/)).length).toBeGreaterThan(0);
    expect(apiRequest).toHaveBeenCalledTimes(1);
    await userEvent.clear(date);
    await userEvent.type(date, '20-01-1998');
    await userEvent.click(within(personal).getByRole('button', { name: 'Save personal details' }));
    await waitFor(() => expect(apiRequest).toHaveBeenLastCalledWith('/profile', {
      method: 'PATCH', body: { personal: { dateOfBirth: '1998-01-20', gender: 'FEMALE', guardianName: 'Synthetic Guardian' } }
    }));
  });

  it('says the profile is ready, and offers the next step, once every required section is done', async () => {
    apiRequest.mockResolvedValue({ data: { ...incomplete(['contact', 'personal', 'community', 'address', 'education']), complete: true,
      completeness: { complete: true, requiredDone: 5, requiredTotal: 5, sections: ['contact', 'personal', 'community', 'address', 'education', 'bank'].map((key) => ({ key, required: key !== 'bank', complete: key !== 'bank' })) } } });
    show();
    expect(await screen.findByRole('heading', { name: 'Your profile is ready' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Find a scheme/ })).toHaveAttribute('href', '/schemes');
  });

  it('has a loading state and an error state with retry', async () => {
    apiRequest.mockImplementation(async () => { throw new ApiError({ status: 500, code: 'INTERNAL_ERROR', message: 'Server down' }); });
    show();
    expect(await screen.findByText('Your profile could not be loaded')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /try again|retry/i })).toBeInTheDocument();
  });
});

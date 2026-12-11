import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import { ApiError } from '../../../api/client.js';
import schemeFixtures from '../../schemes/mocks/schemeFixtures.json';
import { fakeRequest, fixtures, renderApp } from './renderWithProviders.jsx';
import { useProfile } from '../../profile/hooks.js';

vi.mock('../../profile/hooks.js', () => ({ useProfile: vi.fn() }));
beforeEach(() => { useProfile.mockReturnValue({ data: { completeness: { complete: true, requiredDone: 5, requiredTotal: 5 } } }); });
afterEach(cleanup);

const details = fixtures['GET /applications/:id'];
const draft = details.draftComplete.data;
const submitted = details.submitted.data;
const correction = details.needsCorrection.data;
const myList = fixtures['GET /applications/my'].response200.data;
const underReview = { ...submitted, status: 'UNDER_REVIEW' };
const asked = { ...underReview, revision: underReview.revision + 1, deletionRequested: true, deletionRequestedAt: '2026-12-08T10:00:00.000Z' };

const open = (application, extra = {}) => {
  const request = fakeRequest({
    [`GET /applications/${application.id}`]: application,
    'GET /applications/my': myList,
    'GET /schemes': schemeFixtures.list,
    ...extra
  });
  renderApp(`/applications/${application.id}`, { request });
  return request;
};

describe('applicant: delete application', () => {
  it('deletes a draft at once after one confirmation, then returns to the list', async () => {
    const request = open(draft, { [`DELETE /applications/${draft.id}?expectedRevision=${draft.revision}`]: { outcome: 'DELETED', application: null } });
    await userEvent.click(await screen.findByRole('button', { name: 'Delete draft' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete this draft?' });
    expect(dialog).toHaveTextContent('deleted now');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete draft' }));
    expect(await screen.findByRole('heading', { name: 'My applications' })).toBeInTheDocument();
    expect(await screen.findByText('Your application was deleted.')).toBeInTheDocument();
    expect(request.calls.some((call) => call.method === 'DELETE')).toBe(true);
  });

  it('says a submitted application nobody has opened is deleted right away', async () => {
    open(submitted);
    await userEvent.click(await screen.findByRole('button', { name: 'Delete application' }));
    expect(await screen.findByRole('dialog', { name: 'Delete this application?' })).toHaveTextContent('No officer has started on it yet');
  });

  it('only asks the officer once the review has started, and shows the pending request', async () => {
    open(underReview, { [`DELETE /applications/${underReview.id}?expectedRevision=${underReview.revision}`]: { outcome: 'REQUESTED', application: asked } });
    await userEvent.click(await screen.findByRole('button', { name: 'Ask to delete' }));
    const dialog = await screen.findByRole('dialog', { name: 'Ask to delete this application?' });
    expect(dialog).toHaveTextContent('only when the officer agrees');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Send request' }));
    expect(await screen.findByTestId('deletion-requested')).toHaveTextContent('Until then it stays as it is');
    expect(screen.queryByRole('button', { name: 'Ask to delete' })).not.toBeInTheDocument();
  });

  it('asks the officer during a correction round as well', async () => {
    open(correction);
    expect(await screen.findByRole('button', { name: 'Ask to delete' })).toBeInTheDocument();
  });

  it('shows an existing request instead of the button', async () => {
    open(asked);
    expect(await screen.findByTestId('deletion-requested')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /delete/i })).not.toBeInTheDocument();
  });

  it('does not offer deleting once approved, and says why', async () => {
    open({ ...submitted, status: 'APPROVED' });
    expect(await screen.findByText('An approved application cannot be deleted.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /delete/i })).not.toBeInTheDocument();
  });

  it('does not offer deleting a rejected application', async () => {
    open({ ...submitted, status: 'REJECTED' });
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByRole('button', { name: /delete/i })).not.toBeInTheDocument();
  });

  it('explains a stale revision and keeps the application', async () => {
    open(submitted, { [`DELETE /applications/${submitted.id}?expectedRevision=${submitted.revision}`]: new ApiError({ status: 409, code: 'CONFLICT', message: 'This application changed since you loaded it. Reload and try again.' }) });
    await userEvent.click(await screen.findByRole('button', { name: 'Delete application' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete this application?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete application' }));
    await waitFor(() => expect(within(dialog).getByRole('alert')).toHaveTextContent('changed since you opened it'));
  });

  it('keeps the application when the person chooses Keep it', async () => {
    const request = open(draft);
    await userEvent.click(await screen.findByRole('button', { name: 'Delete draft' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Keep it' }));
    expect(request.calls.some((call) => call.method === 'DELETE')).toBe(false);
  });
});

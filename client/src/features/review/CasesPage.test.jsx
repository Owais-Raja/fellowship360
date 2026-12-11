import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { describe, expect, it, vi } from 'vitest';
import { Link, Route } from 'react-router-dom';
import { CasesPage } from './CasesPage.jsx';
import { deferred, renderAt } from './testUtils.jsx';

const item = (n, extra = {}) => ({
  id: `0000000000000000000${String(n).padStart(5, '0')}`, schemeCode: 'NFST', cycleId: 'NFST-2026-27', status: 'UNDER_REVIEW', revision: 3,
  applicantName: `Applicant ${n}`, submittedAt: `2026-12-${String(n).padStart(2, '0')}T05:00:00.000Z`,
  documentsTotal: 5, documentsVerified: 2, respondedDeficiencies: 0, openDeficiencies: 0, ...extra
});
const base = [
  item(5, { status: 'SUBMITTED', documentsVerified: 0 }),
  item(3),
  item(4, { schemeCode: 'NOS', cycleId: 'NOS-2026-27' }),
  item(6, { status: 'NEEDS_CORRECTION' }),
  item(2, { status: 'APPROVED' }),
  item(1, { status: 'REJECTED' })
];

function show(cases, path = '/officer/cases') {
  const api = { queue: vi.fn().mockResolvedValue(cases) };
  const view = renderAt(path, (
    <>
      <Route path="/officer/cases" element={<CasesPage api={api} />} />
      <Route path="/other" element={<Link to="/officer/cases?status=APPROVED">to approved</Link>} />
    </>
  ));
  return { api, ...view };
}
const refs = () => within(screen.getByRole('table')).getAllByRole('link', { name: /^[A-Z]+-\d+$/ }).map((link) => link.textContent);
const tab = (name) => screen.getByRole('link', { name: new RegExp(`^${name}`) });

describe('Cases page', () => {
  it('lists the cases that need the officer first, oldest first, with counts on every tab', async () => {
    show(base);
    await screen.findByRole('table');
    expect(refs()).toEqual(['NFST-00003', 'NOS-00004', 'NFST-00005']);
    expect(tab('Needs my action')).toHaveTextContent('3');
    expect(tab('Waiting on applicant')).toHaveTextContent('1');
    expect(tab('Decided')).toHaveTextContent('2');
    expect(tab('All')).toHaveTextContent('6');
    expect(tab('Needs my action')).toHaveAttribute('aria-current', 'page');
  });

  it('shows applicant, status, submitted date, document progress and the next step', async () => {
    show(base);
    const rows = within(await screen.findByRole('table')).getAllByRole('row');
    const first = within(rows[1]);
    expect(first.getByText('Applicant 3')).toBeInTheDocument();
    expect(first.getByText('Under review')).toBeInTheDocument();
    expect(first.getByText('3 Dec 2026')).toBeInTheDocument();
    expect(first.getByText('2 of 5')).toBeInTheDocument();
    expect(first.getByText('Verify 3 documents')).toBeInTheDocument();
    const notStarted = within(rows[3]);
    expect(notStarted.getByText('Not started')).toBeInTheDocument();
    expect(notStarted.getByText('Start the review')).toBeInTheDocument();
  });

  it('opens a case on its own page', async () => {
    show(base);
    const link = await screen.findByRole('link', { name: 'Open case NFST-00003' });
    expect(link).toHaveAttribute('href', '/officer/cases/000000000000000000000003');
  });

  it('puts the tab, search, scheme and sort in the address', async () => {
    show(base);
    await screen.findByRole('table');
    fireEvent.click(tab('All'));
    expect(screen.getByTestId('where')).toHaveTextContent('/officer/cases?tab=all');
    fireEvent.click(screen.getByRole('button', { name: 'NOS' }));
    expect(screen.getByTestId('where')).toHaveTextContent('schemeCode=NOS');
    expect(refs()).toEqual(['NOS-00004']);
    fireEvent.click(screen.getByRole('button', { name: 'All' }));
    fireEvent.change(screen.getByLabelText('Sort by'), { target: { value: 'newest' } });
    expect(screen.getByTestId('where')).toHaveTextContent('sort=newest');
    expect(refs()[0]).toBe('NFST-00006');
  });

  it('opens on the tab, filters and search named in the address', async () => {
    show(base, '/officer/cases?tab=decided&q=applicant%202');
    await screen.findByRole('table');
    expect(refs()).toEqual(['NFST-00002']);
    expect(screen.getByLabelText('Search')).toHaveValue('applicant 2');
    expect(tab('Decided')).toHaveAttribute('aria-current', 'page');
  });

  it('searches by reference or applicant name and says when nothing matches', async () => {
    show(base);
    await screen.findByRole('table');
    fireEvent.change(screen.getByLabelText('Search'), { target: { value: '00005' } });
    expect(refs()).toEqual(['NFST-00005']);
    fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'zzz' } });
    expect(await screen.findByText('No case matches.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear search and filters' }));
    await waitFor(() => expect(refs()).toHaveLength(3));
  });

  it('keeps the links from Today working: a status filter shows every list, with a way to remove it', async () => {
    show(base, '/officer/cases?schemeCode=NFST&status=APPROVED');
    await screen.findByRole('table');
    expect(refs()).toEqual(['NFST-00002']);
    expect(tab('All')).toHaveAttribute('aria-current', 'page');
    fireEvent.click(screen.getByRole('button', { name: 'Remove the Scrutiny approved filter' }));
    expect(screen.getByTestId('where')).not.toHaveTextContent('status=');
  });

  it('ignores unknown filter values in the address instead of failing', async () => {
    show(base, '/officer/cases?schemeCode=XYZ&status=NOPE&tab=zzz&sort=bad&page=-4');
    await screen.findByRole('table');
    expect(refs()).toHaveLength(3);
  });

  it('pages long lists ten at a time', async () => {
    const many = Array.from({ length: 23 }, (_, index) => item(index + 1, { id: `1111111111111111111${String(index + 1).padStart(5, '0')}`, submittedAt: `2026-11-${String((index % 28) + 1).padStart(2, '0')}T05:00:00.000Z` }));
    show(many);
    await screen.findByRole('table');
    expect(refs()).toHaveLength(10);
    expect(screen.getByText(/Showing 1 to 10 of 23 cases that need your action/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Next/ }));
    expect(screen.getByText(/Showing 11 to 20 of 23/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Next/ }));
    expect(screen.getByText(/Showing 21 to 23 of 23/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Next/ })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: /Previous/ }));
    expect(screen.getByText(/Showing 11 to 20 of 23/)).toBeInTheDocument();
  });

  it('leaves the applicant column out when the server sends no names', async () => {
    show(base.map((entry) => ({ ...entry, applicantName: undefined })));
    await screen.findByRole('table');
    expect(screen.queryByRole('columnheader', { name: 'Applicant' })).toBeNull();
  });

  it('says what an empty list means, per tab', async () => {
    show([item(1, { status: 'APPROVED' })]);
    expect(await screen.findByText('Nothing needs your action.')).toBeInTheDocument();
    fireEvent.click(tab('Waiting on applicant'));
    expect(screen.getByText('No case is waiting on an applicant.')).toBeInTheDocument();
  });

  it('shows a loading state, then the server message with a retry that works', async () => {
    const pending = deferred();
    const api = { queue: vi.fn().mockReturnValueOnce(pending.promise) };
    renderAt('/officer/cases', <Route path="/officer/cases" element={<CasesPage api={api} />} />);
    expect(screen.getByText('Loading cases…')).toBeInTheDocument();
    pending.reject(Object.assign(new Error('You do not have permission to do this.'), { status: 403 }));
    expect(await screen.findByRole('alert')).toHaveTextContent('You do not have permission to do this.');
    api.queue.mockResolvedValue(base);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('table')).toBeInTheDocument();
    expect(api.queue).toHaveBeenCalledTimes(2);
  });

  it('renders names and references as text, never as markup', async () => {
    show([item(3, { applicantName: '<img src=x onerror="alert(1)">' })]);
    const table = await screen.findByRole('table');
    expect(table.querySelector('img')).toBeNull();
    expect(within(table).getByText(/<img src=x/)).toBeInTheDocument();
  });
});

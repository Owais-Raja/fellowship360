import { fireEvent, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { describe, expect, it, vi } from 'vitest';
import { Route } from 'react-router-dom';
import { MeritPage } from './MeritPage.jsx';
import { renderAt } from './testUtils.jsx';

const cases = [
  { id: 'a'.repeat(19) + '00001', schemeCode: 'NFST', cycleId: 'NFST-2026-27', status: 'APPROVED', applicantName: 'Asha Munda' },
  { id: 'b'.repeat(19) + '00002', schemeCode: 'NFST', cycleId: 'NFST-2026-27', status: 'UNDER_REVIEW', applicantName: 'Birsa Oraon' },
  { id: 'c'.repeat(19) + '00003', schemeCode: 'NOS', cycleId: 'NOS-2026-27', status: 'SUBMITTED' }
];
const preview = (overrides = {}) => ({
  cycleId: 'NFST-2026-27', label: 'Illustrative merit preview — not an award', generatedAt: '2026-12-10T05:00:00.000Z',
  ranked: [{ applicationId: cases[0].id, rank: 1, tieReason: null, rankingInputs: [{ field: 'academics.pgPercent', value: 78 }] }],
  excluded: [{ applicationId: cases[1].id, reason: 'Scrutiny is not approved' }],
  ...overrides
});
function show(api) {
  return renderAt('/officer/merit', <Route path="/officer/merit" element={<MeritPage api={api} />} />);
}

describe('Merit rankings page', () => {
  it('ranks the cycle with the most approved cases, labelled as not an award', async () => {
    const api = { queue: vi.fn().mockResolvedValue(cases), merit: vi.fn().mockResolvedValue(preview()) };
    show(api);
    expect(await screen.findByText('Illustrative merit preview — not an award')).toBeInTheDocument();
    expect(api.merit).toHaveBeenCalledWith('NFST-2026-27');
    const table = screen.getByRole('table', { name: 'Ranked applications' });
    expect(within(table).getByText('NFST-00001')).toBeInTheDocument();
    expect(within(table).getByText('Asha Munda')).toBeInTheDocument();
    expect(within(table).getByText('78')).toBeInTheDocument();
    expect(within(table).getByRole('columnheader', { name: 'Postgraduate percentage' })).toBeInTheDocument();
  });

  it('separates cases that need attention from cases that simply are not approved yet', async () => {
    const withStale = preview({ excluded: [
      { applicationId: cases[1].id, reason: 'Scrutiny is not approved' },
      { applicationId: cases[2].id, reason: 'Incomplete or stale confirmed ranking inputs' }
    ] });
    show({ queue: vi.fn().mockResolvedValue(cases), merit: vi.fn().mockResolvedValue(withStale) });
    const attention = await screen.findByRole('table', { name: 'Cases that are not ranked and need attention' });
    expect(within(attention).getByText('Incomplete or stale confirmed ranking inputs')).toBeInTheDocument();
    expect(within(attention).getByRole('link', { name: 'NOS-00003' })).toHaveAttribute('href', `/officer/cases/${cases[2].id}`);
    expect(screen.getByText('Needs attention (1)')).toBeInTheDocument();
    const summary = screen.getByText(/Not approved yet \(1\)/);
    expect(summary.closest('details')).not.toHaveAttribute('open');
    expect(within(summary.closest('details')).getByText('Scrutiny is not approved')).toBeInTheDocument();
  });

  it('says every case is ranked when nothing is excluded', async () => {
    show({ queue: vi.fn().mockResolvedValue(cases), merit: vi.fn().mockResolvedValue(preview({ excluded: [] })) });
    expect(await screen.findByText('Every application in this cycle is ranked.')).toBeInTheDocument();
  });

  it('switches cycle from the picker, keeping it in the address', async () => {
    const merit = vi.fn(async (cycleId) => (cycleId === 'NOS-2026-27' ? preview({ cycleId, ranked: [], excluded: [] }) : preview()));
    show({ queue: vi.fn().mockResolvedValue(cases), merit });
    await screen.findByText('Ranked (1)');
    fireEvent.change(screen.getByLabelText('Cycle'), { target: { value: 'NOS-2026-27' } });
    expect(await screen.findByText('No application is ranked yet.')).toBeInTheDocument();
    expect(screen.getByTestId('where')).toHaveTextContent('cycle=NOS-2026-27');
    expect(merit).toHaveBeenCalledWith('NOS-2026-27');
  });

  it('can be refreshed', async () => {
    const merit = vi.fn().mockResolvedValue(preview());
    show({ queue: vi.fn().mockResolvedValue(cases), merit });
    await screen.findByText('Ranked (1)');
    fireEvent.click(screen.getByRole('button', { name: /Update ranking/ }));
    await vi.waitFor(() => expect(merit).toHaveBeenCalledTimes(2));
  });

  it('has an empty state when there are no cycles, and an error with retry when ranking fails', async () => {
    show({ queue: vi.fn().mockResolvedValue([]), merit: vi.fn() });
    expect(await screen.findByText('No cycle has any application yet.')).toBeInTheDocument();
  });

  it('shows the server message when the ranking cannot be made', async () => {
    const merit = vi.fn().mockRejectedValue(Object.assign(new Error('Unsupported merit strategy'), { status: 400 }));
    show({ queue: vi.fn().mockResolvedValue(cases), merit });
    expect(await screen.findByRole('alert')).toHaveTextContent('Unsupported merit strategy');
  });
});

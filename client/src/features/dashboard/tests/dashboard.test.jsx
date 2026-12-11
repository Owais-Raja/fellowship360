// M6 D4 — dashboard screens, tested against the PUBLISHED server examples
// (server/src/modules/reports/fixtures/dashboard-examples.json), not hand-made data.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import examples from '../../../../../server/src/modules/reports/fixtures/dashboard-examples.json';
import { ApplicantDashboard, OfficerDashboard, createDashboardApi, queueHref } from '../index.js';
import { useProfile } from '../../profile/hooks.js';

vi.mock('../../profile/hooks.js', () => ({ useProfile: vi.fn() }));
const readyProfile = { data: { completeness: { complete: true, requiredDone: 5, requiredTotal: 5 } } };
beforeEach(() => { useProfile.mockReturnValue(readyProfile); });

afterEach(cleanup);

const applicantExample = examples['GET /dashboard/applicant'];
const officerExample = examples['GET /dashboard/officer'];

function show(ui) {
  const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
  return render(<QueryClientProvider client={client}><MemoryRouter>{ui}</MemoryRouter></QueryClientProvider>);
}

describe('ApplicantDashboard (Home)', () => {
  it('asks for the profile first when it is unfinished and nothing is waiting on a correction', async () => {
    useProfile.mockReturnValue({ data: { completeness: { complete: false, requiredDone: 1, requiredTotal: 5 } } });
    const base = applicantExample.response200.data.applications[0];
    const data = { ...applicantExample.response200.data, applications: [{ ...base, status: 'DRAFT', openCorrections: 0 }] };
    show(<ApplicantDashboard api={{ applicant: async () => data }} />);
    const next = await screen.findByRole('region', { name: 'Do this next' });
    expect(within(next).getByText('Complete your profile to apply')).toBeInTheDocument();
    expect(within(next).getByText('1 of 5 required sections done')).toBeInTheDocument();
    expect(within(next).getByRole('link', { name: /Fill in my profile/ })).toHaveAttribute('href', '/account');
    expect(screen.queryByText(/Finish your NFST application/)).not.toBeInTheDocument();
  });

  it('keeps a waiting correction ahead of the profile', async () => {
    useProfile.mockReturnValue({ data: { completeness: { complete: false, requiredDone: 1, requiredTotal: 5 } } });
    show(<ApplicantDashboard api={{ applicant: async () => applicantExample.response200.data }} />);
    const next = await screen.findByRole('region', { name: 'Do this next' });
    expect(within(next).getByText('Fix 1 thing the officer asked about')).toBeInTheDocument();
    expect(screen.queryByText('Complete your profile to apply')).not.toBeInTheDocument();
  });

  it('puts the waiting correction first, as one "Do this next" card with its button, then lists the application', async () => {
    const api = { applicant: vi.fn().mockResolvedValue(applicantExample.response200.data) };
    show(<ApplicantDashboard api={api} />);
    const next = await screen.findByRole('region', { name: 'Do this next' });
    expect(within(next).getByText('Fix 1 thing the officer asked about')).toBeInTheDocument();
    const [application] = applicantExample.response200.data.applications;
    expect(within(next).getByRole('link', { name: /Fix these now/ })).toHaveAttribute('href', `/applications/${application.applicationId}`);
    // The list below says what is going on, with a quieter button, so there is one primary action on the page.
    expect(screen.getByText('1 correction waiting for you.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Open application\s*:\s*NFST application/ })).toHaveAttribute('href', `/applications/${application.applicationId}`);
    expect(screen.queryByTestId('total-applications')).not.toBeInTheDocument(); // counts alone told nothing to do
  });

  it('says what each status means in plain words, and uses the applicant\'s wording for an approval', async () => {
    const base = applicantExample.response200.data.applications[0];
    const apps = [
      { ...base, applicationId: 'a1', status: 'DRAFT', openCorrections: 0 },
      { ...base, applicationId: 'a2', status: 'APPROVED', openCorrections: 0 },
      { ...base, applicationId: 'a3', status: 'NEEDS_CORRECTION', openCorrections: 2 }
    ];
    const data = { ...applicantExample.response200.data, applications: apps };
    show(<ApplicantDashboard api={{ applicant: async () => data }} />);
    expect(await screen.findByText('Not sent yet. Only you can see it.')).toBeInTheDocument();
    expect(screen.getByText('Review complete. This is not a scholarship award.')).toBeInTheDocument();
    expect(screen.getByText('Approved after review')).toBeInTheDocument();
    expect(screen.queryByText(/Scrutiny/)).not.toBeInTheDocument();
    expect(screen.getByText('2 corrections waiting for you.')).toBeInTheDocument();
    // A correction comes before a draft.
    expect(within(screen.getByRole('region', { name: 'Do this next' })).getByText('Fix 2 things the officer asked about')).toBeInTheDocument();
  });

  it('offers to finish a draft when nothing is waiting on a correction', async () => {
    const base = applicantExample.response200.data.applications[0];
    const data = { ...applicantExample.response200.data, applications: [{ ...base, status: 'DRAFT', openCorrections: 0 }] };
    show(<ApplicantDashboard api={{ applicant: async () => data }} />);
    const next = await screen.findByRole('region', { name: 'Do this next' });
    expect(within(next).getByText('Finish your NFST application')).toBeInTheDocument();
    expect(within(next).getByRole('link', { name: /Continue your draft/ })).toBeInTheDocument();
  });

  it('has no "Do this next" card when everything is with an officer', async () => {
    const base = applicantExample.response200.data.applications[0];
    const data = { ...applicantExample.response200.data, applications: [{ ...base, status: 'UNDER_REVIEW', openCorrections: 0 }] };
    show(<ApplicantDashboard api={{ applicant: async () => data }} />);
    expect(await screen.findByText('An officer is reviewing it.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Do this next' })).not.toBeInTheDocument();
  });

  it('shows a way forward when there are no applications', async () => {
    const api = { applicant: vi.fn().mockResolvedValue(applicantExample.response200Empty.data) };
    show(<ApplicantDashboard api={api} />);
    expect(await screen.findByText('You have not started an application yet.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Choose a scheme to apply for' })).toHaveAttribute('href', '/schemes');
    expect(screen.queryByRole('region', { name: 'Do this next' })).not.toBeInTheDocument();
  });

  it('shows a loading state, then an error with a retry that works', async () => {
    const api = { applicant: vi.fn().mockRejectedValueOnce(Object.assign(new Error('You do not have permission to do this.'), { status: 403, requestId: 'req-1' }))
      .mockResolvedValue(applicantExample.response200.data) };
    show(<ApplicantDashboard api={api} />);
    expect(screen.getByRole('status')).toBeInTheDocument();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('You do not have permission to do this.');
    expect(alert).toHaveTextContent('Reference: req-1');
    screen.getByRole('button', { name: 'Try again' }).click();
    expect(await screen.findByRole('region', { name: 'Do this next' })).toBeInTheDocument();
  });

  it('retries a server error twice before showing it, and says so plainly', async () => {
    const unavailable = Object.assign(new Error('Dashboard data is not connected yet.'), { status: 503 });
    const api = { applicant: vi.fn().mockRejectedValue(unavailable) };
    show(<ApplicantDashboard api={api} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Dashboard data is not connected yet.');
    expect(api.applicant).toHaveBeenCalledTimes(3);
  });

  it('renders server text as plain text, never as markup', async () => {
    const data = structuredClone(applicantExample.response200.data);
    data.applications[0].cycleId = '<img src=x onerror="alert(1)">';
    const { container } = show(<ApplicantDashboard api={{ applicant: async () => data }} />);
    await screen.findByRole('region', { name: 'Do this next' });
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getAllByText(/<img src=x/).length).toBeGreaterThan(0);
  });
});

describe('OfficerDashboard', () => {
  const data = officerExample.response200.data;

  it('shows the workload numbers from the example', async () => {
    show(<OfficerDashboard api={{ officer: async () => data }} />);
    for (const key of Object.keys(data.workload)) {
      expect(await screen.findByTestId(`workload-${key}`)).toHaveTextContent(String(data.workload[key]));
    }
  });

  it('highlights the workload that needs the officer, and only when it is not zero', async () => {
    const workload = { awaitingReview: 2, documentsPendingReview: 0, openDeficiencies: 5, respondedDeficiencies: 1 };
    show(<OfficerDashboard api={{ officer: async () => ({ ...data, workload }) }} />);
    const card = async (key) => (await screen.findByTestId(`workload-${key}`)).parentElement;
    expect(await card('awaitingReview')).toHaveAttribute('data-needs-action', 'true');
    expect(await card('respondedDeficiencies')).toHaveAttribute('data-needs-action', 'true');
    expect(await card('documentsPendingReview')).not.toHaveAttribute('data-needs-action'); // zero: nothing to do
    expect(await card('openDeficiencies')).not.toHaveAttribute('data-needs-action'); // waiting on applicants, not the officer
  });

  it('shows every card under its scheme, and each links to the queue filtered the same way', async () => {
    show(<OfficerDashboard api={{ officer: async () => data }} />);
    await screen.findByRole('heading', { name: 'NFST' });
    const links = screen.getAllByRole('table').flatMap((table) => within(table).getAllByRole('link'));
    expect(links).toHaveLength(data.cards.length);
    for (const card of data.cards) {
      const href = `/officer/cases?schemeCode=${card.schemeCode}&status=${card.status}`;
      const link = links.find((item) => item.getAttribute('href') === href);
      expect(link, href).toBeDefined();
      expect(within(link).getByText(String(card.count), { selector: 'span' })).toBeInTheDocument();
      // The visible text is a short number: keep a 44px tap target around it.
      expect(link.className).toMatch(/\bmin-h-11\b/);
      expect(link.className).toMatch(/\bmin-w-11\b/);
    }
  });

  it('says that approval is not an award and that drafts are not counted', async () => {
    show(<OfficerDashboard api={{ officer: async () => data }} />);
    expect(await screen.findByText(/not a scholarship award/)).toBeInTheDocument();
    expect(screen.getByText(/Drafts are not review cases/)).toBeInTheDocument();
  });

  it('shows an empty state when nothing has been submitted', async () => {
    const empty = { ...data, cards: [], byStatus: Object.fromEntries(Object.keys(data.byStatus).map((k) => [k, 0])) };
    show(<OfficerDashboard api={{ officer: async () => empty }} />);
    expect(await screen.findByText('No submitted applications yet.')).toBeInTheDocument();
  });

  it('shows the server message when the officer page is refused', async () => {
    const forbidden = Object.assign(new Error('You do not have permission to do this.'), { status: 403 });
    const api = { officer: vi.fn().mockRejectedValue(forbidden) };
    show(<OfficerDashboard api={api} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('You do not have permission to do this.');
    expect(api.officer).toHaveBeenCalledTimes(1); // a 4xx is not retried
  });
});

describe('OfficerDashboard "Today"', () => {
  const data = officerExample.response200.data;
  const queued = (n, extra = {}) => ({
    id: `0000000000000000000${String(n).padStart(5, '0')}`, schemeCode: 'NFST', status: 'UNDER_REVIEW', revision: 2,
    submittedAt: `2026-12-0${n}T05:00:00.000Z`, documentsTotal: 5, documentsVerified: 5, respondedDeficiencies: 0, ...extra
  });

  it('lists the oldest cases that need the officer, each one click from open, and skips the rest', async () => {
    const cases = [
      queued(4, { status: 'SUBMITTED', documentsVerified: 0 }),
      queued(2, { documentsVerified: 3 }),
      queued(3, { status: 'APPROVED' }),
      queued(1, { status: 'NEEDS_CORRECTION' }),
      queued(5, { respondedDeficiencies: 2 })
    ];
    show(<OfficerDashboard api={{ officer: async () => data }} reviewApi={{ queue: async () => cases }} />);
    const table = await screen.findByRole('table', { name: 'Next cases to work on, oldest first' });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows.map((row) => within(row).getAllByRole('cell')[0].textContent)).toEqual(['NFST-00002', 'NFST-00004', 'NFST-00005']);
    expect(within(rows[0]).getByText('Verify 2 documents')).toBeInTheDocument();
    expect(within(rows[2]).getByText('Check 2 applicant replies')).toBeInTheDocument();
    expect(within(rows[0]).getByRole('link', { name: /Open\s*case NFST-00002/ })).toHaveAttribute('href', '/officer/cases/000000000000000000000002');
    expect(screen.getByText(/3 cases need your action/)).toBeInTheDocument();
  });

  it('sends "Start with the oldest" straight to the oldest case waiting to start', async () => {
    const cases = [queued(6, { status: 'SUBMITTED' }), queued(2, { status: 'RESUBMITTED' }), queued(1)];
    show(<OfficerDashboard api={{ officer: async () => data }} reviewApi={{ queue: async () => cases }} />);
    expect(await screen.findByRole('link', { name: /Start with the oldest/ })).toHaveAttribute('href', '/officer/cases/000000000000000000000002');
  });

  it('says so when nothing needs the officer', async () => {
    show(<OfficerDashboard api={{ officer: async () => data }} reviewApi={{ queue: async () => [queued(1, { status: 'APPROVED' })] }} />);
    expect(await screen.findByText('You are all caught up.')).toBeInTheDocument();
    expect(screen.getByText(/Nothing needs your action/)).toBeInTheDocument();
  });

  it('keeps the counts when the case list fails, and offers a retry for the list only', async () => {
    const queue = vi.fn().mockRejectedValue(Object.assign(new Error('Case list unavailable'), { status: 403 }));
    show(<OfficerDashboard api={{ officer: async () => data }} reviewApi={{ queue }} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Case list unavailable');
    expect(screen.getByTestId('workload-awaitingReview')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('gives each needs-action card one action, and the waiting card none', async () => {
    show(<OfficerDashboard api={{ officer: async () => data }} reviewApi={{ queue: async () => [] }} />);
    await screen.findByTestId('workload-awaitingReview');
    expect(screen.getAllByRole('link', { name: /See these cases|Start with the oldest|Check replies/ })).toHaveLength(3);
  });
});

describe('queueHref', () => {
  it('builds the queue link from the card filter', () => {
    expect(queueHref({ schemeCode: 'NOS', status: 'UNDER_REVIEW' })).toBe('/officer/cases?schemeCode=NOS&status=UNDER_REVIEW');
  });
  it('ignores other keys and encodes values', () => {
    expect(queueHref({ schemeCode: 'N&OS', status: '', evil: 'x' })).toBe('/officer/cases?schemeCode=N%26OS');
    expect(queueHref(null)).toBe('/officer/cases');
  });
});

describe('createDashboardApi', () => {
  it('calls the two dashboard paths and unwraps the data envelope', async () => {
    const request = vi.fn().mockResolvedValue({ data: { ok: 1 }, meta: {} });
    const api = createDashboardApi(request);
    expect(await api.applicant()).toEqual({ ok: 1 });
    expect(await api.officer()).toEqual({ ok: 1 });
    expect(request.mock.calls.map(([path]) => path)).toEqual(['/dashboard/applicant', '/dashboard/officer']);
  });
});

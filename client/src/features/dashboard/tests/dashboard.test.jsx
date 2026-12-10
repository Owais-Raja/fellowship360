// M6 D4 — dashboard screens, tested against the PUBLISHED server examples
// (server/src/modules/reports/fixtures/dashboard-examples.json), not hand-made data.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import examples from '../../../../../server/src/modules/reports/fixtures/dashboard-examples.json';
import { ApplicantDashboard, OfficerDashboard, createDashboardApi, queueHref } from '../index.js';

afterEach(cleanup);

const applicantExample = examples['GET /dashboard/applicant'];
const officerExample = examples['GET /dashboard/officer'];

function show(ui) {
  const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
  return render(<QueryClientProvider client={client}><MemoryRouter>{ui}</MemoryRouter></QueryClientProvider>);
}

describe('ApplicantDashboard', () => {
  it('shows the example: totals, status, the waiting correction and a link to the application', async () => {
    const api = { applicant: vi.fn().mockResolvedValue(applicantExample.response200.data) };
    show(<ApplicantDashboard api={api} />);
    expect(await screen.findByTestId('total-applications')).toHaveTextContent('1');
    expect(screen.getByTestId('total-corrections')).toHaveTextContent('1');
    expect(screen.getByText('Correction needed')).toBeInTheDocument();
    expect(screen.getByText('1 correction waiting for you')).toBeInTheDocument();
    const [application] = applicantExample.response200.data.applications;
    expect(screen.getByRole('link', { name: /Make corrections\s*:\s*NFST application/ })).toHaveAttribute('href', `/applications/${application.applicationId}`);
  });

  it('explains each status in the application page wording, except while a correction is waiting', async () => {
    const base = applicantExample.response200.data.applications[0];
    const apps = [
      { ...base, applicationId: 'a1', status: 'DRAFT', openCorrections: 0 },
      { ...base, applicationId: 'a2', status: 'APPROVED', openCorrections: 0 },
      { ...base, applicationId: 'a3', status: 'NEEDS_CORRECTION', openCorrections: 2 }
    ];
    const data = { ...applicantExample.response200.data, applications: apps };
    show(<ApplicantDashboard api={{ applicant: async () => data }} />);
    expect(await screen.findByText(/Save your details, upload documents, then submit/)).toBeInTheDocument();
    expect(screen.getByText(/This is not a scholarship award/)).toBeInTheDocument();
    expect(screen.getByText('2 corrections waiting for you')).toBeInTheDocument();
    expect(screen.queryByText(/Only those items can be changed/)).not.toBeInTheDocument();
  });

  it('shows a way forward when there are no applications', async () => {
    const api = { applicant: vi.fn().mockResolvedValue(applicantExample.response200Empty.data) };
    show(<ApplicantDashboard api={api} />);
    expect(await screen.findByText('You have not started an application yet.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Choose a scheme to apply for' })).toHaveAttribute('href', '/schemes');
    expect(screen.getByTestId('total-applications')).toHaveTextContent('0');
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
    expect(await screen.findByTestId('total-applications')).toBeInTheDocument();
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
    await screen.findByTestId('total-applications');
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText(/<img src=x/)).toBeInTheDocument();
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
      const href = `/officer/review?schemeCode=${card.schemeCode}&status=${card.status}`;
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

describe('queueHref', () => {
  it('builds the queue link from the card filter', () => {
    expect(queueHref({ schemeCode: 'NOS', status: 'UNDER_REVIEW' })).toBe('/officer/review?schemeCode=NOS&status=UNDER_REVIEW');
  });
  it('ignores other keys and encodes values', () => {
    expect(queueHref({ schemeCode: 'N&OS', status: '', evil: 'x' })).toBe('/officer/review?schemeCode=N%26OS');
    expect(queueHref(null)).toBe('/officer/review');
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

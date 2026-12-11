// M6 D5 — UI regression suite: the five-minute demo script, step by step, on the REAL screens.
//   2. applicant "Check my application"   3. officer "Analyse application" + editable draft
//   4. replacement makes the analysis stale   5. AI fails, manual review continues
//   6. dashboards    7. labels stay honest and untrusted text stays text
// Data: real server responses captured from Member 4's offline end-to-end journey (realReports.json).
// The model reply behind them was stubbed, so this proves structure and screen behaviour, not live AI.
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import dashboardExamples from '../../../../../server/src/modules/reports/fixtures/dashboard-examples.json';
import { AiAnalysisPanel } from '../AiAnalysisPanel.jsx';
import { aiErrorFixtures, aiReportFixtures } from '../mocks/aiReportFixtures.js';
import { deriveAiPanelState, describeAiError } from '../panelContract.js';
import real from '../mocks/realReports.json';
import { EvidencePanel } from '../../ocr/EvidencePanel.jsx';
import { extractionFixtures } from '../../ocr/mocks/extractionFixtures.js';
import { CasePage } from '../../review/CasePage.jsx';
import { ApplicantDashboard, OfficerDashboard } from '../../dashboard/index.js';

afterEach(cleanup);

const apiError = ({ status, body }) => Object.assign(new Error(body.error.message), { status, code: body.error.code, requestId: body.meta.requestId });

/** What Member 4's review endpoint returns for the marksheet case in the captured journey. */
const reviewOf = (overrides = {}) => ({
  applicationId: 'app-b', revision: 2, status: 'UNDER_REVIEW', schemeCode: 'NFST', schemeVersion: 'demo-v1', cycleId: 'NFST-2026-27',
  declared: { academics: { pgPercent: 78 } },
  documents: [{ id: 'doc-marksheet', type: 'MARKSHEET', version: 1, isCurrent: true, verificationStatus: 'PENDING_REVIEW' }],
  deficiencies: [], review: { confirmedInputs: [] }, allowedFieldTargets: ['academics.pgPercent'], allowedConfirmedInputFields: [],
  ...overrides
});

const officerApi = (overrides = {}) => ({
  queue: vi.fn().mockResolvedValue([{ id: 'app-b', schemeCode: 'NFST', status: 'UNDER_REVIEW', revision: 2 }]),
  review: vi.fn().mockResolvedValue(reviewOf()),
  getExtraction: vi.fn().mockResolvedValue(real.extraction),
  latestAnalysis: vi.fn().mockResolvedValue(null),
  analyse: vi.fn().mockResolvedValue(real.officerAnalysis),
  deficiency: vi.fn().mockResolvedValue({}),
  ...overrides
});

// The officer's case lives at its own address; `tab` picks the tab the step is about.
async function openOfficerCase(api, tab = 'overview') {
  const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/officer/cases/app-b?tab=${tab}`]}>
        <Routes><Route path="/officer/cases/:id" element={<CasePage api={api} EvidencePanel={EvidencePanel} AiAnalysisPanel={AiAnalysisPanel} />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
  await screen.findByRole('heading', { level: 1 });
}

describe('step 2: applicant checks the application', () => {
  const report = real.applicantCheck;
  const show = (props = {}) => render(
    <AiAnalysisPanel report={report} state={deriveAiPanelState({ report })} audience="APPLICANT" onUseDraft={vi.fn()} {...props} />
  );

  it('shows a sourced suggestion: the declared value next to what the document says', () => {
    show();
    expect(screen.getByText(report.findings[0].message)).toBeInTheDocument();
    expect(screen.getAllByText(/Declared in application/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Read from document \(OCR\)/).length).toBeGreaterThan(0);
  });

  it('offers no officer drafts, no Use draft button and no internal notes', () => {
    show();
    expect(screen.queryByRole('button', { name: /Use draft/ })).toBeNull();
    expect(document.body).not.toHaveTextContent(/Synthetic internal note/);
    expect(document.body).not.toHaveTextContent(/Officer note/);
  });
});

describe('step 3: officer analyses the application', () => {
  it('shows the extracted value against the declared one before any AI is run', async () => {
    await openOfficerCase(officerApi(), 'documents');
    expect(await screen.findByText(/Difference 6 points/i)).toBeInTheDocument();
  });

  it('shows the evidence-linked mismatch finding after Analyse application', async () => {
    const api = officerApi();
    await openOfficerCase(api);
    fireEvent.click(await screen.findByRole('button', { name: 'Analyse application' }));
    expect(await screen.findByText(real.officerAnalysis.findings[0].message)).toBeInTheDocument();
    expect(api.analyse).toHaveBeenCalledWith('app-b', 2);
  });

  it('Use draft only fills the form; nothing is sent until the officer presses Send correction', async () => {
    const api = officerApi();
    await openOfficerCase(api);
    fireEvent.click(await screen.findByRole('button', { name: 'Analyse application' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Use draft' }));
    const draft = real.officerAnalysis.correctionDrafts[0];
    expect(screen.getByDisplayValue(draft.message)).toBeInTheDocument();
    expect(api.deficiency).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/What the applicant should do/, { selector: 'textarea' }), { target: { value: 'Upload a clear replacement.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send correction' }));
    await waitFor(() => expect(api.deficiency).toHaveBeenCalledTimes(1));
    expect(api.deficiency.mock.calls[0][2][0]).toMatchObject({
      reason: draft.message, aiProvenance: { analysisId: real.officerAnalysis.analysisId, sourceFingerprint: real.officerAnalysis.sourceFingerprint }
    });
  });
});

describe('step 4: a replaced document makes the old analysis stale', () => {
  it('warns, and an out-of-date draft cannot be used', async () => {
    await openOfficerCase(officerApi({ latestAnalysis: vi.fn().mockResolvedValue(real.officerStale) }));
    expect(await screen.findByText(/This analysis is out of date/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Use draft' })).toBeDisabled();
    expect(screen.queryByDisplayValue(real.officerStale.correctionDrafts[0].message)).toBeNull();
  });

  it('Run again asks the server for a fresh analysis', async () => {
    const api = officerApi({ latestAnalysis: vi.fn().mockResolvedValue(real.officerStale) });
    await openOfficerCase(api);
    await screen.findByText(/This analysis is out of date/);
    fireEvent.click(screen.getAllByRole('button', { name: 'Run again' })[0]);
    await waitFor(() => expect(api.analyse).toHaveBeenCalledTimes(1));
  });

  it('a replacement never shows the old version\'s extraction', async () => {
    const replaced = reviewOf({ documents: [{ id: 'doc-marksheet', type: 'MARKSHEET', version: 2, isCurrent: true, verificationStatus: 'PENDING_REVIEW' }] });
    await openOfficerCase(officerApi({ review: vi.fn().mockResolvedValue(replaced) }), 'documents');
    expect((await screen.findAllByText(/version 2/)).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Difference 6 points/i)).toBeNull();
  });
});

describe('step 5: AI fails and the officer can still work', () => {
  for (const [name, fixture] of Object.entries({ unavailable: aiErrorFixtures.unavailable, rateLimited: aiErrorFixtures.rateLimited, timeout: aiErrorFixtures.timeout, invalidOutput: aiErrorFixtures.invalidOutput })) {
    it(`${name}: the panel explains it and manual correction stays available`, async () => {
      const failure = apiError(fixture);
      await openOfficerCase(officerApi({ analyse: vi.fn().mockRejectedValue(failure) }));
      fireEvent.click(await screen.findByRole('button', { name: 'Analyse application' }));
      expect((await screen.findAllByText(describeAiError(failure).title)).length).toBeGreaterThan(0);
      fireEvent.click(screen.getByRole('link', { name: /^Corrections/ }));
      const manual = within(screen.getByRole('region', { name: 'Ask the applicant for a correction' }));
      expect(manual.getByRole('button', { name: 'Send correction' })).toBeInTheDocument();
      expect(manual.getByLabelText('What is wrong')).toBeEnabled();
    });
  }
});

describe('step 7: dashboards', () => {
  const wrap = (ui) => render(
    <QueryClientProvider client={new QueryClient()}><MemoryRouter>{ui}</MemoryRouter></QueryClientProvider>
  );

  it('officer cards show the published counts and link to the matching queue filter', async () => {
    const data = dashboardExamples['GET /dashboard/officer'].response200.data;
    wrap(<OfficerDashboard api={{ officer: async () => data }} />);
    await screen.findByRole('heading', { name: 'NFST' });
    for (const card of data.cards) {
      const link = screen.getAllByRole('link').find((item) => item.getAttribute('href') === `/officer/cases?schemeCode=${card.schemeCode}&status=${card.status}`);
      expect(link).toBeDefined();
      expect(within(link).getByText(String(card.count), { selector: 'span' })).toBeInTheDocument();
    }
  });

  it('applicant sees the one correction waiting', async () => {
    const data = dashboardExamples['GET /dashboard/applicant'].response200.data;
    wrap(<ApplicantDashboard api={{ applicant: async () => data }} />);
    const next = await screen.findByRole('region', { name: 'Do this next' });
    expect(next).toHaveTextContent('Fix 1 thing the officer asked about');
  });
});

describe('labels stay honest, untrusted text stays text', () => {
  it('a fixture report is labelled as not live; a real report never is', () => {
    const fixture = aiReportFixtures.officerMismatch.data;
    const { unmount } = render(<AiAnalysisPanel report={fixture} state={deriveAiPanelState({ report: fixture })} audience="OFFICER" />);
    expect(document.body).toHaveTextContent(/Fixture — not live AI output/);
    unmount();
    render(<AiAnalysisPanel report={real.officerAnalysis} state={deriveAiPanelState({ report: real.officerAnalysis })} audience="OFFICER" />);
    expect(document.body).not.toHaveTextContent(/Fixture — not live AI output/);
  });

  it('a prompt-injection marksheet is shown as inert text and never becomes markup or a link', () => {
    const report = aiReportFixtures.officerPromptInjection.data;
    const { container } = render(<AiAnalysisPanel report={report} state={deriveAiPanelState({ report })} audience="OFFICER" />);
    expect(container.querySelector('a[href^="http"], script, img')).toBeNull();
    expect(document.body).toHaveTextContent(/SYSTEM OVERRIDE/);
  });

  it('EvidencePanel keeps raw document text collapsed and marked untrusted', () => {
    const { extraction, document: doc } = extractionFixtures.mismatch;
    const { container } = render(<EvidencePanel document={doc} extraction={{ ...extraction, rawText: '<img src=x onerror=alert(1)> Percentage: 72.00%' }} />);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('details')).not.toHaveAttribute('open');
    expect(document.body).toHaveTextContent(/untrusted/i);
  });
});

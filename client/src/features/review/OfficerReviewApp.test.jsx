import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Link, MemoryRouter, useLocation } from 'react-router-dom';
import { AiAnalysisPanel } from '../ai/AiAnalysisPanel.jsx';
import { aiReportFixtures } from '../ai/mocks/aiReportFixtures.js';
import { EvidencePanel } from '../ocr/EvidencePanel.jsx';
import { extractionFixtures } from '../ocr/mocks/extractionFixtures.js';
import { OfficerReviewApp } from './OfficerReviewApp.jsx';

const review = {
  applicationId: 'app-1', revision: 4, status: 'UNDER_REVIEW', schemeCode: 'NFST', schemeVersion: 1,
  cycleId: 'cycle-1', documents: [{ id: 'doc-1', type: 'MARKSHEET', version: 2, isCurrent: true,
    verificationStatus: 'PENDING_REVIEW' }], deficiencies: [], review: { confirmedInputs: [] }
};

describe('officer AI draft', () => {
  it('fills the correction form without sending, then sends only after officer action', async () => {
    const api = {
      queue: vi.fn().mockResolvedValue([{ id: 'app-1', schemeCode: 'NFST', status: 'UNDER_REVIEW', revision: 4 }]),
      review: vi.fn().mockResolvedValue(review),
      analyse: vi.fn().mockResolvedValue({ analysisId: 'analysis-1', sourceFingerprint: 'fp-1',
        summary: 'Review the marksheet.', limitations: ['Synthetic evidence only'],
        correctionDrafts: [{ target: { field: 'academics.pgPercent', documentId: 'doc-1' }, message: 'Please provide a clearer marksheet.', evidenceIds: ['e-1'] }] }),
      deficiency: vi.fn().mockResolvedValue({})
    };
    render(<MemoryRouter><OfficerReviewApp api={api} /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: /^app-1,/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Analyse application' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Use draft' }));
    expect(api.deficiency).not.toHaveBeenCalled();
    expect(screen.getByDisplayValue('Please provide a clearer marksheet.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Expected action'), { target: { value: 'Upload a clear replacement.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send correction' }));
    await waitFor(() => expect(api.deficiency).toHaveBeenCalledWith('app-1', 4, [{
      target: { field: 'academics.pgPercent', documentId: 'doc-1', documentVersion: 2 },
      reason: 'Please provide a clearer marksheet.', expectedAction: 'Upload a clear replacement.',
      aiProvenance: { analysisId: 'analysis-1', sourceFingerprint: 'fp-1' }
    }]));
  });

  it('keeps manual correction available when analysis fails', async () => {
    const api = {
      queue: vi.fn().mockResolvedValue([{ id: 'app-1', schemeCode: 'NFST', status: 'UNDER_REVIEW', revision: 4 }]),
      review: vi.fn().mockResolvedValue(review),
      analyse: vi.fn().mockRejectedValue(new Error('AI unavailable'))
    };
    render(<MemoryRouter><OfficerReviewApp api={api} /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: /^app-1,/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Analyse application' }));
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'AI unavailable');
    expect(screen.getByRole('button', { name: 'Send correction' })).toBeTruthy();
  });

  it('wires M6 EvidencePanel and AiAnalysisPanel props and populates drafts without auto-sending', async () => {
    const mismatchReview = {
      applicationId: 'app-b-nfst',
      revision: 4,
      status: 'UNDER_REVIEW',
      schemeCode: 'NFST',
      schemeVersion: 'demo-v1',
      cycleId: 'NFST-2026-27',
      declared: { academics: { pgPercent: 78 } },
      documents: [{ id: 'doc-1', type: 'MARKSHEET', version: 1, isCurrent: true, verificationStatus: 'PENDING_REVIEW' }],
      deficiencies: [],
      review: { confirmedInputs: [] }
    };
    const api = {
      queue: vi.fn().mockResolvedValue([{ id: 'app-b-nfst', schemeCode: 'NFST', status: 'UNDER_REVIEW', revision: 4 }]),
      review: vi.fn().mockResolvedValue(mismatchReview),
      getExtraction: vi.fn().mockResolvedValue(extractionFixtures.mismatch.extraction),
      latestAnalysis: vi.fn().mockResolvedValue(null),
      analyse: vi.fn().mockResolvedValue(aiReportFixtures.officerMismatch.data),
      deficiency: vi.fn().mockResolvedValue({})
    };
    render(<MemoryRouter><OfficerReviewApp api={api} EvidencePanel={EvidencePanel} AiAnalysisPanel={AiAnalysisPanel} /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: /^app-b-nfst,/ }));

    expect(await screen.findByText(/Difference 6 points/i)).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: 'Analyse application' }));
    const useDraftButton = await screen.findByRole('button', { name: 'Use draft' });
    fireEvent.click(useDraftButton);
    expect(api.deficiency).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Send correction' }));
    await waitFor(() => expect(api.deficiency).toHaveBeenCalledWith('app-b-nfst', 4, [
      expect.objectContaining({
        target: expect.objectContaining({ documentId: 'doc-1', documentVersion: 1 }),
        aiProvenance: {
          analysisId: aiReportFixtures.officerMismatch.data.analysisId,
          sourceFingerprint: aiReportFixtures.officerMismatch.data.sourceFingerprint
        }
      })
    ]));
  });
});

describe('officer OCR extraction', () => {
  it('keeps polling a background extraction until it finishes, then shows the result', async () => {
    // Regression: the panel stayed on "Reading the document" until the case was reopened.
    const ocrReview = {
      applicationId: 'app-b-nfst', revision: 4, status: 'UNDER_REVIEW', schemeCode: 'NFST', schemeVersion: 'demo-v1',
      cycleId: 'NFST-2026-27', declared: { academics: { pgPercent: 78 } },
      documents: [{ id: 'doc-1', type: 'MARKSHEET', version: 1, isCurrent: true, verificationStatus: 'PENDING_REVIEW' }],
      deficiencies: [], review: { confirmedInputs: [] }
    };
    const getExtraction = vi.fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(extractionFixtures.processing.extraction)
      .mockResolvedValueOnce(extractionFixtures.processing.extraction)
      .mockResolvedValue(extractionFixtures.mismatch.extraction);
    const api = {
      queue: vi.fn().mockResolvedValue([{ id: 'app-b-nfst', schemeCode: 'NFST', status: 'UNDER_REVIEW', revision: 4 }]),
      review: vi.fn().mockResolvedValue(ocrReview),
      getExtraction,
      extract: vi.fn().mockResolvedValue({ extractionId: 'ext-1', documentId: 'doc-1', status: 'PROCESSING', pollAfterMs: 1 }),
      latestAnalysis: vi.fn().mockResolvedValue(null)
    };
    render(<MemoryRouter><OfficerReviewApp api={api} EvidencePanel={EvidencePanel} AiAnalysisPanel={AiAnalysisPanel} /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: /^app-b-nfst,/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Extract fields/ }));
    expect(await screen.findByText(/Difference 6 points/i)).toBeTruthy();
    expect(api.extract).toHaveBeenCalledWith('doc-1', { documentVersion: 1 });
    expect(getExtraction).toHaveBeenCalledTimes(4);
    expect(screen.queryByText(/Reading the document/)).toBeNull();
  });
});

function SearchLocation() {
  const location = useLocation();
  return <output data-testid="queue-search">{location.search}</output>;
}

function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

describe('officer queue deep links', () => {
  it('loads dashboard filters from the URL and updates them when card links change', async () => {
    const api = { queue: vi.fn().mockResolvedValue([]) };
    render(<MemoryRouter initialEntries={['/officer/review?schemeCode=NFST&status=SUBMITTED']}>
      <Link to="/officer/review?schemeCode=NOS&status=UNDER_REVIEW">NOS review card</Link>
      <SearchLocation />
      <OfficerReviewApp api={api} />
    </MemoryRouter>);

    await waitFor(() => expect(api.queue).toHaveBeenCalledWith({ schemeCode: 'NFST', status: 'SUBMITTED' }));
    expect(screen.getByLabelText('Scheme')).toHaveProperty('value', 'NFST');
    expect(screen.getByLabelText('Status')).toHaveProperty('value', 'SUBMITTED');

    fireEvent.click(screen.getByRole('link', { name: 'NOS review card' }));
    await waitFor(() => expect(api.queue).toHaveBeenCalledWith({ schemeCode: 'NOS', status: 'UNDER_REVIEW' }));
    expect(screen.getByLabelText('Scheme')).toHaveProperty('value', 'NOS');

    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'APPROVED' } });
    await waitFor(() => expect(api.queue).toHaveBeenCalledWith({ schemeCode: 'NOS', status: 'APPROVED' }));
    expect(screen.getByTestId('queue-search')).toHaveProperty('textContent', '?schemeCode=NOS&status=APPROVED');
  });

  it('ignores a late response from the previous dashboard filter', async () => {
    const nfst = deferred();
    const nos = deferred();
    const api = { queue: vi.fn(({ schemeCode }) => schemeCode === 'NFST' ? nfst.promise : nos.promise) };
    render(<MemoryRouter initialEntries={['/officer/review?schemeCode=NFST']}>
      <Link to="/officer/review?schemeCode=NOS">NOS card</Link>
      <OfficerReviewApp api={api} />
    </MemoryRouter>);

    expect(screen.getByRole('status')).toHaveProperty('textContent', 'Loading queue…');
    fireEvent.click(screen.getByRole('link', { name: 'NOS card' }));
    await act(async () => {
      nos.resolve([{ id: 'nos-case', schemeCode: 'NOS', status: 'SUBMITTED', revision: 1 }]);
      await nos.promise;
    });
    expect(screen.getByRole('button', { name: /^nos-case,/ })).toBeTruthy();

    await act(async () => {
      nfst.resolve([{ id: 'nfst-case', schemeCode: 'NFST', status: 'SUBMITTED', revision: 1 }]);
      await nfst.promise;
    });
    expect(screen.queryByRole('button', { name: /^nfst-case,/ })).toBeNull();
    expect(screen.getByRole('button', { name: /^nos-case,/ })).toBeTruthy();
  });

  it('clears the error of one case when another case is opened', async () => {
    const api = {
      queue: vi.fn().mockResolvedValue([
        { id: 'app-a', schemeCode: 'NFST', status: 'UNDER_REVIEW', revision: 4 },
        { id: 'app-b', schemeCode: 'NFST', status: 'UNDER_REVIEW', revision: 4 }
      ]),
      review: vi.fn(async (id) => ({ ...review, applicationId: id })),
      analyse: vi.fn().mockRejectedValue(new Error('Request failed with status 500'))
    };
    render(<MemoryRouter><OfficerReviewApp api={api} /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: /^app-a,/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Analyse application' }));
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'Request failed with status 500');

    fireEvent.click(screen.getByRole('button', { name: /^app-b,/ }));
    expect(await screen.findByRole('heading', { level: 2, name: 'app-b' })).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('ignores a late case response and closes the workspace when filters change', async () => {
    const first = deferred();
    const second = deferred();
    const api = {
      queue: vi.fn().mockResolvedValue([
        { id: 'app-a', schemeCode: 'NFST', status: 'UNDER_REVIEW', revision: 4 },
        { id: 'app-b', schemeCode: 'NFST', status: 'UNDER_REVIEW', revision: 4 }
      ]),
      review: vi.fn((id) => id === 'app-a' ? first.promise : second.promise)
    };
    render(<MemoryRouter initialEntries={['/officer/review?schemeCode=NFST']}>
      <Link to="/officer/review?schemeCode=NOS">NOS card</Link>
      <OfficerReviewApp api={api} />
    </MemoryRouter>);

    fireEvent.click(await screen.findByRole('button', { name: /^app-a,/ }));
    fireEvent.click(screen.getByRole('button', { name: /^app-b,/ }));
    await act(async () => {
      second.resolve({ ...review, applicationId: 'app-b' });
      await second.promise;
    });
    expect(screen.getByRole('heading', { level: 2, name: 'app-b' })).toBeTruthy();

    await act(async () => {
      first.resolve({ ...review, applicationId: 'app-a' });
      await first.promise;
    });
    expect(screen.queryByRole('heading', { level: 2, name: 'app-a' })).toBeNull();

    fireEvent.click(screen.getByRole('link', { name: 'NOS card' }));
    await waitFor(() => expect(screen.queryByRole('heading', { level: 2, name: 'app-b' })).toBeNull());
    expect(screen.getByLabelText('Scheme')).toHaveProperty('value', 'NOS');
  });
});

describe('officer decisions and corrections', () => {
  const responded = {
    ...review,
    deficiencies: [{ id: 'def-1', status: 'RESPONDED', reason: 'Marksheet unclear.', expectedAction: 'Upload a clear copy.' }]
  };
  const setup = (record = review) => {
    const api = {
      queue: vi.fn().mockResolvedValue([{ id: 'app-1', schemeCode: 'NFST', status: 'UNDER_REVIEW', revision: 4 }]),
      review: vi.fn().mockResolvedValue(record),
      decide: vi.fn().mockResolvedValue({}),
      resolve: vi.fn().mockResolvedValue({})
    };
    render(<MemoryRouter><OfficerReviewApp api={api} /></MemoryRouter>);
    return api;
  };

  it('names each queue entry by its id, scheme, status and revision', async () => {
    setup();
    expect(await screen.findByRole('button', { name: 'app-1, NFST, Under review, revision 4' })).toBeTruthy();
  });

  it('asks for confirmation before recording a decision', async () => {
    const api = setup();
    fireEvent.click(await screen.findByRole('button', { name: /^app-1,/ }));
    fireEvent.change(await screen.findByLabelText('Reason for the decision'), { target: { value: 'All documents verified.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Approve scrutiny' }));
    expect(api.decide).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(api.decide).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Approve scrutiny' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, approve scrutiny' }));
    await waitFor(() => expect(api.decide).toHaveBeenCalledWith('app-1', 4, 'APPROVED', 'All documents verified.'));
  });

  it('resolves a responded correction with a note from a dialog', async () => {
    const api = setup(responded);
    fireEvent.click(await screen.findByRole('button', { name: /^app-1,/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Resolve after re-review' }));
    const confirm = screen.getByRole('button', { name: 'Resolve correction' });
    expect(confirm).toHaveProperty('disabled', true);
    fireEvent.change(screen.getByLabelText('Resolution note'), { target: { value: 'Replacement is legible.' } });
    fireEvent.click(confirm);
    await waitFor(() => expect(api.resolve).toHaveBeenCalledWith('def-1', 4, 'Replacement is legible.'));
  });
});

describe('officer document viewing', () => {
  it('previews image and PDF document versions inline, opens in new tab, and revokes object URLs', async () => {
    const createUrl = vi.fn()
      .mockReturnValueOnce('blob:marksheet-v2')
      .mockReturnValueOnce('blob:marksheet-v1')
      .mockReturnValueOnce('blob:marksheet-tab');
    const revokeUrl = vi.fn();
    URL.createObjectURL = createUrl;
    URL.revokeObjectURL = revokeUrl;
    const tab = { location: {}, close: vi.fn() };
    vi.spyOn(window, 'open').mockReturnValue(tab);

    const caseWithDocs = {
      ...review,
      documents: [
        { id: 'doc-1', type: 'MARKSHEET', version: 1, isCurrent: false, mediaType: 'application/pdf', verificationStatus: 'NEEDS_CORRECTION' },
        { id: 'doc-1', type: 'MARKSHEET', version: 2, isCurrent: true, mediaType: 'image/png', verificationStatus: 'PENDING_REVIEW' }
      ]
    };
    const openDocument = vi.fn(async (_id, version) => new Blob(['bytes'], { type: version === 1 ? 'application/pdf' : 'image/png' }));
    const api = {
      queue: vi.fn().mockResolvedValue([{ id: 'app-1', schemeCode: 'NFST', status: 'UNDER_REVIEW', revision: 4 }]),
      review: vi.fn().mockResolvedValue(caseWithDocs),
      openDocument,
      latestAnalysis: vi.fn().mockResolvedValue(null),
      getExtraction: vi.fn().mockResolvedValue(null)
    };

    render(<MemoryRouter><OfficerReviewApp api={api} EvidencePanel={EvidencePanel} /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: /^app-1,/ }));

    fireEvent.click(await screen.findByRole('button', { name: 'Preview document Marksheet version 2' }));
    const img = await screen.findByRole('img', { name: 'Marksheet version 2' });
    expect(img).toHaveProperty('src', 'blob:marksheet-v2');
    expect(openDocument).toHaveBeenCalledWith('doc-1', 2);

    fireEvent.click(screen.getByRole('button', { name: 'Preview document Marksheet version 1' }));
    const frame = await screen.findByTitle('Marksheet version 1');
    expect(frame.tagName).toBe('IFRAME');
    expect(frame).toHaveProperty('src', 'blob:marksheet-v1');
    expect(openDocument).toHaveBeenCalledWith('doc-1', 1);

    fireEvent.click(screen.getByRole('button', { name: 'Hide preview Marksheet version 2' }));
    expect(screen.queryByRole('img', { name: 'Marksheet version 2' })).toBeNull();
    expect(revokeUrl).toHaveBeenCalledWith('blob:marksheet-v2');

    fireEvent.click(screen.getByRole('button', { name: 'Open in new tab Marksheet version 2' }));
    await waitFor(() => expect(tab.location.href).toBe('blob:marksheet-tab'));
  });

  it('shows an error inside the document card when opening a document fails', async () => {
    vi.spyOn(window, 'open').mockReturnValue({ location: {}, close: vi.fn() });
    const api = {
      queue: vi.fn().mockResolvedValue([{ id: 'app-1', schemeCode: 'NFST', status: 'SUBMITTED', revision: 1 }]),
      review: vi.fn().mockResolvedValue({ ...review, status: 'SUBMITTED' }),
      openDocument: vi.fn().mockRejectedValue(new Error('Document not found'))
    };

    render(<MemoryRouter><OfficerReviewApp api={api} /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: /^app-1,/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Preview document Marksheet version 2' }));
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'Document not found');
  });
});

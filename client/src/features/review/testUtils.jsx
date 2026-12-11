/* eslint-disable react-refresh/only-export-components */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

/** Where the app is, so a test can assert the address (tab, filters) without a real browser. */
export function Where() {
  const location = useLocation();
  return <output data-testid="where">{location.pathname}{location.search}</output>;
}

export function renderAt(path, routes, { client } = {}) {
  const queryClient = client ?? new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
  return {
    queryClient,
    ...render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>{routes}</Routes>
          <Where />
        </MemoryRouter>
      </QueryClientProvider>
    )
  };
}

export const doc = (id, type, version = 1, status = 'VERIFIED_BY_OFFICER', extra = {}) => (
  { id, type, version, isCurrent: true, verificationStatus: status, mediaType: 'image/png', ...extra }
);

/** A case that is ready to approve: every required document verified, one value confirmed, eligibility passed. */
export const readyCase = (overrides = {}) => ({
  applicationId: 'e0008618ec1392ebeac60804', revision: 4, status: 'UNDER_REVIEW', schemeCode: 'NFST', schemeVersion: 'demo-v1',
  cycleId: 'NFST-2026-27', applicantName: 'Asha Munda', submittedAt: '2026-12-07T05:00:00.000Z',
  timeline: [{ at: '2026-12-07T05:00:00.000Z', to: 'SUBMITTED' }, { at: '2026-12-08T05:00:00.000Z', to: 'UNDER_REVIEW' }],
  declared: { academics: { pgPercent: 78 } },
  evaluation: null,
  documentRequirements: [{ type: 'MARKSHEET', required: true }, { type: 'PHOTO', required: true }],
  allowedFieldTargets: ['academics.pgPercent'],
  allowedConfirmedInputFields: ['academics.pgPercent'],
  documents: [doc('doc-1', 'MARKSHEET', 2), doc('doc-2', 'PHOTO')],
  deficiencies: [],
  review: {
    confirmedInputs: [{ field: 'academics.pgPercent', value: 78, sourceDocumentId: 'doc-1', sourceDocumentVersion: 2, declaredAtConfirmation: 78 }],
    eligibility: 'PASS', decisions: []
  },
  ...overrides
});

/** A case with work left: one document waiting, nothing confirmed. */
export const openCase = (overrides = {}) => readyCase({
  documents: [doc('doc-1', 'MARKSHEET', 2, 'PENDING_REVIEW'), doc('doc-2', 'PHOTO')],
  review: { confirmedInputs: [], eligibility: null, decisions: [] },
  ...overrides
});

export function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
}

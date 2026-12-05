import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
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
    render(<OfficerReviewApp api={api} />);
    fireEvent.click(await screen.findByRole('button', { name: 'app-1' }));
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
    render(<OfficerReviewApp api={api} />);
    fireEvent.click(await screen.findByRole('button', { name: 'app-1' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Analyse application' }));
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'AI unavailable');
    expect(screen.getByRole('button', { name: 'Send correction' })).toBeTruthy();
  });
});

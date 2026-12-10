import { describe, expect, it, vi } from 'vitest';
import { createOfficerReviewApi } from './api.js';

describe('officer review API adapter', () => {
  it('passes revisions and AI provenance through the normal correction endpoint', async () => {
    const request = vi.fn().mockResolvedValue({ data: { ok: true } });
    const api = createOfficerReviewApi(request);
    const items = [{ target: { documentId: 'doc-1', documentVersion: 2 },
      reason: 'Synthetic mismatch', expectedAction: 'Replace document',
      aiProvenance: { analysisId: 'analysis-1', sourceFingerprint: 'fingerprint-1' } }];
    await api.deficiency('app-1', 5, items);
    expect(request).toHaveBeenCalledWith('/officer/applications/app-1/deficiencies', {
      method: 'POST', body: { expectedRevision: 5, items }
    });
    await api.analyse('app-1', 5);
    expect(request).toHaveBeenLastCalledWith('/officer/applications/app-1/ai-analysis', {
      method: 'POST', body: { expectedRevision: 5 }
    });
  });

  it('requests exact document versions through openDocument', async () => {
    const fetchContent = vi.fn().mockResolvedValue(new Blob(['img'], { type: 'image/png' }));
    const api = createOfficerReviewApi(vi.fn(), { fetchContent });
    await api.openDocument('doc-1', 2);
    expect(fetchContent).toHaveBeenCalledWith('/documents/doc-1/content?version=2', { signal: undefined });
  });
});

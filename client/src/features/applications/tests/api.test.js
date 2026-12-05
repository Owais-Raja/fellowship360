import { describe, expect, it, vi } from 'vitest';
import { createApplicationsApi } from '../api.js';

describe('applications API functions', () => {
  it('calls the documented paths and bodies', async () => {
    const request = vi.fn(async () => ({}));
    const api = createApplicationsApi(request, { fetchContent: vi.fn() });
    await api.create({ schemeCode: 'NFST', cycleId: 'NFST-2026-27' });
    await api.save('app/1', { expectedRevision: 3, declaredData: { academics: { pgPercent: 78 } } });
    await api.save('app1', { expectedRevision: 4, deficiencyResponses: [{ deficiencyId: 'd1', responseNote: 'Done' }] });
    await api.submit('app1', { expectedRevision: 5 });
    await api.resubmit('app1', { expectedRevision: 6 });
    expect(request.mock.calls).toEqual([
      ['/applications', { method: 'POST', body: { schemeCode: 'NFST', cycleId: 'NFST-2026-27' } }],
      ['/applications/app%2F1', { method: 'PATCH', body: { expectedRevision: 3, declaredData: { academics: { pgPercent: 78 } } } }],
      ['/applications/app1', { method: 'PATCH', body: { expectedRevision: 4, deficiencyResponses: [{ deficiencyId: 'd1', responseNote: 'Done' }] } }],
      ['/applications/app1/submit', { method: 'POST', body: { expectedRevision: 5 } }],
      ['/applications/app1/resubmit', { method: 'POST', body: { expectedRevision: 6 } }]
    ]);
  });

  it('uploads multipart form data and opens exact versions through fetchContent', async () => {
    const request = vi.fn(async () => ({}));
    const fetchContent = vi.fn(async () => new Blob(['x']));
    const api = createApplicationsApi(request, { fetchContent });
    const file = new File(['png'], 'marks.png', { type: 'image/png' });
    await api.upload('app1', { documentType: 'MARKSHEET', file, targetDeficiencyId: 'def1' });
    const [path, { method, body }] = request.mock.calls[0];
    expect([path, method]).toEqual(['/applications/app1/documents', 'POST']);
    expect(body).toBeInstanceOf(FormData);
    expect([body.get('documentType'), body.get('targetDeficiencyId'), body.get('file').name]).toEqual(['MARKSHEET', 'def1', 'marks.png']);
    await api.upload('app1', { documentType: 'PHOTO', file });
    expect(request.mock.calls[1][1].body.has('targetDeficiencyId')).toBe(false);
    await api.openDocument('doc1', 2);
    expect(fetchContent).toHaveBeenCalledWith('/documents/doc1/content?version=2', { signal: undefined });
  });
});

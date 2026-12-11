// MSW handlers for local UI work without the backend. They answer only with
// responses recorded from the real server code (applicationFixtures.json) and
// return 501 MOCK_NOT_AVAILABLE for anything else: they never invent a result.
import { http, HttpResponse } from 'msw';
import fixtures from './applicationFixtures.json';
import { aiCheckEnvelope, aiCheckReports } from './aiCheckFixtures.js';

const detailExamples = fixtures['GET /applications/:id'];
const byId = new Map(Object.values(detailExamples).map((example) => [example.data.id, example]));
const notAvailable = () => HttpResponse.json(
  { error: { code: 'MOCK_NOT_AVAILABLE', message: 'The mock API only has recorded example responses. Use the real API for this action.' }, meta: { requestId: 'mock-request-id' } },
  { status: 501 }
);

export const applicationsHandlers = [
  http.get('*/api/v1/applications/my', () => HttpResponse.json(fixtures['GET /applications/my'].response200)),
  http.get('*/api/v1/applications/:id', ({ params }) => {
    // The latest recorded state of each example application.
    const example = detailExamples.responded.data.id === params.id ? detailExamples.responded : byId.get(params.id);
    return example ? HttpResponse.json(example) : HttpResponse.json({ error: { code: 'NOT_FOUND', message: 'Application not found' }, meta: { requestId: 'mock-request-id' } }, { status: 404 });
  }),
  http.post('*/api/v1/applications', () => HttpResponse.json(fixtures['POST /applications'].response409, { status: 409 })),
  http.patch('*/api/v1/applications/:id', notAvailable),
  http.delete('*/api/v1/applications/:id', notAvailable),
  http.post('*/api/v1/applications/:id/submit', notAvailable),
  http.post('*/api/v1/applications/:id/resubmit', notAvailable),
  http.post('*/api/v1/applications/:id/documents', notAvailable),
  http.get('*/api/v1/documents/:id/content', notAvailable),
  // AI check: no saved report until a check runs; a run answers with the fixture report for that
  // revision (labelled "Fixture — not live AI output" on screen) or 409 if the revision is stale.
  http.get('*/api/v1/applications/:id/ai-check', () => HttpResponse.json(aiCheckEnvelope(null))),
  http.post('*/api/v1/applications/:id/ai-check', async ({ params, request }) => {
    const { expectedRevision } = await request.json().catch(() => ({}));
    const match = Object.values(aiCheckReports).find(({ data }) =>
      data.applicationId === params.id && data.applicationRevision === expectedRevision && !data.isStale && data.findings.length > 0);
    return match
      ? HttpResponse.json(aiCheckEnvelope(match.data))
      : HttpResponse.json({ error: { code: 'CONFLICT', message: 'No recorded check for this revision.' }, meta: { requestId: 'mock-request-id' } }, { status: 409 });
  })
];

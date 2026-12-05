// MSW handlers for /api/v1/schemes built from schemeFixtures.json (generated
// from the server). They only answer the documented example requests: the
// eligibility engine runs on the server, so any other evaluation input gets
// an explicit 501 instead of an invented result.
import { http, HttpResponse } from 'msw';
import fixtures from './schemeFixtures.json';

const meta = { requestId: 'mock-request-id' };
const ok = (data) => HttpResponse.json({ data, meta });
const fail = (status, body) => HttpResponse.json(body, { status, headers: { 'X-Request-Id': meta.requestId } });

const canonical = (value) => {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value);
};

export const schemesHandlers = [
  http.get('*/api/v1/schemes', () => ok(fixtures.list)),

  http.get('*/api/v1/schemes/:code', ({ params }) => {
    const detail = fixtures.details[String(params.code).toUpperCase()];
    return detail ? ok(detail) : fail(404, { error: { code: 'SCHEME_NOT_FOUND', message: `No scheme with code ${params.code}` } });
  }),

  http.post('*/api/v1/schemes/:code/evaluate-eligibility', async ({ params, request }) => {
    const code = String(params.code).toUpperCase();
    if (!fixtures.details[code]) return fail(404, { error: { code: 'SCHEME_NOT_FOUND', message: `No scheme with code ${params.code}` } });

    let body;
    try {
      body = await request.json();
    } catch {
      body = null;
    }
    if (!body || typeof body.cycleId !== 'string' || !body.inputs) return fail(400, fixtures.errors.validation);
    if (!fixtures.details[code].cycles.some((c) => c.id === body.cycleId)) {
      return fail(404, { error: { code: 'CYCLE_NOT_FOUND', message: `No cycle ${body.cycleId} for scheme ${code}` } });
    }

    const match = Object.values(fixtures.evaluations).find(
      (ex) => ex.request.params.code === code && canonical(ex.request.body) === canonical(body),
    );
    if (match) return ok(match.data);
    return fail(501, {
      error: {
        code: 'MOCK_NOT_AVAILABLE',
        message: 'The mock API only has the documented example requests. Use the real API to evaluate other inputs.',
      },
    });
  }),
];

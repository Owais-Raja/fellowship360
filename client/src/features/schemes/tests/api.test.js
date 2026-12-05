// @vitest-environment node
// The fetch-based request against the MSW handlers: covers the real HTTP
// parsing (success envelope, error envelope, request IDs, network failure).
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { ApiError, createFetchRequest, createSchemesApi } from '../api.js';
import { schemesHandlers } from '../mocks/handlers.js';
import fixtures from '../mocks/schemeFixtures.json';

const server = setupServer(...schemesHandlers);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const api = createSchemesApi(createFetchRequest({ baseUrl: 'http://localhost/api/v1', getHeaders: () => ({ Authorization: 'Bearer t' }) }));

describe('schemes API client with MSW handlers', () => {
  it('lists schemes and gets a scheme (data unwrapped from the envelope)', async () => {
    expect(await api.listSchemes()).toEqual(fixtures.list);
    expect(await api.getScheme('nos')).toEqual(fixtures.details.NOS);
  });

  it('evaluates the documented example requests', async () => {
    for (const ex of Object.values(fixtures.evaluations)) {
      expect(await api.evaluateEligibility(ex.request.params.code, ex.request.body)).toEqual(ex.data);
    }
  });

  it('turns error envelopes into ApiError with code, fields and request id', async () => {
    const notFound = await api.getScheme('XYZ').catch((e) => e);
    expect(notFound).toBeInstanceOf(ApiError);
    expect(notFound).toMatchObject({ status: 404, code: 'SCHEME_NOT_FOUND', requestId: 'mock-request-id' });

    const invalid = await api.evaluateEligibility('NFST', { inputs: { derived: { ageYears: 20 } } }).catch((e) => e);
    expect(invalid).toMatchObject({ status: 400, code: 'VALIDATION_ERROR', fields: fixtures.errors.validation.error.fields });

    const wrongCycle = await api.evaluateEligibility('NFST', { cycleId: 'NOS-2026-27', inputs: {} }).catch((e) => e);
    expect(wrongCycle).toMatchObject({ status: 404, code: 'CYCLE_NOT_FOUND' });
  });

  it('the mock refuses to invent results for undocumented inputs', async () => {
    const err = await api.evaluateEligibility('NFST', { cycleId: 'NFST-2026-27', inputs: { profile: { category: 'ST' } } }).catch((e) => e);
    expect(err).toMatchObject({ status: 501, code: 'MOCK_NOT_AVAILABLE' });
  });

  it('sends JSON bodies and auth headers; encodes the scheme code', async () => {
    let seen;
    server.use(http.post('*/api/v1/schemes/:code/evaluate-eligibility', async ({ request, params }) => {
      seen = { code: params.code, auth: request.headers.get('authorization'), type: request.headers.get('content-type'), body: await request.json() };
      return HttpResponse.json({ data: { ok: true }, meta: { requestId: 'r' } });
    }));
    await api.evaluateEligibility('A B', { cycleId: 'c', inputs: {} });
    expect(seen).toEqual({ code: 'A B', auth: 'Bearer t', type: 'application/json', body: { cycleId: 'c', inputs: {} } });
  });

  it('reports network failures and non-JSON errors clearly', async () => {
    server.use(http.get('*/api/v1/schemes', () => HttpResponse.error()));
    expect(await api.listSchemes().catch((e) => e)).toMatchObject({ status: 0, code: 'NETWORK_ERROR' });
    server.use(http.get('*/api/v1/schemes', () => new HttpResponse('<html>bad gateway</html>', { status: 502 })));
    expect(await api.listSchemes().catch((e) => e)).toMatchObject({ status: 502, code: 'HTTP_ERROR', message: 'Something went wrong. Please try again.' });
    server.use(http.get('*/api/v1/schemes', () => HttpResponse.json({ unexpected: true })));
    expect(await api.listSchemes().catch((e) => e)).toMatchObject({ code: 'INVALID_RESPONSE' });
  });
});

// End-to-end HTTP test of the router on a real Express app (ephemeral port).
// Skips, and says so, when express is not installed (before the lead's scaffold).

import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { createSchemesRouter } from '../schemes.routes.js';
import { createSchemesService } from '../schemes.service.js';
import { createFixtureRepository } from '../schemes.repository.fixtures.js';

let express;
try {
  express = (await import('express')).default;
} catch {
  express = null;
}
const skip = express ? false : 'express is not installed yet';
const examples = JSON.parse(readFileSync(new URL('../fixtures/api-examples.json', import.meta.url), 'utf8'));
const evalExamples = examples['POST /schemes/:code/evaluate-eligibility'];

describe('HTTP routes', { skip }, () => {
  let server;
  let baseUrl;

  // Stand-in for the lead's auth middleware: requires "Authorization: Bearer test".
  const requireAuth = (req, res, next) => {
    if (req.get('authorization') !== 'Bearer test') {
      return res.status(401).json({ error: { code: 'UNAUTHENTICATED', message: 'Sign in to continue' } });
    }
    req.requestId = 'req-http';
    return next();
  };

  before(async () => {
    const app = express();
    app.use(express.json({ limit: '100kb' }));
    const service = createSchemesService({ repository: createFixtureRepository(), now: () => new Date('2026-12-05T10:00:00.000Z') });
    app.use('/api/v1', createSchemesRouter({ Router: express.Router, service, requireAuth }));
    await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
    baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;
  });
  after(() => new Promise((resolve) => server.close(resolve)));

  const call = (path, { method = 'GET', body, auth = true } = {}) =>
    fetch(`${baseUrl}${path}`, {
      method,
      headers: { ...(auth ? { authorization: 'Bearer test' } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });

  it('GET /schemes returns the published example', async () => {
    const res = await call('/schemes');
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ...examples['GET /schemes'].response200, meta: { requestId: 'req-http' } });
  });

  it('GET /schemes/:code returns the scheme and 404s for unknown codes', async () => {
    const ok = await call('/schemes/NFST');
    assert.equal(ok.status, 200);
    assert.equal((await ok.json()).data.version, 'demo-v1');
    const missing = await call('/schemes/UNKNOWN');
    assert.equal(missing.status, 404);
    assert.deepEqual(await missing.json(), { ...examples['GET /schemes/:code'].response404, meta: { requestId: 'req-http' } });
    assert.equal(missing.headers.get('x-request-id'), 'req-http');
  });

  for (const name of ['examplePass', 'exampleFail', 'exampleUnknown']) {
    it(`POST evaluate-eligibility ${name} matches the example body`, async () => {
      const { request, response200 } = evalExamples[name];
      const res = await call(`/schemes/${request.params.code}/evaluate-eligibility`, { method: 'POST', body: request.body });
      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), { ...response200, meta: { requestId: 'req-http' } });
    });
  }

  it('POST evaluate-eligibility returns the 400 and 404 examples', async () => {
    const bad = await call('/schemes/NFST/evaluate-eligibility', { method: 'POST', body: { inputs: { derived: { ageYears: 20 } } } });
    assert.equal(bad.status, 400);
    assert.deepEqual(await bad.json(), { ...evalExamples.response400, meta: { requestId: 'req-http' } });
    const wrongCycle = await call('/schemes/NFST/evaluate-eligibility', { method: 'POST', body: { cycleId: 'NOS-2026-27', inputs: {} } });
    assert.equal(wrongCycle.status, 404);
    assert.deepEqual(await wrongCycle.json(), { ...evalExamples.response404Cycle, meta: { requestId: 'req-http' } });
  });

  it('requires authentication on every endpoint', async () => {
    for (const [path, method] of [['/schemes', 'GET'], ['/schemes/NFST', 'GET'], ['/schemes/NFST/evaluate-eligibility', 'POST']]) {
      const res = await call(path, { method, auth: false, body: method === 'POST' ? {} : undefined });
      assert.equal(res.status, 401, path);
    }
  });

  it('exposes no write endpoints for scheme configuration', async () => {
    for (const [path, method] of [['/schemes', 'POST'], ['/schemes/NFST', 'PATCH'], ['/schemes/NFST', 'PUT'], ['/schemes/NFST', 'DELETE']]) {
      const res = await call(path, { method, body: method === 'DELETE' ? undefined : { rules: {} } });
      assert.equal(res.status, 404, `${method} ${path}`);
    }
  });

  it('createSchemesRouter refuses to build without auth', () => {
    assert.throws(() => createSchemesRouter({ Router: express.Router, service: {}, requireAuth: undefined }), TypeError);
  });
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { createOfficerRouter } from './routes.mjs';

function setup(service) {
  const routes = new Map();
  const middleware = [];
  const Router = () => ({
    use: (...handlers) => middleware.push(...handlers),
    get: (path, handler) => routes.set(`GET ${path}`, handler),
    post: (path, handler) => routes.set(`POST ${path}`, handler),
    put: (path, handler) => routes.set(`PUT ${path}`, handler)
  });
  createOfficerRouter({ Router, authenticate: (_req, _res, next) => next(), service });
  return async (method, path, { user, params = {}, body = {}, query = {} } = {}) => {
    const req = { user, params, body, query };
    const res = { locals: { requestId: 'req-1' }, status(code) { this.code = code; return this; },
      json(value) { this.value = value; return this; } };
    for (const handler of middleware) {
      let continued = false;
      handler(req, res, () => { continued = true; });
      if (!continued) return res;
    }
    await routes.get(`${method} ${path}`)(req, res, (error) => { throw error; });
    return res;
  };
}

const officer = { id: 'officer-1', role: 'OFFICER' };
const applicant = { id: 'applicant-1', role: 'APPLICANT' };

test('all nine officer routes are registered and applicant calls stop before service', async () => {
  const calls = [];
  const service = Object.fromEntries(['queue', 'review', 'start', 'requestDeficiencies', 'resolve', 'verify', 'confirm', 'decide', 'merit']
    .map((name) => [name, async (args) => { calls.push({ name, args }); return {}; }]));
  const request = setup(service);
  const forbidden = await request('GET', '/applications', { user: applicant });
  assert.equal(forbidden.code, 403);
  assert.equal(calls.length, 0);
  const accepted = await request('GET', '/applications', { user: officer, query: { status: 'SUBMITTED' } });
  assert.equal(accepted.code, 200);
  assert.equal(accepted.value.meta.requestId, 'req-1');
  assert.deepEqual(calls[0], { name: 'queue', args: { actor: officer, schemeCode: undefined, status: 'SUBMITTED' } });
  const endpoints = [
    ['GET', '/applications/:id/review'], ['POST', '/applications/:id/start-review'],
    ['POST', '/applications/:id/deficiencies'], ['POST', '/deficiencies/:id/resolve'],
    ['POST', '/documents/:id/verification'], ['PUT', '/applications/:id/confirmed-inputs'],
    ['POST', '/applications/:id/decision'], ['POST', '/cycles/:cycleId/merit-preview']
  ];
  for (const [method, path] of endpoints) {
    const response = await request(method, path, { user: officer, params: { id: 'id-1', cycleId: 'cycle-1' } });
    assert.ok([200, 201].includes(response.code), `${method} ${path}`);
  }
});

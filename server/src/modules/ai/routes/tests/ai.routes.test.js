import { describe, expect, it } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createAiRouter } from '../ai.routes.js';
import { requestIdMiddleware } from '../../../../middleware/requestId.js';
import { errorHandler, notFoundHandler } from '../../../../middleware/errorHandler.js';
import { createUnauthenticatedError } from '../../../../shared/errors.js';
import { aiError } from '../../providers/index.js';

const USERS = { applicant: { id: 'user-b', role: 'APPLICANT' }, officer: { id: 'off-1', role: 'OFFICER' }, admin: { id: 'adm', role: 'ADMIN' } };
const authenticate = (req, _res, next) => (USERS[req.get('x-test-user')] ? ((req.user = USERS[req.get('x-test-user')]), next()) : next(createUnauthenticatedError()));

function makeApp(overrides = {}) {
  const calls = [];
  const service = {
    run: async (args) => { calls.push(['run', args]); return { analysisId: 'a1', audience: args.audience }; },
    latest: async (args) => { calls.push(['latest', args]); return null; },
    ...overrides
  };
  const app = express();
  app.use(requestIdMiddleware);
  app.use(express.json());
  app.use('/api/v1', createAiRouter({ Router: express.Router, authenticate, service }));
  app.use(notFoundHandler);
  app.use(errorHandler);
  return { app, calls };
}

describe('AI routes', () => {
  it('applicant POST /applications/:id/ai-check derives the APPLICANT audience server-side', async () => {
    const { app, calls } = makeApp();
    const res = await request(app).post('/api/v1/applications/app-b/ai-check').set('x-test-user', 'applicant').send({ expectedRevision: 4 });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ data: { analysisId: 'a1' }, meta: { requestId: expect.any(String) } });
    expect(calls[0]).toEqual(['run', { actor: USERS.applicant, applicationId: 'app-b', audience: 'APPLICANT', expectedRevision: 4 }]);
  });

  it('officer and admin POST /officer/applications/:id/ai-analysis use the OFFICER audience', async () => {
    for (const user of ['officer', 'admin']) {
      const { app, calls } = makeApp();
      expect((await request(app).post('/api/v1/officer/applications/app-b/ai-analysis').set('x-test-user', user).send({ expectedRevision: 4 })).status).toBe(200);
      expect(calls[0][1].audience).toBe('OFFICER');
    }
  });

  it('a client-supplied audience is rejected, never trusted', async () => {
    const res = await request(makeApp().app).post('/api/v1/applications/app-b/ai-check').set('x-test-user', 'applicant').send({ expectedRevision: 4, audience: 'OFFICER' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('requires a positive integer expectedRevision', async () => {
    for (const body of [{}, { expectedRevision: 0 }, { expectedRevision: '4' }]) {
      expect((await request(makeApp().app).post('/api/v1/applications/app-b/ai-check').set('x-test-user', 'applicant').send(body)).status).toBe(400);
    }
  });

  it('GET returns data null when no report exists', async () => {
    const res = await request(makeApp().app).get('/api/v1/officer/applications/app-b/ai-analysis').set('x-test-user', 'officer');
    expect(res.status).toBe(200);
    expect(res.body.data).toBeNull();
  });

  it('role guards: applicants cannot use officer routes; officers cannot use the applicant route; anonymous is 401', async () => {
    const { app, calls } = makeApp();
    expect((await request(app).post('/api/v1/officer/applications/app-b/ai-analysis').set('x-test-user', 'applicant').send({ expectedRevision: 4 })).status).toBe(403);
    expect((await request(app).get('/api/v1/officer/applications/app-b/ai-analysis').set('x-test-user', 'applicant')).status).toBe(403);
    expect((await request(app).post('/api/v1/applications/app-b/ai-check').set('x-test-user', 'officer').send({ expectedRevision: 4 })).status).toBe(403);
    expect((await request(app).get('/api/v1/applications/app-b/ai-check')).status).toBe(401);
    expect(calls).toEqual([]);
  });

  it.each([
    ['AI_RATE_LIMITED', 429, '5'],
    ['AI_DISABLED', 503, undefined],
    ['AI_UNAVAILABLE', 503, undefined],
    ['AI_INVALID_OUTPUT', 503, undefined],
    ['AI_TIMEOUT', 504, undefined]
  ])('%s maps to HTTP %i with the error envelope', async (code, status, retryAfter) => {
    const { app } = makeApp({ run: async () => { throw aiError(code, code === 'AI_RATE_LIMITED' ? { retryAfterMs: 4200 } : {}); } });
    const res = await request(app).post('/api/v1/officer/applications/app-b/ai-analysis').set('x-test-user', 'officer').send({ expectedRevision: 4 });
    expect(res.status).toBe(status);
    expect(res.body).toMatchObject({ error: { code, message: expect.stringMatching(/manual review|try again/i) }, meta: { requestId: expect.any(String) } });
    expect(res.headers['retry-after']).toBe(retryAfter);
  });
});

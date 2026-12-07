// Mounts the M3 router behind the lead's real authenticate middleware (JWT
// verification and user lookup), exactly as routes/index.js will.

import express from 'express';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createAuth } from '../../auth/auth.js';
import { createFixtureRepository, createSchemesService } from '../../schemes/index.js';
import { createAuditWriter } from '../../audit/audit.js';
import { requestIdMiddleware } from '../../../middleware/requestId.js';
import { errorHandler, notFoundHandler } from '../../../middleware/errorHandler.js';
import { createApplicationsModule, createMemoryApplicationsRepository, createMemoryStorage } from '../index.js';

const env = { jwtSecret: 'synthetic-m3-test-secret-at-least-32-characters', jwtExpiresIn: '1h', uploadDir: 'unused', maxUploadBytes: 1024 * 1024 };
const people = {
  'applicant-1': { _id: 'applicant-1', name: 'Synthetic Applicant', email: 'applicant@example.test', role: 'APPLICANT', status: 'ACTIVE' },
  'disabled-1': { _id: 'disabled-1', name: 'Synthetic Disabled', email: 'disabled@example.test', role: 'APPLICANT', status: 'DISABLED' }
};

function buildApp() {
  const auth = createAuth({ env, users: { findById: async (id) => people[id] ?? null }, getDbStatus: () => ({ connected: true }) });
  const applications = createApplicationsModule({
    env, repository: createMemoryApplicationsRepository(), storage: createMemoryStorage(),
    schemes: createSchemesService({ repository: createFixtureRepository() }), appendAudit: createAuditWriter({ insert: async () => {} })
  });
  const app = express();
  app.use(requestIdMiddleware);
  app.use(express.json());
  app.use('/api/v1', applications.router({ Router: express.Router, authenticate: auth.authenticate }));
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

const tokenFor = (subject) => jwt.sign({}, env.jwtSecret, { subject, expiresIn: '1h' });
const ROUTES = [
  ['post', '/applications'], ['get', '/applications/my'], ['get', '/applications/abc'], ['patch', '/applications/abc'],
  ['post', '/applications/abc/submit'], ['post', '/applications/abc/resubmit'], ['post', '/applications/abc/documents'], ['get', '/documents/abc/content']
];

describe('M3 routes behind the shared authentication middleware', () => {
  it('rejects anonymous, invalid, forged and disabled sessions on every route', async () => {
    const app = buildApp();
    const forged = jwt.sign({}, 'a-different-secret-that-is-at-least-32-chars', { subject: 'applicant-1' });
    for (const [method, path] of ROUTES) {
      for (const header of [null, 'Bearer invalid', `Bearer ${forged}`, `Bearer ${tokenFor('disabled-1')}`]) {
        const req = request(app)[method](`/api/v1${path}`);
        const res = await (header ? req.set('Authorization', header) : req);
        expect(res.status, `${method} ${path} with ${header}`).toBe(401);
        expect(res.body.error.code).toBe('UNAUTHENTICATED');
      }
    }
  });

  it('serves a signed-in applicant', async () => {
    const app = buildApp();
    const res = await request(app).post('/api/v1/applications').set('Authorization', `Bearer ${tokenFor('applicant-1')}`)
      .send({ schemeCode: 'NOS', cycleId: 'NOS-2026-27' }).expect(201);
    expect(res.body.data).toMatchObject({ schemeCode: 'NOS', status: 'DRAFT', revision: 1 });
  });
});

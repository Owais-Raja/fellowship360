import { describe, expect, it } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { readFileSync } from 'node:fs';
import { createApp } from '../src/app.js';
import { createFixtureRepository } from '../src/modules/schemes/index.js';

const env = { nodeEnv: 'test', jwtSecret: 'synthetic-integration-secret-at-least-32-characters', jwtExpiresIn: '1h' };
const examples = JSON.parse(readFileSync(new URL('../src/modules/schemes/fixtures/api-examples.json', import.meta.url)));
const app = createApp({ env, getDbStatus: () => ({ connected: true }),
  users: { findById: async (id) => id === 'applicant-1' ? { _id: id, role: 'APPLICANT', status: 'ACTIVE' } : null },
  schemesRepository: createFixtureRepository()
});
const token = jwt.sign({}, env.jwtSecret, { subject: 'applicant-1' });
const authorized = (req) => req.set('Authorization', `Bearer ${token}`);

describe('schemes mounted with shared authentication and error envelopes', () => {
  it('rejects anonymous and invalid sessions on every route', async () => {
    for (const [method, path] of [['get', '/schemes'], ['get', '/schemes/NFST'], ['post', '/schemes/NFST/evaluate-eligibility']]) {
      await request(app)[method](`/api/v1${path}`).expect(401);
      await request(app)[method](`/api/v1${path}`).set('Authorization', 'Bearer invalid').expect(401);
    }
  });

  it('returns the actual list and cycle-specific deterministic result', async () => {
    const list = await authorized(request(app).get('/api/v1/schemes')).expect(200);
    expect(list.body.data.map(({ code }) => code)).toEqual(['NFST', 'NOS']);
    expect(list.body.data[0].openCycles[0].id).toBe('NFST-2026-27');
    const example = examples['POST /schemes/:code/evaluate-eligibility'].examplePass;
    const result = await authorized(request(app).post('/api/v1/schemes/NFST/evaluate-eligibility'))
      .send({ ...example.request.body, inputSource: 'OFFICER_CONFIRMED' }).expect(200);
    expect(result.body.data).toMatchObject({ outcome: 'PASS', inputSource: 'DECLARED', cycleId: 'NFST-2026-27' });
    expect(result.body.meta.requestId).toBe(result.headers['x-request-id']);
  });

  it('returns shared request IDs for validation and missing-scheme errors', async () => {
    const missing = await authorized(request(app).get('/api/v1/schemes/UNKNOWN')).expect(404);
    const invalid = await authorized(request(app).post('/api/v1/schemes/NFST/evaluate-eligibility')).send({ inputs: {} }).expect(400);
    for (const result of [missing, invalid]) expect(result.body.meta.requestId).toBe(result.headers['x-request-id']);
    expect(invalid.body.error.fields.cycleId).toBe('Required');
  });
});

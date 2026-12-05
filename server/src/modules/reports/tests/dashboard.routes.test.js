// HTTP tests for the dashboard routes using the lead's real authenticate/requireRoles
// (real JWT verification) and the synthetic scenario source.
import { describe, expect, it } from 'vitest';
import express, { Router } from 'express';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { readFileSync } from 'node:fs';
import { createAuth } from '../../auth/auth.js';
import { requestIdMiddleware } from '../../../middleware/requestId.js';
import { errorHandler } from '../../../middleware/errorHandler.js';
import { createDashboardRouter } from '../dashboard.routes.js';
import { createScenarioSource } from '../sources/scenarioSource.js';

const examples = JSON.parse(readFileSync(new URL('../fixtures/dashboard-examples.json', import.meta.url), 'utf8'));
const applicantExample = examples['GET /dashboard/applicant'];
const officerExample = examples['GET /dashboard/officer'];

const env = { nodeEnv: 'test', jwtSecret: 'synthetic-dashboard-secret-at-least-32-characters', jwtExpiresIn: '1h' };
const FIXED_NOW = new Date(officerExample.response200.data.generatedAt);

// Synthetic users. Applicant IDs equal the scenario applicant emails used as ownerId.
const USERS = {
  'applicant.c@example.test': 'APPLICANT',
  'applicant.new@example.test': 'APPLICANT',
  'officer-1': 'OFFICER',
  'admin-1': 'ADMIN'
};
const users = { findById: async (id) => (USERS[id] ? { _id: id, role: USERS[id], status: 'ACTIVE' } : null) };

function buildApp(source = createScenarioSource()) {
  const app = express();
  app.use(requestIdMiddleware);
  const auth = createAuth({ env, users, getDbStatus: () => ({ connected: true }) });
  app.use('/api/v1', createDashboardRouter({ Router, requireAuth: auth.authenticate, source, now: () => FIXED_NOW }));
  app.use(errorHandler);
  return app;
}

const app = buildApp();
const as = (userId, req) => req.set('Authorization', `Bearer ${jwt.sign({}, env.jwtSecret, { subject: userId })}`);
const get = (path, userId) => {
  const req = request(app).get(`/api/v1${path}`);
  return userId ? as(userId, req) : req;
};

describe('GET /dashboard/applicant', () => {
  it('returns exactly the published example for applicant C', async () => {
    const res = await get('/dashboard/applicant', 'applicant.c@example.test').expect(200);
    expect(res.body.data).toEqual(applicantExample.response200.data);
    expect(res.body.meta.requestId).toBe(res.headers['x-request-id']);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('returns the empty example for an applicant with no applications', async () => {
    const res = await get('/dashboard/applicant', 'applicant.new@example.test').expect(200);
    expect(res.body.data).toEqual(applicantExample.response200Empty.data);
  });

  it('never includes another applicant\'s record, even if the source wrongly returns it', async () => {
    const leaky = { listApplicantRecords: async () => createScenarioSource().listReviewerRecords(), listReviewerRecords: async () => [] };
    const res = await as('applicant.c@example.test', request(buildApp(leaky)).get('/api/v1/dashboard/applicant')).expect(200);
    expect(res.body.data.applications.map((a) => a.applicationId)).toEqual(['nfst-c-correction']);
  });

  it('rejects anonymous and invalid sessions with the published 401', async () => {
    const res = await get('/dashboard/applicant').expect(401);
    expect(res.body.error).toEqual(applicantExample.response401.error);
    await request(app).get('/api/v1/dashboard/applicant').set('Authorization', 'Bearer invalid').expect(401);
  });

  it('is applicant-only: officers get 403', async () => {
    const res = await get('/dashboard/applicant', 'officer-1').expect(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });
});

describe('GET /dashboard/officer', () => {
  it.each(['officer-1', 'admin-1'])('%s gets exactly the published example', async (userId) => {
    const res = await get('/dashboard/officer', userId).expect(200);
    expect(res.body.data).toEqual(officerExample.response200.data);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('applicants get the published 403', async () => {
    const res = await get('/dashboard/officer', 'applicant.c@example.test').expect(403);
    expect(res.body.error).toEqual(officerExample.response403.error);
  });

  it('rejects anonymous callers', async () => {
    await get('/dashboard/officer').expect(401);
  });
});

describe('failure behaviour', () => {
  it('answers 503 when no record source is connected, instead of showing synthetic data', async () => {
    const res = await as('officer-1', request(buildApp(null)).get('/api/v1/dashboard/officer')).expect(503);
    expect(res.body.error.code).toBe('DASHBOARD_UNAVAILABLE');
  });

  it('a malformed source record is a 500 server error, not a 400 for the caller', async () => {
    const broken = { listApplicantRecords: async () => [], listReviewerRecords: async () => [{ applicationId: 'x', status: 'SELECTED' }] };
    const res = await as('officer-1', request(buildApp(broken)).get('/api/v1/dashboard/officer')).expect(500);
    expect(res.body.error.code).toBe('INTERNAL_ERROR');
    expect(JSON.stringify(res.body)).not.toMatch(/SELECTED|stack/);
  });

  it('a failing source becomes a 500 with a request ID', async () => {
    const failing = { listApplicantRecords: async () => { throw new Error('db down'); }, listReviewerRecords: async () => [] };
    const res = await as('applicant.c@example.test', request(buildApp(failing)).get('/api/v1/dashboard/applicant')).expect(500);
    expect(res.body.meta.requestId).toBeTruthy();
    expect(JSON.stringify(res.body)).not.toContain('db down');
  });
});

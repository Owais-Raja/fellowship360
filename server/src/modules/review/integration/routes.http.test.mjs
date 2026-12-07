import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import request from 'supertest';
import { createMemoryReviewPorts } from '../fixtures/memoryPorts.mjs';
import { createOfficerRouter } from '../routes.mjs';
import { createReviewService } from '../service.mjs';

const record = {
  application: { id: 'app-1', cycleId: 'cycle-1', schemeCode: 'NFST', schemeVersion: 1, status: 'SUBMITTED', revision: 1 },
  documents: [{ id: 'doc-1', type: 'MARKSHEET', version: 1, isCurrent: true,
    verificationStatus: 'PENDING_REVIEW', storageKey: 'private/file' }],
  deficiencies: [], review: { confirmedInputs: [], decisions: [] },
  documentRequirements: [{ type: 'MARKSHEET', required: true }],
  allowedFieldTargets: ['academics.pgPercent'], allowedConfirmedInputFields: ['academics.pgPercent'],
  syntheticEligibilityOutcome: 'PASS'
};

test('real HTTP router denies applicants, keeps GET read-only and rejects stale writes', async () => {
  const ports = createMemoryReviewPorts({ cases: [record] });
  const service = createReviewService({ ports, clock: () => new Date('2026-01-01T00:00:00.000Z') });
  const app = express();
  app.use(express.json());
  const authenticate = (req, _res, next) => {
    req.user = { id: 'synthetic-user', role: req.get('x-test-role') || 'APPLICANT' };
    next();
  };
  app.use('/api/v1/officer', createOfficerRouter({ Router: express.Router, authenticate, service }));
  assert.equal((await request(app).get('/api/v1/officer/applications').set('x-test-role', 'APPLICANT')).status, 403);
  const read = await request(app).get('/api/v1/officer/applications/app-1/review').set('x-test-role', 'OFFICER');
  assert.equal(read.status, 200);
  assert.equal(read.body.data.revision, 1);
  assert.equal(read.body.data.documents[0].storageKey, undefined);
  assert.equal(ports.getCase('app-1').application.revision, 1);
  const started = await request(app).post('/api/v1/officer/applications/app-1/start-review')
    .set('x-test-role', 'OFFICER').send({ expectedRevision: 1 });
  assert.equal(started.status, 200);
  assert.equal(started.body.data.application.status, 'UNDER_REVIEW');
  const stale = await request(app).post('/api/v1/officer/documents/doc-1/verification')
    .set('x-test-role', 'OFFICER').send({ documentVersion: 0, status: 'VERIFIED_BY_OFFICER',
      method: 'MANUAL_DOCUMENT_INSPECTION', reason: 'Synthetic check.' });
  assert.equal(stale.status, 409);
});

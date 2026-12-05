import { describe, expect, it } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createOcrRouter } from '../ocr.routes.js';
import { createOcrService } from '../ocr.service.js';
import { createMemoryOcrRepository } from '../ocr.repository.memory.js';
import { requestIdMiddleware } from '../../../middleware/requestId.js';
import { errorHandler, notFoundHandler } from '../../../middleware/errorHandler.js';
import { createUnauthenticatedError } from '../../../shared/errors.js';

const USERS = { applicant: { id: 'user-b', role: 'APPLICANT' }, other: { id: 'user-x', role: 'APPLICANT' }, officer: { id: 'off-1', role: 'OFFICER' } };
// Stand-in for the lead's authenticate middleware: populates req.user or rejects.
const authenticate = (req, _res, next) => (USERS[req.get('x-test-user')] ? ((req.user = USERS[req.get('x-test-user')]), next()) : next(createUnauthenticatedError()));

function makeApp({ service } = {}) {
  const state = { application: { id: 'app-b', ownerId: 'user-b', status: 'DRAFT', schemeCode: 'NFST', declared: { academics: { pgPercent: 78 } } }, document: { id: 'doc-m', applicationId: 'app-b', type: 'MARKSHEET', version: 1, mediaType: 'image/png' } };
  const ocr = service || createOcrService({
    ports: {
      getDocumentContext: async (id) => (id === 'doc-m' ? structuredClone(state) : null),
      readDocumentContent: async () => Buffer.from('img')
    },
    repository: createMemoryOcrRepository(),
    recognizer: { recognize: async () => ({ text: 'Percentage: 72.00%', confidence: 90, lines: [] }) },
    ids: () => 'ext-1'
  });
  const app = express();
  app.use(requestIdMiddleware);
  app.use(express.json());
  app.use('/api/v1', createOcrRouter({ Router: express.Router, authenticate, service: ocr }));
  app.use(notFoundHandler);
  app.use(errorHandler);
  return { app, ocr, state };
}

describe('OCR routes', () => {
  it('requires authentication', async () => {
    const res = await request(makeApp().app).post('/api/v1/documents/doc-m/extract').send({});
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('POST /documents/:id/extract returns 202 in the success envelope; GET then returns the extraction', async () => {
    const { app, ocr, state } = makeApp();
    const post = await request(app).post('/api/v1/documents/doc-m/extract').set('x-test-user', 'applicant').send({ documentVersion: 1 });
    expect(post.status).toBe(202);
    expect(post.body).toMatchObject({ data: { extractionId: 'ext-1', status: 'PROCESSING', pollAfterMs: expect.any(Number) }, meta: { requestId: expect.any(String) } });
    await ocr.idle();
    expect((await request(app).get('/api/v1/documents/doc-m/extraction').set('x-test-user', 'officer')).status).toBe(404);
    expect((await request(app).get('/api/v1/documents/doc-m/extraction').set('x-test-user', 'applicant')).status).toBe(200);
    state.application.status = 'SUBMITTED';
    const get = await request(app).get('/api/v1/documents/doc-m/extraction').set('x-test-user', 'officer');
    expect(get.status).toBe(200);
    expect(get.body.data).toMatchObject({ status: 'COMPLETED', flags: [expect.objectContaining({ code: 'VALUE_MISMATCH' })] });
  });

  it('GET returns data null before any extraction', async () => {
    const res = await request(makeApp().app).get('/api/v1/documents/doc-m/extraction').set('x-test-user', 'applicant');
    expect(res.status).toBe(200);
    expect(res.body.data).toBeNull();
  });

  it('accepts an empty body and rejects invalid or extra body fields with VALIDATION_ERROR', async () => {
    const { app } = makeApp();
    expect((await request(app).post('/api/v1/documents/doc-m/extract').set('x-test-user', 'applicant')).status).toBe(202);
    for (const body of [{ documentVersion: 'one' }, { documentVersion: 0 }, { documentVersion: 1, audience: 'OFFICER' }]) {
      const res = await request(makeApp().app).post('/api/v1/documents/doc-m/extract').set('x-test-user', 'applicant').send(body);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
  });

  it('another applicant gets 403, unknown documents 404, stale versions 409', async () => {
    const { app } = makeApp();
    expect((await request(app).get('/api/v1/documents/doc-m/extraction').set('x-test-user', 'other')).status).toBe(403);
    expect((await request(app).post('/api/v1/documents/nope/extract').set('x-test-user', 'applicant').send({})).status).toBe(404);
    const stale = await request(app).post('/api/v1/documents/doc-m/extract').set('x-test-user', 'applicant').send({ documentVersion: 9 });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('CONFLICT');
  });

  it('sets Retry-After on 429 responses', async () => {
    const busy = Object.assign(new Error('busy'), { statusCode: 429, code: 'OCR_BUSY', retryAfterMs: 3000 });
    const { AppError } = await import('../../../shared/errors.js');
    const service = { request: async () => { throw Object.assign(new AppError({ statusCode: 429, code: 'OCR_BUSY', message: busy.message }), { retryAfterMs: 3000 }); }, get: async () => null };
    const res = await request(makeApp({ service }).app).post('/api/v1/documents/doc-m/extract').set('x-test-user', 'applicant').send({});
    expect(res.status).toBe(429);
    expect(res.headers['retry-after']).toBe('3');
    expect(res.body.error.code).toBe('OCR_BUSY');
  });
});
